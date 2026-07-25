"""节点池管理API"""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from database import get_db
from models.node_pool import NodePool, NodePoolTag
from models.business import Business
from models.sub_process import SubProcess
from models.spec import Spec
from schemas.node_pool import NodePoolResponse, NodePoolTagUpdate, BatchTagUpdate, NodePoolDefaultSpecUpdate, NodePoolTagResponse
from services.sub_process_service import check_tag_ambiguity
from utils.response import success_response, error_response
from services.audit_service import log_operation

router = APIRouter(prefix="/api", tags=["node_pools"])


def _build_tag_details(tag_records: list, db: Session) -> list[dict]:
    result = []
    for tr in tag_records:
        biz = db.query(Business).filter(Business.id == tr.business_id).first()
        sp_name = None
        if tr.sub_process_id:
            sp = db.query(SubProcess).filter(SubProcess.id == tr.sub_process_id).first()
            if sp:
                sp_name = sp.name
        result.append({
            "id": tr.id,
            "business_id": tr.business_id,
            "sub_process_id": tr.sub_process_id,
            "business_name": biz.name if biz else "",
            "sub_process_name": sp_name,
        })
    return result


def _node_pool_to_response(pool: NodePool, db: Session) -> dict:
    tag_records = db.query(NodePoolTag).filter(NodePoolTag.node_pool_id == pool.id).all()
    tag_ids = [tr.business_id for tr in tag_records]
    tag_details = _build_tag_details(tag_records, db)
    resp = NodePoolResponse.model_validate(pool)
    data = resp.model_dump()
    data["tags"] = tag_ids
    data["tag_details"] = tag_details
    specs_list = pool.get_specs()
    data["specs"] = specs_list
    if pool.custom_default_spec:
        data["default_spec"] = pool.custom_default_spec
    else:
        data["default_spec"] = pool.default_spec
    data["is_default_spec_invalid"] = bool(
        pool.custom_default_spec
        and pool.custom_default_spec not in {s.get("spec") for s in specs_list}
    )
    return data


@router.get("/clusters/{cluster_id}/node-pools")
def list_node_pools(cluster_id: int, include_deleted: bool = Query(False), db: Session = Depends(get_db)):
    q = db.query(NodePool).filter(NodePool.cluster_id == cluster_id)
    if not include_deleted:
        q = q.filter(NodePool.is_deleted == False)
    pools = q.all()
    return success_response([_node_pool_to_response(p, db) for p in pools])


@router.put("/node-pools/{pool_id}/default-spec")
def update_default_spec(pool_id: int, data: NodePoolDefaultSpecUpdate, db: Session = Depends(get_db)):
    pool = db.query(NodePool).filter(NodePool.id == pool_id).first()
    if not pool:
        return error_response(3001, "节点池不存在")
    if pool.is_deleted:
        return error_response(3002, "节点池已被删除，无法修改")
    if data.default_spec == "":
        pool.custom_default_spec = None
        db.commit()
        log_operation(db, "update", "node_pool", pool_id, f"清除自定义默认规格，回退自动逻辑")
        return success_response(_node_pool_to_response(pool, db))
    existing_spec = db.query(Spec).filter(Spec.name == data.default_spec).first()
    if not existing_spec:
        return error_response(5001, f"规格 {data.default_spec} 不存在")
    pool.custom_default_spec = data.default_spec
    db.commit()
    log_operation(db, "update", "node_pool", pool_id, f"设置自定义默认规格: {data.default_spec}")
    return success_response(_node_pool_to_response(pool, db))


@router.put("/node-pools/{pool_id}/tags")
def update_node_pool_tags(pool_id: int, data: NodePoolTagUpdate, db: Session = Depends(get_db)):
    pool = db.query(NodePool).filter(NodePool.id == pool_id).first()
    if not pool:
        return error_response(3001, "节点池不存在")
    if pool.is_deleted:
        return error_response(3002, "节点池已被删除，无法修改")
    for tag in data.tags:
        err = check_tag_ambiguity(db, pool_id, tag.business_id, tag.sub_process_id)
        if err:
            return error_response(6003, err)
        if tag.sub_process_id is not None:
            sp = db.query(SubProcess).filter(SubProcess.id == tag.sub_process_id, SubProcess.business_id == tag.business_id).first()
            if not sp:
                return error_response(-1, f"子流程{tag.sub_process_id}不存在或不属于业务{tag.business_id}")
    db.query(NodePoolTag).filter(NodePoolTag.node_pool_id == pool_id).delete()
    for tag in data.tags:
        npt = NodePoolTag(node_pool_id=pool_id, business_id=tag.business_id, sub_process_id=tag.sub_process_id)
        db.add(npt)
    db.commit()
    log_operation(db, "update", "node_pool_tags", pool_id, f"设置标签: {[(t.business_id, t.sub_process_id) for t in data.tags]}")
    return success_response(_node_pool_to_response(pool, db))


@router.post("/node-pools/batch-tags")
def batch_update_tags(data: BatchTagUpdate, db: Session = Depends(get_db)):
    for pool_id in data.node_pool_ids:
        pool = db.query(NodePool).filter(NodePool.id == pool_id).first()
        if not pool or pool.is_deleted:
            continue
        for tag in data.tags:
            err = check_tag_ambiguity(db, pool_id, tag.business_id, tag.sub_process_id)
            if err:
                continue
            if tag.sub_process_id is not None:
                sp = db.query(SubProcess).filter(SubProcess.id == tag.sub_process_id, SubProcess.business_id == tag.business_id).first()
                if not sp:
                    continue
        if data.mode == "set":
            db.query(NodePoolTag).filter(NodePoolTag.node_pool_id == pool_id).delete()
        for tag in data.tags:
            existing = db.query(NodePoolTag).filter(
                NodePoolTag.node_pool_id == pool_id,
                NodePoolTag.business_id == tag.business_id,
                NodePoolTag.sub_process_id == (tag.sub_process_id if tag.sub_process_id else None),
            ).first()
            if not existing:
                npt = NodePoolTag(node_pool_id=pool_id, business_id=tag.business_id, sub_process_id=tag.sub_process_id)
                db.add(npt)
    db.commit()
    log_operation(db, "update", "node_pool_tags", None, f"批量设置标签: pools={data.node_pool_ids}, mode={data.mode}")
    return success_response(message="批量设置标签成功")

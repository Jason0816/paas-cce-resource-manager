"""业务管理API"""

from fastapi import APIRouter, Depends, Query, UploadFile, File
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from datetime import date as date_type
from database import get_db
from models.business import Business
from models.business_requirement import BusinessRequirement
from models.sub_process import SubProcess
from models.production_resource_rate import ProductionResourceRate
from schemas.business import (
    BusinessCreate, BusinessUpdate, BusinessResponse,
    BusinessRequirementCreate, BusinessRequirementResponse, BusinessRequirementUpdate,
    ReorderRequest, ReorderResult, CalculateRequirementRequest,
    SubProcessWithReqsResponse, BusinessWithRequirementsResponse,
    BatchRequirementCreate, BatchRequirementResult,
    LinkedResource, LinkedResourceTag,
)
from schemas.sub_process import (
    SubProcessCreate, SubProcessUpdate, SubProcessResponse,
    SubProcessMoveRequest, SubProcessCascadeInfo,
)
from schemas.node_pool import CascadeOption
from schemas.requirement_import import ImportResult
from services.sub_process_service import (
    get_sub_processes, create_sub_process, update_sub_process,
    delete_sub_process, move_sub_process, check_cascade_delete,
    get_cascade_options, check_tag_ambiguity,
)
from services.sort_service import (
    validate_reorder_items, batch_reorder, promote_sub_process, demote_business,
)
from services.trash_service import soft_delete_business, soft_delete_requirement
from services.requirement_import_service import download_template, import_requirements
from utils.response import success_response, error_response
from services.audit_service import log_operation
import io

router = APIRouter(prefix="/api/businesses", tags=["businesses"])


@router.get("")
def list_businesses(db: Session = Depends(get_db)):
    businesses = db.query(Business).filter(Business.is_deleted == False).order_by(Business.sort_order, Business.id).all()
    return success_response([BusinessResponse.model_validate(b).model_dump() for b in businesses])


@router.get("/with-requirements")
def list_businesses_with_requirements(
    target_date: str | None = Query(None),
    source: str | None = Query(None),
    db: Session = Depends(get_db),
):
    businesses = db.query(Business).filter(Business.is_deleted == False).order_by(Business.sort_order, Business.id).all()
    biz_ids = [b.id for b in businesses]

    all_reqs = (
        db.query(BusinessRequirement)
        .filter(BusinessRequirement.business_id.in_(biz_ids), BusinessRequirement.is_deleted == False)
        .all()
    )
    all_sps = (
        db.query(SubProcess)
        .filter(SubProcess.business_id.in_(biz_ids), SubProcess.is_deleted == False)
        .order_by(SubProcess.sort_order)
        .all()
    )

    sp_ids = [sp.id for sp in all_sps]
    sp_reqs = (
        db.query(BusinessRequirement)
        .filter(BusinessRequirement.sub_process_id.in_(sp_ids), BusinessRequirement.is_deleted == False)
        .all()
    )

    # Filter by source
    def filter_reqs(reqs):
        if source and source in ("manual", "calculated"):
            reqs = [r for r in reqs if r.source == source]
        if target_date:
            try:
                from datetime import date as date_type
                td = date_type.fromisoformat(target_date)
                reqs = [r for r in reqs if r.target_date <= td]
            except ValueError:
                pass
        return reqs

    # Index requirements
    biz_reqs_map: dict[int, list] = {}
    sp_reqs_map: dict[int, list] = {}
    for r in filter_reqs(all_reqs):
        biz_reqs_map.setdefault(r.business_id, []).append(r)
    for r in filter_reqs(sp_reqs):
        sp_reqs_map.setdefault(r.sub_process_id, []).append(r)

    result = []
    for b in businesses:
        sp_list = []
        for sp in all_sps:
            if sp.business_id == b.id:
                sp_data = SubProcessWithReqsResponse(
                    id=sp.id,
                    business_id=sp.business_id,
                    name=sp.name,
                    description=sp.description,
                    sort_order=sp.sort_order,
                    is_deleted=sp.is_deleted,
                    deleted_at=sp.deleted_at,
                    created_at=sp.created_at,
                    updated_at=sp.updated_at,
                    requirements=[BusinessRequirementResponse.model_validate(r).model_dump() for r in sp_reqs_map.get(sp.id, [])],
                )
                sp_list.append(sp_data)

        biz_data = BusinessWithRequirementsResponse(
            id=b.id,
            name=b.name,
            owner=b.owner,
            description=b.description,
            sort_order=b.sort_order,
            created_at=b.created_at,
            updated_at=b.updated_at,
            sub_processes=[s.model_dump() for s in sp_list],
            requirements=[BusinessRequirementResponse.model_validate(r).model_dump() for r in biz_reqs_map.get(b.id, []) if not r.sub_process_id],
        )
        result.append(biz_data.model_dump())

    return success_response(result)


@router.post("")
def create_business(data: BusinessCreate, db: Session = Depends(get_db)):
    existing = db.query(Business).filter(Business.name == data.name, Business.is_deleted == False).first()
    if existing:
        return error_response(4002, "业务名称重复")
    sort_order = data.sort_order
    if sort_order is None:
        max_biz = db.query(Business).filter(Business.is_deleted == False).order_by(Business.sort_order.desc()).first()
        sort_order = (max_biz.sort_order + 1) if max_biz else 0
    business = Business(name=data.name, owner=data.owner, description=data.description, sort_order=sort_order)
    db.add(business)
    db.commit()
    db.refresh(business)
    log_operation(db, "create", "business", business.id, f"创建业务: {data.name}")
    return success_response(BusinessResponse.model_validate(business).model_dump())


@router.put("/reorder")
def reorder(data: ReorderRequest, db: Session = Depends(get_db)):
    err = validate_reorder_items(db, data.items)
    if err:
        return error_response(-1, err)
    result = batch_reorder(db, data.items)
    return success_response(result.model_dump())


@router.put("/{business_id}")
def update_business(business_id: int, data: BusinessUpdate, db: Session = Depends(get_db)):
    business = db.query(Business).filter(Business.id == business_id, Business.is_deleted == False).first()
    if not business:
        return error_response(4001, "业务不存在")
    if data.name is not None:
        existing = db.query(Business).filter(Business.name == data.name, Business.id != business_id, Business.is_deleted == False).first()
        if existing:
            return error_response(4002, "业务名称重复")
        business.name = data.name
    if data.owner is not None:
        business.owner = data.owner
    if data.description is not None:
        business.description = data.description
    db.commit()
    db.refresh(business)
    log_operation(db, "update", "business", business.id, f"更新业务: {business.name}")
    return success_response(BusinessResponse.model_validate(business).model_dump())


@router.delete("/{business_id}")
def delete_business(business_id: int, db: Session = Depends(get_db)):
    ok, err = soft_delete_business(db, business_id)
    if err:
        return error_response(-1, err)
    return success_response(message="删除成功")


@router.get("/cascade-options")
def cascade_options(db: Session = Depends(get_db)):
    options = get_cascade_options(db)
    return success_response(options)


@router.post("/{business_id}/demote")
def demote_biz(business_id: int, target_business_id: int = Query(...), db: Session = Depends(get_db)):
    result, err = demote_business(db, business_id, target_business_id)
    if err:
        return error_response(-1, err)
    return success_response(result.model_dump())


@router.get("/{business_id}/sub-processes")
def list_sub_processes(business_id: int, db: Session = Depends(get_db)):
    sps = get_sub_processes(db, business_id)
    return success_response([SubProcessResponse.model_validate(sp).model_dump() for sp in sps])


@router.post("/{business_id}/sub-processes")
def create_sp(business_id: int, data: SubProcessCreate, db: Session = Depends(get_db)):
    sp, err = create_sub_process(db, business_id, data.name, data.description)
    if err:
        code = 6001 if "名称重复" in err else 4001
        return error_response(code, err)
    return success_response(SubProcessResponse.model_validate(sp).model_dump())


@router.get("/{business_id}/requirements")
def list_requirements(
    business_id: int,
    sub_process_id: int | None = None,
    target_date: str | None = Query(None),
    source: str = Query("all"),
    db: Session = Depends(get_db),
):
    query = db.query(BusinessRequirement).filter(BusinessRequirement.business_id == business_id, BusinessRequirement.is_deleted == False)
    if sub_process_id is not None:
        query = query.filter(BusinessRequirement.sub_process_id == sub_process_id)
    if source in ("manual", "calculated"):
        query = query.filter(BusinessRequirement.source == source)
    if target_date is not None:
        try:
            td = date_type.fromisoformat(target_date)
            query = query.filter(BusinessRequirement.target_date <= td)
        except ValueError:
            pass
    reqs = query.all()
    return success_response([BusinessRequirementResponse.model_validate(r).model_dump() for r in reqs])


@router.post("/{business_id}/requirements")
def create_requirement(business_id: int, data: BusinessRequirementCreate, db: Session = Depends(get_db)):
    business = db.query(Business).filter(Business.id == business_id, Business.is_deleted == False).first()
    if not business:
        return error_response(4001, "业务不存在")
    if data.sub_process_id is not None:
        sp = db.query(SubProcess).filter(SubProcess.id == data.sub_process_id, SubProcess.business_id == business_id, SubProcess.is_deleted == False).first()
        if not sp:
            return error_response(-1, "子流程不存在或不属于该业务")
    req = BusinessRequirement(
        business_id=business_id, spec=data.spec, quantity=data.quantity,
        sub_process_id=data.sub_process_id,
        target_date=data.target_date or date_type.today(),
        source=data.source,
    )
    db.add(req)
    db.commit()
    db.refresh(req)
    log_operation(db, "update", "business_requirement", req.id, f"添加需求: {data.spec} x{data.quantity}, source={data.source}")
    return success_response(BusinessRequirementResponse.model_validate(req).model_dump())


@router.put("/{business_id}/requirements/{req_id}")
def update_requirement(business_id: int, req_id: int, data: BusinessRequirementUpdate, db: Session = Depends(get_db)):
    req = db.query(BusinessRequirement).filter(
        BusinessRequirement.id == req_id, BusinessRequirement.business_id == business_id, BusinessRequirement.is_deleted == False
    ).first()
    if not req:
        return error_response(-1, "需求条目不存在")
    if data.spec is not None:
        req.spec = data.spec
    if data.quantity is not None:
        req.quantity = data.quantity
    if data.sub_process_id is not None:
        sp = db.query(SubProcess).filter(SubProcess.id == data.sub_process_id, SubProcess.business_id == business_id, SubProcess.is_deleted == False).first()
        if not sp:
            return error_response(-1, "子流程不存在或不属于该业务")
        req.sub_process_id = data.sub_process_id
    if data.target_date is not None:
        req.target_date = data.target_date
    db.commit()
    db.refresh(req)
    log_operation(db, "update", "business_requirement", req.id, f"更新需求: {req.spec} x{req.quantity}")
    return success_response(BusinessRequirementResponse.model_validate(req).model_dump())


@router.delete("/{business_id}/requirements/{req_id}")
def delete_requirement(business_id: int, req_id: int, db: Session = Depends(get_db)):
    ok, err = soft_delete_requirement(db, req_id)
    if err:
        return error_response(-1, err)
    return success_response(message="删除成功")


@router.get("/{business_id}/target-dates")
def get_target_dates(business_id: int, db: Session = Depends(get_db)):
    dates = (
        db.query(BusinessRequirement.target_date)
        .filter(BusinessRequirement.business_id == business_id, BusinessRequirement.is_deleted == False)
        .distinct()
        .order_by(BusinessRequirement.target_date)
        .all()
    )
    return success_response([d[0].isoformat() for d in dates])


@router.post("/{business_id}/calculate-requirement")
def calculate_requirement(business_id: int, data: CalculateRequirementRequest, db: Session = Depends(get_db)):
    business = db.query(Business).filter(Business.id == business_id, Business.is_deleted == False).first()
    if not business:
        return error_response(4001, "业务不存在")
    rate = db.query(ProductionResourceRate).filter(ProductionResourceRate.id == data.rate_id).first()
    if not rate:
        return error_response(-1, "生产资源速率不存在")
    if rate.output_per_unit_per_day <= 0:
        return error_response(-1, "单台日产量必须大于0")
    import math
    quantity = math.ceil(data.target_output_per_day / rate.output_per_unit_per_day)
    req = BusinessRequirement(
        business_id=business_id,
        spec=rate.spec,
        quantity=quantity,
        target_date=data.target_date or date_type.today(),
        source="calculated",
    )
    db.add(req)
    db.commit()
    db.refresh(req)
    log_operation(
        db, "calculate", "business_requirement", req.id,
        f"计算需求: rate_id={data.rate_id}, target_output={data.target_output_per_day}, result={rate.spec} x{quantity}",
    )
    return success_response(BusinessRequirementResponse.model_validate(req).model_dump())


sub_process_router = APIRouter(prefix="/api/sub-processes", tags=["sub-processes"])


@sub_process_router.put("/{sub_process_id}")
def update_sp(sub_process_id: int, data: SubProcessUpdate, db: Session = Depends(get_db)):
    sp, err = update_sub_process(db, sub_process_id, data.name, data.description)
    if err:
        return error_response(6001 if "名称重复" in err else -1, err)
    return success_response(SubProcessResponse.model_validate(sp).model_dump())


@sub_process_router.delete("/{sub_process_id}")
def delete_sp(sub_process_id: int, db: Session = Depends(get_db)):
    from services.trash_service import soft_delete_sub_process
    ok, err = soft_delete_sub_process(db, sub_process_id)
    if err:
        return error_response(-1, err)
    return success_response(message="删除成功")


@sub_process_router.post("/{sub_process_id}/move")
def move_sp(sub_process_id: int, data: SubProcessMoveRequest, db: Session = Depends(get_db)):
    sp, err = move_sub_process(db, sub_process_id, data.target_business_id)
    if err:
        return error_response(-1, err)
    return success_response(SubProcessResponse.model_validate(sp).model_dump())


@sub_process_router.get("/{sub_process_id}/cascade-info")
def cascade_info(sub_process_id: int, db: Session = Depends(get_db)):
    info = check_cascade_delete(db, sub_process_id)
    return success_response(SubProcessCascadeInfo(**info).model_dump())


@sub_process_router.post("/{sub_process_id}/promote")
def promote_sp(sub_process_id: int, db: Session = Depends(get_db)):
    result, err = promote_sub_process(db, sub_process_id)
    if err:
        return error_response(-1, err)
    return success_response(result.model_dump())


@router.get("/requirements/import-template")
def get_import_template():
    template = download_template()
    return StreamingResponse(
        io.BytesIO(template.encode("utf-8")),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=requirement_template.csv"},
    )


@router.post("/{business_id}/requirements/import")
async def import_requirements_csv(
    business_id: int,
    file: UploadFile = File(...),
    sub_process_id: int | None = None,
    db: Session = Depends(get_db),
):
    content = await file.read()
    result = import_requirements(db, business_id, content, sub_process_id)
    return success_response(result.model_dump())


@router.get("/{business_id}/linked-resources")
def get_linked_resources(business_id: int, db: Session = Depends(get_db)):
    """获取业务关联的资源（节点池）"""
    from models.node_pool import NodePool, NodePoolTag
    from models.cluster import Cluster
    from models.region import Region

    business = db.query(Business).filter(Business.id == business_id, Business.is_deleted == False).first()
    if not business:
        return error_response(4001, "业务不存在")

    tags = db.query(NodePoolTag).filter(NodePoolTag.business_id == business_id).all()
    if not tags:
        return success_response([])

    pool_ids = list({t.node_pool_id for t in tags})
    pools = {p.id: p for p in db.query(NodePool).filter(NodePool.id.in_(pool_ids), NodePool.is_deleted == False).all()}
    cluster_ids = list({p.cluster_id for p in pools.values()})
    clusters = {c.id: c for c in db.query(Cluster).filter(Cluster.id.in_(cluster_ids), Cluster.is_deleted == False).all()}
    region_ids = list({c.region_id for c in clusters.values()})
    regions = {r.id: r for r in db.query(Region).filter(Region.id.in_(region_ids)).all()}

    from models.sub_process import SubProcess
    sp_ids = list({t.sub_process_id for t in tags if t.sub_process_id})
    sub_processes = {sp.id: sp for sp in db.query(SubProcess).filter(SubProcess.id.in_(sp_ids)).all()}

    # Group tags by pool
    pool_tags: dict[int, list] = {}
    for t in tags:
        pool_tags.setdefault(t.node_pool_id, []).append(t)

    result = []
    for pool_id, pool in pools.items():
        cluster = clusters.get(pool.cluster_id)
        if not cluster:
            continue
        region = regions.get(cluster.region_id)
        if not region:
            continue

        tag_items = []
        for pt in pool_tags.get(pool_id, []):
            sp_name = sub_processes[pt.sub_process_id].name if pt.sub_process_id and pt.sub_process_id in sub_processes else None
            tag_items.append(LinkedResourceTag(
                business_id=pt.business_id,
                sub_process_id=pt.sub_process_id,
                sub_process_name=sp_name,
            ))

        result.append(LinkedResource(
            node_pool_id=pool.id,
            node_pool_name=pool.name,
            spec=pool.spec,
            default_spec=pool.custom_default_spec or pool.default_spec or pool.spec,
            current_count=pool.current_count,
            cluster_id=cluster.id,
            cluster_name=cluster.name,
            region_id=region.id,
            region_name=region.name,
            tags=tag_items,
        ).model_dump())

    return success_response(result)


@router.post("/{business_id}/requirements/batch")
def batch_create_requirements(business_id: int, data: BatchRequirementCreate, db: Session = Depends(get_db)):
    """批量创建需求（为多个子流程同时创建）"""
    business = db.query(Business).filter(Business.id == business_id, Business.is_deleted == False).first()
    if not business:
        return error_response(4001, "业务不存在")

    created = 0
    failed_ids = []
    target = data.target_date or date_type.today()

    for sp_id in data.sub_process_ids:
        sp = db.query(SubProcess).filter(SubProcess.id == sp_id, SubProcess.business_id == business_id, SubProcess.is_deleted == False).first()
        if not sp:
            failed_ids.append(sp_id)
            continue
        req = BusinessRequirement(
            business_id=business_id, spec=data.spec, quantity=data.quantity,
            sub_process_id=sp_id, target_date=target, source=data.source,
        )
        db.add(req)
        created += 1

    db.commit()
    log_operation(db, "batch_create", "business_requirement", business_id,
                  f"批量添加需求: spec={data.spec}, qty={data.quantity}, sp_count={created}, date={target}")

    result = BatchRequirementResult(
        created_count=created,
        failed_sub_process_ids=failed_ids,
        message=f"成功为 {created} 个子流程创建需求" + (f"，{len(failed_ids)} 个失败" if failed_ids else ""),
    )
    return success_response(result.model_dump())

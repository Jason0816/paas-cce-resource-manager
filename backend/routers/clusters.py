"""集群管理API"""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from database import get_db
from models.cluster import Cluster
from models.node_pool import NodePool, NodePoolTag
from models.node import Node
from models.business import Business
from models.sub_process import SubProcess
from schemas.cluster import ClusterCreate, ClusterResponse
from schemas.node_pool import NodePoolResponse
from schemas.node import NodeResponse
from utils.response import success_response, error_response
from services.audit_service import log_operation

router = APIRouter(prefix="/api/regions", tags=["clusters"])


def _build_tag_details_batch(tag_records: list, db: Session) -> list[dict]:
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


@router.get("/{region_id}/clusters")
def list_clusters(region_id: int, include_deleted: bool = Query(False), db: Session = Depends(get_db)):
    q = db.query(Cluster).filter(Cluster.region_id == region_id)
    if not include_deleted:
        q = q.filter(Cluster.is_deleted == False)
    clusters = q.all()
    return success_response([ClusterResponse.model_validate(c).model_dump() for c in clusters])


@router.get("/{region_id}/resources")
def list_region_resources(region_id: int, include_deleted: bool = Query(False), db: Session = Depends(get_db)):
    q = db.query(Cluster).filter(Cluster.region_id == region_id)
    if not include_deleted:
        q = q.filter(Cluster.is_deleted == False)
    clusters = q.all()
    cluster_ids = [c.id for c in clusters]
    qp = db.query(NodePool).filter(NodePool.cluster_id.in_(cluster_ids)) if cluster_ids else db.query(NodePool).filter(False)
    if not include_deleted:
        qp = qp.filter(NodePool.is_deleted == False)
    all_pools = qp.all() if cluster_ids else []
    pool_ids = [p.id for p in all_pools]
    all_nodes = db.query(Node).filter(Node.node_pool_id.in_(pool_ids)).all() if pool_ids else []
    nodes_by_pool: dict[int, list[dict]] = {}
    for n in all_nodes:
        nodes_by_pool.setdefault(n.node_pool_id, []).append(NodeResponse.model_validate(n).model_dump())

    tag_records = db.query(NodePoolTag).filter(NodePoolTag.node_pool_id.in_(pool_ids)).all() if pool_ids else []
    tags_by_pool: dict[int, list[int]] = {}
    tag_details_by_pool: dict[int, list[dict]] = {}
    all_tag_details = _build_tag_details_batch(tag_records, db)
    for tr, td in zip(tag_records, all_tag_details):
        tags_by_pool.setdefault(tr.node_pool_id, []).append(tr.business_id)
        tag_details_by_pool.setdefault(tr.node_pool_id, []).append(td)

    pools_by_cluster: dict[int, list[dict]] = {}
    for p in all_pools:
        pool_data = NodePoolResponse.model_validate(p).model_dump()
        pool_data["tags"] = tags_by_pool.get(p.id, [])
        pool_data["tag_details"] = tag_details_by_pool.get(p.id, [])
        pool_data["nodes"] = nodes_by_pool.get(p.id, [])
        pool_data["specs"] = p.get_specs()
        pools_by_cluster.setdefault(p.cluster_id, []).append(pool_data)
    result = []
    for c in clusters:
        cluster_data = ClusterResponse.model_validate(c).model_dump()
        cluster_data["node_pools"] = pools_by_cluster.get(c.id, [])
        result.append(cluster_data)
    return success_response(result)


@router.post("/{region_id}/clusters")
def create_cluster(region_id: int, data: ClusterCreate, db: Session = Depends(get_db)):
    from models.region import Region
    region = db.query(Region).filter(Region.id == region_id).first()
    if not region:
        return error_response(1001, "区域不存在")
    cluster = Cluster(
        name=data.name, cluster_id=data.cluster_id, status=data.status, region_id=region_id
    )
    db.add(cluster)
    db.commit()
    db.refresh(cluster)
    log_operation(db, "create", "cluster", cluster.id, f"创建集群: {data.name}")
    return success_response(ClusterResponse.model_validate(cluster).model_dump())

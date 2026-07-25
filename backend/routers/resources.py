"""资源视图API"""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from database import get_db
from models.cluster import Cluster
from models.node_pool import NodePool, NodePoolTag
from models.business import Business
from models.region import Region
from utils.response import success_response

router = APIRouter(prefix="/api/resources", tags=["resources"])


@router.get("/business-view")
def get_business_view(region_id: int | None = Query(None), db: Session = Depends(get_db)):
    """业务视图：按业务/子流程分组展示关联的节点池资源"""
    businesses = db.query(Business).filter(Business.is_deleted == False).order_by(Business.sort_order).all()

    all_tags = db.query(NodePoolTag).all()
    tags_by_pool: dict[int, list] = {}
    for t in all_tags:
        tags_by_pool.setdefault(t.node_pool_id, []).append(t)

    pool_query = db.query(NodePool).filter(NodePool.is_deleted == False)
    if region_id is not None:
        clusters_in_region = db.query(Cluster).filter(Cluster.region_id == region_id, Cluster.is_deleted == False).all()
        cluster_ids = [c.id for c in clusters_in_region]
        pool_query = pool_query.filter(NodePool.cluster_id.in_(cluster_ids))
    all_pools = pool_query.all()

    cluster_map = {}
    region_map = {}
    for p in all_pools:
        if p.cluster_id not in cluster_map:
            cluster = db.query(Cluster).filter(Cluster.id == p.cluster_id).first()
            cluster_map[p.cluster_id] = cluster
            if cluster and cluster.region_id not in region_map:
                region = db.query(Region).filter(Region.id == cluster.region_id).first()
                region_map[cluster.region_id] = region

    pool_data_map: dict[int, dict] = {}
    for p in all_pools:
        cluster = cluster_map.get(p.cluster_id)
        region = region_map.get(cluster.region_id) if cluster else None
        pool_data_map[p.id] = {
            "node_pool_id": p.id,
            "node_pool_name": p.name,
            "spec": p.spec,
            "default_spec": p.default_spec,
            "current_count": p.current_count,
            "cluster_id": p.cluster_id,
            "cluster_name": cluster.name if cluster else "",
            "region_id": cluster.region_id if cluster else 0,
            "region_name": region.name if region else "",
        }

    result = []
    tagged_pool_ids: set[int] = set()

    for biz in businesses:
        biz_pools: list[dict] = []
        sub_process_groups: list[dict] = []

        sp_pools_map: dict[int, list[dict]] = {}
        for sp in biz.sub_processes or []:
            if sp.is_deleted:
                continue
            sp_pools_map[sp.id] = []

        for pool_id, tags in tags_by_pool.items():
            if pool_id not in pool_data_map:
                continue
            for tag in tags:
                if tag.business_id != biz.id:
                    continue
                tagged_pool_ids.add(pool_id)
                pool_info = pool_data_map[pool_id]
                if tag.sub_process_id and tag.sub_process_id in sp_pools_map:
                    sp_pools_map[tag.sub_process_id].append(pool_info)
                elif not tag.sub_process_id:
                    biz_pools.append(pool_info)

        for sp in biz.sub_processes or []:
            if sp.is_deleted:
                continue
            sp_pools = sp_pools_map.get(sp.id, [])
            if sp_pools:
                sub_process_groups.append({
                    "sub_process_id": sp.id,
                    "sub_process_name": sp.name,
                    "node_pools": sp_pools,
                })

        if biz_pools or sub_process_groups:
            result.append({
                "business_id": biz.id,
                "business_name": biz.name,
                "node_pools": biz_pools,
                "sub_processes": sub_process_groups,
            })

    untagged = [p for pid, p in pool_data_map.items() if pid not in tagged_pool_ids]

    return success_response({
        "business_groups": result,
        "untagged_node_pools": untagged,
    })

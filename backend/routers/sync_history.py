"""同步历史 & 趋势查询 API

提供区域、节点池、业务、规格四个维度的资源变化趋势数据。
"""

import logging
from datetime import datetime
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from database import get_db
from models.sync_snapshot import SyncSnapshot, SyncSnapshotNodePool
from models.region import Region
from models.node_pool import NodePool
from models.spec import Spec
from schemas.sync import SyncSnapshotResponse, SyncSnapshotNodePoolResponse
from utils.response import success_response, error_response

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/sync-history", tags=["sync_history"])


def _parse_time(start_time: str | None, end_time: str | None):
    """解析时间参数，返回 (start_dt, end_dt)"""
    start_dt = None
    end_dt = None
    if start_time:
        try:
            start_dt = datetime.fromisoformat(start_time)
        except ValueError:
            pass
    if end_time:
        try:
            end_dt = datetime.fromisoformat(end_time)
        except ValueError:
            pass
    return start_dt, end_dt


# ── 区域维度趋势 ──────────────────────────────────────────────────

@router.get("/region")
def get_region_trend(
    region_id: int = Query(..., description="区域ID（必填）"),
    start_time: str | None = Query(None, description="开始时间 ISO格式"),
    end_time: str | None = Query(None, description="结束时间 ISO格式"),
    db: Session = Depends(get_db),
):
    """区域维度趋势 — 返回每次同步的 cluster_count/node_pool_count/node_count/spec_distribution"""
    region = db.query(Region).filter(Region.id == region_id).first()
    if not region:
        return error_response(1001, "区域不存在")

    start_dt, end_dt = _parse_time(start_time, end_time)

    query = db.query(SyncSnapshot).filter(SyncSnapshot.region_id == region_id)
    if start_dt:
        query = query.filter(SyncSnapshot.sync_time >= start_dt)
    if end_dt:
        query = query.filter(SyncSnapshot.sync_time <= end_dt)

    snapshots = query.order_by(SyncSnapshot.sync_time.asc()).all()
    result = [SyncSnapshotResponse.model_validate(snap).model_dump() for snap in snapshots]
    return success_response(result)


# ── 节点池维度趋势 ────────────────────────────────────────────────

@router.get("/node-pool")
def get_node_pool_trend(
    region_id: int = Query(..., description="区域ID（必填，用于缩小范围）"),
    node_pool_id: int | None = Query(None, description="节点池ID，不传则返回该区域所有节点池的趋势"),
    start_time: str | None = Query(None, description="开始时间"),
    end_time: str | None = Query(None, description="结束时间"),
    db: Session = Depends(get_db),
):
    """节点池维度趋势 — 返回每次同步时各节点池的 node_count 和 spec"""
    start_dt, end_dt = _parse_time(start_time, end_time)

    # 先找到该 region 下的所有 snapshot_id
    snapshot_ids = [
        s[0] for s in db.query(SyncSnapshot.id).filter(
            SyncSnapshot.region_id == region_id
        ).all()
    ]
    if not snapshot_ids:
        return success_response([])

    query = db.query(SyncSnapshotNodePool).filter(
        SyncSnapshotNodePool.snapshot_id.in_(snapshot_ids)
    )
    if node_pool_id:
        query = query.filter(SyncSnapshotNodePool.node_pool_id == node_pool_id)
    if start_dt or end_dt:
        # 通过 snapshot 的 sync_time 过滤
        snap_ids_with_time = set()
        for snap in db.query(SyncSnapshot).filter(SyncSnapshot.region_id == region_id).all():
            if start_dt and snap.sync_time < start_dt:
                continue
            if end_dt and snap.sync_time > end_dt:
                continue
            snap_ids_with_time.add(snap.id)
        query = query.filter(SyncSnapshotNodePool.snapshot_id.in_(snap_ids_with_time))

    details = query.order_by(SyncSnapshotNodePool.id.asc()).all()

    # 关联 snapshot 的 sync_time
    snap_time_map: dict[int, datetime] = {}
    for snap in db.query(SyncSnapshot).filter(SyncSnapshot.id.in_(
        {d.snapshot_id for d in details}
    )).all():
        snap_time_map[snap.id] = snap.sync_time

    result = []
    for d in details:
        item = SyncSnapshotNodePoolResponse.model_validate(d).model_dump()
        item["sync_time"] = (
            snap_time_map.get(d.snapshot_id, d.created_at).isoformat()
            if snap_time_map.get(d.snapshot_id) or d.created_at
            else None
        )
        result.append(item)
    return success_response(result)


# ── 业务维度趋势 ──────────────────────────────────────────────────

@router.get("/business")
def get_business_trend(
    region_id: int = Query(..., description="区域ID（必填）"),
    business_id: int = Query(..., description="业务ID（必填）"),
    start_time: str | None = Query(None, description="开始时间"),
    end_time: str | None = Query(None, description="结束时间"),
    db: Session = Depends(get_db),
):
    """业务维度趋势 — 聚合该业务关联的所有节点池在每次同步时的节点总数

    逻辑：筛选 SyncSnapshotNodePool 中 business_ids 包含该 business_id 的记录，
    按 snapshot_id 分组聚合 sum(node_count)。
    """
    start_dt, end_dt = _parse_time(start_time, end_time)

    snapshot_ids = [
        s[0] for s in db.query(SyncSnapshot.id).filter(
            SyncSnapshot.region_id == region_id
        ).all()
    ]
    if not snapshot_ids:
        return success_response([])

    # 获取带时间过滤的 snapshots
    snap_query = db.query(SyncSnapshot).filter(SyncSnapshot.region_id == region_id)
    if start_dt:
        snap_query = snap_query.filter(SyncSnapshot.sync_time >= start_dt)
    if end_dt:
        snap_query = snap_query.filter(SyncSnapshot.sync_time <= end_dt)
    valid_snaps = snap_query.order_by(SyncSnapshot.sync_time.asc()).all()
    valid_snap_ids = {s.id for s in valid_snaps}
    snap_id_to_time = {s.id: s.sync_time for s in valid_snaps}

    # 查询所有该 region 下的 node_pool 明细
    details = db.query(SyncSnapshotNodePool).filter(
        SyncSnapshotNodePool.snapshot_id.in_(valid_snap_ids)
    ).all()

    # 按 snapshot_id 聚合 — 只计入 business_ids 包含目标 business_id 的记录
    snap_agg: dict[int, int] = {}
    for d in details:
        biz_ids = d.get_business_ids()
        if business_id not in biz_ids:
            continue
        snap_agg[d.snapshot_id] = snap_agg.get(d.snapshot_id, 0) + (d.node_count or 0)

    result = []
    for snap in valid_snaps:
        result.append({
            "sync_time": snap.sync_time.isoformat(),
            "total_node_count": snap_agg.get(snap.id, 0),
        })
    return success_response(result)


# ── 节点池汇总趋势（新接口：按区域聚合所有节点池）────────────────

@router.get("/node-pools")
def get_node_pools_trend(
    region_id: int = Query(..., description="区域ID（必填）"),
    start_time: str | None = Query(None, description="开始时间"),
    end_time: str | None = Query(None, description="结束时间"),
    db: Session = Depends(get_db),
):
    """节点池维度汇总 — 返回该区域所有节点池在每个快照时间点的 node_count。

    数据结构: { time_points: [...], node_pools: [{node_pool_id, node_pool_name, cluster_name, history: [{time, node_count}]}] }
    """
    start_dt, end_dt = _parse_time(start_time, end_time)

    # 获取该 region 下所有有效 snapshots，按时排序
    snap_query = db.query(SyncSnapshot).filter(SyncSnapshot.region_id == region_id)
    if start_dt:
        snap_query = snap_query.filter(SyncSnapshot.sync_time >= start_dt)
    if end_dt:
        snap_query = snap_query.filter(SyncSnapshot.sync_time <= end_dt)
    snaps = snap_query.order_by(SyncSnapshot.sync_time.asc()).all()
    if not snaps:
        return success_response({"time_points": [], "node_pools": []})

    snap_ids = [s.id for s in snaps]
    time_points = [s.sync_time.isoformat() for s in snaps]
    snap_time_map = {s.id: s.sync_time.isoformat() for s in snaps}

    # 查询所有明細（按快照ID降序，确保最新数据优先）
    details = db.query(SyncSnapshotNodePool).filter(
        SyncSnapshotNodePool.snapshot_id.in_(snap_ids)
    ).order_by(SyncSnapshotNodePool.snapshot_id.desc()).all()

    logger.info(f"[Trend:node-pools] region_id={region_id}, snapshots={len(snaps)}, "
                f"details={len(details)}, time_points={len(time_points)}")

    # 按 node_pool_id 分组，每个 node_pool 维护 {time: node_count}
    pool_data: dict[int, dict] = {}  # node_pool_id -> { node_pool_name, cluster_name, time_map }
    for d in details:
        t = snap_time_map.get(d.snapshot_id)
        if not t:
            continue
        if d.node_pool_id not in pool_data:
            pool_data[d.node_pool_id] = {
                "node_pool_name": d.node_pool_name,
                "cluster_name": d.cluster_name,
                "spec": d.spec or "",
                "time_map": {},
            }
        pool_data[d.node_pool_id]["time_map"][t] = d.node_count

    # 从 NodePool 表获取当前集群名称，确保始终返回最新数据
    current_cluster_map: dict[int, str] = {}
    current_pool_name_map: dict[int, str] = {}
    pool_ids = list(pool_data.keys())
    if pool_ids:
        from sqlalchemy.orm import joinedload
        live_pools = db.query(NodePool).options(
            joinedload(NodePool.cluster)
        ).filter(NodePool.id.in_(pool_ids)).all()
        for p in live_pools:
            current_pool_name_map[p.id] = p.name
            if p.cluster:
                current_cluster_map[p.id] = p.cluster.name or ""

    # 构建返回结构（按 cluster_name 再按 pool_id 排序，同一集群的节点池聚合显示）
    node_pools = []
    for pool_id, info in sorted(pool_data.items(), key=lambda x: (
        current_cluster_map.get(x[0], x[1].get("cluster_name", "")),
        x[0],
    )):
        history = []
        for tp in time_points:
            history.append({
                "time": tp,
                "node_count": info["time_map"].get(tp, 0),
            })
        node_pools.append({
            "node_pool_id": pool_id,
            "node_pool_name": current_pool_name_map.get(pool_id, info["node_pool_name"]),
            "cluster_name": current_cluster_map.get(pool_id, info["cluster_name"]),
            "spec": info.get("spec", ""),
            "history": history,
        })

    logger.info(f"[Trend:node-pools] 返回 {len(node_pools)} 个节点池的趋势数据")

    return success_response({
        "time_points": time_points,
        "node_pools": node_pools,
    })


# ── 业务汇总趋势（新接口：按区域聚合所有业务）────────────────────

@router.get("/businesses")
def get_businesses_trend(
    region_id: int = Query(..., description="区域ID（必填）"),
    start_time: str | None = Query(None, description="开始时间"),
    end_time: str | None = Query(None, description="结束时间"),
    db: Session = Depends(get_db),
):
    """业务维度汇总 — 聚合该区域下所有业务在每个快照时间点的总节点数。

    数据结构: { time_points: [...], businesses: [{business_id, business_name, history: [{time, node_count}]}] }
    """
    from models.business import Business

    start_dt, end_dt = _parse_time(start_time, end_time)

    # 获取该 region 下所有有效 snapshots
    snap_query = db.query(SyncSnapshot).filter(SyncSnapshot.region_id == region_id)
    if start_dt:
        snap_query = snap_query.filter(SyncSnapshot.sync_time >= start_dt)
    if end_dt:
        snap_query = snap_query.filter(SyncSnapshot.sync_time <= end_dt)
    snaps = snap_query.order_by(SyncSnapshot.sync_time.asc()).all()
    if not snaps:
        return success_response({"time_points": [], "businesses": []})

    snap_ids = [s.id for s in snaps]
    time_points = [s.sync_time.isoformat() for s in snaps]
    snap_time_map = {s.id: s.sync_time.isoformat() for s in snaps}

    # 查询所有明细
    details = db.query(SyncSnapshotNodePool).filter(
        SyncSnapshotNodePool.snapshot_id.in_(snap_ids)
    ).all()

    # 按 business_id 分组聚合: {business_id: {time: total_node_count}}
    biz_data: dict[int, dict[str, int]] = {}
    for d in details:
        biz_ids = d.get_business_ids()
        t = snap_time_map.get(d.snapshot_id)
        if not t or not biz_ids:
            continue
        for bid in biz_ids:
            if bid not in biz_data:
                biz_data[bid] = {}
            biz_data[bid][t] = biz_data[bid].get(t, 0) + (d.node_count or 0)

    # 获取业务名称映射
    all_biz_ids = list(biz_data.keys())
    biz_name_map: dict[int, str] = {}
    if all_biz_ids:
        businesses = db.query(Business).filter(Business.id.in_(all_biz_ids)).all()
        for b in businesses:
            biz_name_map[b.id] = b.name

    # 构建返回结构
    result_biz = []
    for bid in sorted(biz_data.keys()):
        time_map = biz_data[bid]
        history = []
        for tp in time_points:
            history.append({
                "time": tp,
                "node_count": time_map.get(tp, 0),
            })
        result_biz.append({
            "business_id": bid,
            "business_name": biz_name_map.get(bid, f"业务#{bid}"),
            "history": history,
        })

    return success_response({
        "time_points": time_points,
        "businesses": result_biz,
    })


# ── 规格汇总趋势 ──────────────────────────────────────────────────

@router.get("/specs")
def get_specs_trend(
    region_id: int = Query(..., description="区域ID（必填）"),
    start_time: str | None = Query(None, description="开始时间"),
    end_time: str | None = Query(None, description="结束时间"),
    db: Session = Depends(get_db),
):
    """规格维度汇总 — 按规格名称汇聚该区域所有节点池在每个快照时间点的节点总数。

    数据结构: { time_points: [...], specs: [{spec, type, card_model, card_count, history: [{time, node_count}]}] }
    """
    start_dt, end_dt = _parse_time(start_time, end_time)

    # 获取该 region 下所有有效 snapshots，按时排序
    snap_query = db.query(SyncSnapshot).filter(SyncSnapshot.region_id == region_id)
    if start_dt:
        snap_query = snap_query.filter(SyncSnapshot.sync_time >= start_dt)
    if end_dt:
        snap_query = snap_query.filter(SyncSnapshot.sync_time <= end_dt)
    snaps = snap_query.order_by(SyncSnapshot.sync_time.asc()).all()
    if not snaps:
        return success_response({"time_points": [], "specs": []})

    snap_ids = [s.id for s in snaps]
    time_points = [s.sync_time.isoformat() for s in snaps]
    snap_time_map = {s.id: s.sync_time.isoformat() for s in snaps}

    # 查询所有明细
    details = db.query(SyncSnapshotNodePool).filter(
        SyncSnapshotNodePool.snapshot_id.in_(snap_ids)
    ).all()

    # 按 spec 字段分组聚合：{spec_name: {time: total_node_count}}
    spec_data: dict[str, dict[str, int]] = {}
    for d in details:
        spec_name = (d.spec or "").strip()
        if not spec_name:
            continue
        t = snap_time_map.get(d.snapshot_id)
        if not t:
            continue
        if spec_name not in spec_data:
            spec_data[spec_name] = {}
        spec_data[spec_name][t] = spec_data[spec_name].get(t, 0) + (d.node_count or 0)

    # 查询规格类型映射
    spec_name_to_type: dict[str, str] = {}
    # 卡型号/单台卡数一并带出：前端要在 GPU/NPU 规格上额外展示总卡数（节点数 × 单台卡数）
    spec_name_to_card_model: dict[str, str | None] = {}
    spec_name_to_card_count: dict[str, int | None] = {}
    all_spec_names = list(spec_data.keys())
    if all_spec_names:
        spec_rows = db.query(Spec).filter(Spec.name.in_(all_spec_names)).all()
        for s in spec_rows:
            spec_name_to_type[s.name] = (s.type or "CPU").strip()
            spec_name_to_card_model[s.name] = s.card_model
            spec_name_to_card_count[s.name] = s.card_count

    # 构建返回结构（按类型排序：NPU → GPU → CPU，同类型内按名称排序）
    TYPE_ORDER = {"NPU": 0, "GPU": 1, "CPU": 2}
    sorted_specs = sorted(spec_data.keys(), key=lambda n: (TYPE_ORDER.get(spec_name_to_type.get(n, "CPU"), 99), n))
    result_specs = []
    for spec_name in sorted_specs:
        time_map = spec_data[spec_name]
        history = []
        for tp in time_points:
            history.append({
                "time": tp,
                "node_count": time_map.get(tp, 0),
            })
        result_specs.append({
            "spec": spec_name,
            "type": spec_name_to_type.get(spec_name, "CPU"),
            # 规格库里没登记过的规格（历史遗留）取不到卡信息，前端按缺省处理
            "card_model": spec_name_to_card_model.get(spec_name),
            "card_count": spec_name_to_card_count.get(spec_name),
            "history": history,
        })

    return success_response({
        "time_points": time_points,
        "specs": result_specs,
    })


# ── 规格分布明细 ──────────────────────────────────────────────────

@router.get("/spec-distribution")
def get_spec_distribution(
    region_id: int = Query(..., description="区域ID"),
    start_time: str | None = Query(None, description="开始时间"),
    end_time: str | None = Query(None, description="结束时间"),
    db: Session = Depends(get_db),
):
    """返回每个时间点上各规格节点数，便于前端绘制堆叠图或系列图"""
    start_dt, end_dt = _parse_time(start_time, end_time)

    query = db.query(SyncSnapshot).filter(SyncSnapshot.region_id == region_id)
    if start_dt:
        query = query.filter(SyncSnapshot.sync_time >= start_dt)
    if end_dt:
        query = query.filter(SyncSnapshot.sync_time <= end_dt)

    snapshots = query.order_by(SyncSnapshot.sync_time.asc()).all()

    # 收集所有规格名
    all_specs: set[str] = set()
    for snap in snapshots:
        all_specs.update(snap.get_spec_distribution().keys())

    times = [snap.sync_time.isoformat() for snap in snapshots]
    series: dict[str, list[dict]] = {}
    for spec in sorted(all_specs):
        series[spec] = []
        for snap in snapshots:
            dist = snap.get_spec_distribution()
            series[spec].append({
                "time": snap.sync_time.isoformat(),
                "value": float(dist.get(spec, 0)),
            })

    return success_response({"times": times, "series": series})

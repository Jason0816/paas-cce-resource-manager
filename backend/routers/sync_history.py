"""同步历史 & 趋势查询 API

提供区域、节点池、业务、规格四个维度的资源变化趋势数据。
"""

import logging
from datetime import datetime
from typing import Annotated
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


# ════════════════════════════════════════════════════════════
# 趋势接口公共能力：时间轴聚合 / 行过滤 / 排序 / 分页
#
# 三个汇总维度（节点池 / 业务 / 规格）的数据形状一致，差异只在「行」的字段名，
# 所以过滤、排序、分页统一在这里处理，接口里只负责组装行。
# 所有参数都是可选的：不传时行为与改造前完全一致（全量、原始时间点）。
# ════════════════════════════════════════════════════════════

GRANULARITY_CHOICES = ("raw", "day", "week", "month")

# 业务维度的资源类型：通算(CPU) / 智算(GPU+NPU) / 不拆分
RESOURCE_TYPE_ALL = "ALL"
RESOURCE_TYPE_CPU = "CPU"
RESOURCE_TYPE_AI = "AI"
RESOURCE_TYPE_CHOICES = (RESOURCE_TYPE_ALL, RESOURCE_TYPE_CPU, RESOURCE_TYPE_AI)

# 快照里 spec 为空时的占位名，按通算处理
UNKNOWN_SPEC = "（未知规格）"


def _bucket_key(dt: datetime, granularity: str) -> str:
    """把快照时间归入周期桶"""
    if granularity == "day":
        return dt.strftime("%Y-%m-%d")
    if granularity == "week":
        iso = dt.isocalendar()
        return f"{iso[0]}-W{iso[1]:02d}"
    if granularity == "month":
        return dt.strftime("%Y-%m")
    return dt.isoformat()


def _build_time_axis(snaps, granularity: str = "raw"):
    """把快照列表收敛成时间轴。

    raw             — 每个快照一个时间点（原有行为）
    day/week/month  — 每个周期只保留**最后一个快照**，时间点仍用该快照的真实时间，
                      于是聚合值天然是「期末值」，前端的时间格式化逻辑无需改动。

    返回 (time_points, snap_time_map)；snap_time_map 只保留被选中的快照，
    明细里其他快照的行会自然被跳过。
    """
    gran = granularity if granularity in GRANULARITY_CHOICES else "raw"
    if gran == "raw":
        return (
            [s.sync_time.isoformat() for s in snaps],
            {s.id: s.sync_time.isoformat() for s in snaps},
        )
    buckets: dict[str, object] = {}
    for s in snaps:  # snaps 已按时间升序，后写覆盖先写 → 保留每周期最后一个
        buckets[_bucket_key(s.sync_time, gran)] = s
    kept = sorted(buckets.values(), key=lambda s: s.sync_time)
    return (
        [s.sync_time.isoformat() for s in kept],
        {s.id: s.sync_time.isoformat() for s in kept},
    )


def _row_values(row: dict) -> list[int]:
    return [int(h.get("node_count") or 0) for h in row.get("history", [])]


def _row_delta(row: dict) -> int:
    values = _row_values(row)
    if not values:
        return 0
    return values[-1] - values[0]


def _row_is_idle(row: dict) -> bool:
    return all(v == 0 for v in _row_values(row))


def _filter_rows(
    rows: list[dict],
    *,
    name_key: str,
    search: str | None = None,
    spec: str | None = None,
    rtype: str | None = None,
    business: str | None = None,
    cluster: str | None = None,
    change_type: str | None = None,
    hide_idle: bool = False,
    gpu_only: bool = False,
) -> list[dict]:
    """按前端筛选条件过滤行（在内存里做，行数最多几百条）"""
    out = rows
    if search and search.strip():
        kw = search.strip().lower()
        out = [r for r in out if kw in str(r.get(name_key) or "").lower()]
    if spec:
        out = [r for r in out if (r.get("spec") or "") == spec]
    if rtype:
        out = [r for r in out if (r.get("type") or "") == rtype]
    if business:
        out = [r for r in out if (r.get("business_name") or "") == business]
    if cluster:
        out = [r for r in out if (r.get("cluster_name") or "") == cluster]
    if change_type and change_type != "all":
        if change_type == "expand":
            out = [r for r in out if _row_delta(r) > 0]
        elif change_type == "shrink":
            out = [r for r in out if _row_delta(r) < 0]
        elif change_type == "none":
            out = [r for r in out if _row_delta(r) == 0]
    if hide_idle:
        out = [r for r in out if not _row_is_idle(r)]
    if gpu_only:
        if rtype is None and any("type" in r for r in out):
            out = [r for r in out if (r.get("type") or "") == "GPU"]
        else:
            out = [r for r in out if "gpu" in (r.get("spec") or "").lower()]
    return out


def _sort_and_paginate(
    rows: list[dict],
    *,
    name_key: str,
    sort_key: str | None = None,
    sort_order: str = "asc",
    page: int = 1,
    page_size: int = 0,
):
    """排序 + 分页，返回 (当前页行, 过滤后总数)"""
    total = len(rows)
    getters = {
        "name": lambda r: str(r.get(name_key) or ""),
        "cluster": lambda r: str(r.get("cluster_name") or ""),
        "spec": lambda r: str(r.get("spec") or ""),
        "type": lambda r: str(r.get("type") or ""),
        "business": lambda r: str(r.get("business_name") or ""),
        "first": lambda r: _row_values(r)[0] if r.get("history") else 0,
        "last": lambda r: _row_values(r)[-1] if r.get("history") else 0,
        "delta": _row_delta,
    }
    if sort_key in getters:
        rows = sorted(rows, key=getters[sort_key], reverse=(sort_order == "desc"))
    if page_size and page_size > 0:
        start = (max(1, page) - 1) * page_size
        rows = rows[start:start + page_size]
    return rows, total


def _drop_unchanged_time_points(time_points: list[str], rows: list[dict]) -> tuple[list[str], list[dict]]:
    """只保留「至少有一条数据发生变化」的时间点（首点始终保留）。

    日更快照里大量时间点整表都没变化，这些列对读表没有价值却一直占宽度。
    """
    if len(time_points) < 2 or not rows:
        return time_points, rows

    values = [[int(h.get("node_count") or 0) for h in r.get("history", [])] for r in rows]
    keep = [0]
    for i in range(1, len(time_points)):
        if any(v[i] != v[keep[-1]] for v in values):
            keep.append(i)

    if len(keep) == len(time_points):
        return time_points, rows

    new_points = [time_points[i] for i in keep]
    new_rows = []
    for r in rows:
        row = dict(r)
        row["history"] = [r["history"][i] for i in keep]
        # 业务智算行的规格明细也要跟着裁
        if r.get("spec_breakdown"):
            new_rows_breakdown = []
            for b in r["spec_breakdown"]:
                nb = dict(b)
                nb["history"] = [b["history"][i] for i in keep]
                if b.get("cards") is not None:
                    nb["cards"] = [b["cards"][i] for i in keep]
                new_rows_breakdown.append(nb)
            row["spec_breakdown"] = new_rows_breakdown
        new_rows.append(row)
    return new_points, new_rows


def _trend_payload(
    *,
    time_points: list[str],
    key: str,
    rows: list[dict],
    total: int,
    total_all: int,
    facets: dict,
    granularity: str,
    page: int,
    page_size: int,
) -> dict:
    return {
        "time_points": time_points,
        key: rows,
        "total": total,
        "total_all": total_all,
        "facets": facets,
        "granularity": granularity,
        "page": page,
        "page_size": page_size,
    }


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
    granularity: Annotated[str, Query(description="时间粒度: raw/day/week/month")] = "raw",
    search: Annotated[str | None, Query(description="按节点池名称模糊搜索")] = None,
    spec: Annotated[str | None, Query(description="按节点规格精确筛选")] = None,
    cluster: Annotated[str | None, Query(description="按集群名称精确筛选")] = None,
    change_type: Annotated[str | None, Query(description="变化类型: all/expand/shrink/none")] = None,
    hide_idle: Annotated[bool, Query(description="隐藏全周期为 0 的节点池")] = False,
    changed_only: Annotated[bool, Query(description="只保留发生变化的时间点")] = False,
    gpu_only: Annotated[bool, Query(description="仅保留 GPU 规格")] = False,
    sort_key: Annotated[str | None, Query(description="排序字段: name/cluster/spec/first/last/delta")] = None,
    sort_order: Annotated[str, Query(description="排序方向: asc/desc")] = "asc",
    page: Annotated[int, Query(description="页码，从 1 开始")] = 1,
    page_size: Annotated[int, Query(description="每页条数；0 表示不分页（返回全部）")] = 0,
    db: Session = Depends(get_db),
):
    """节点池维度汇总 — 返回该区域所有节点池在每个快照时间点的 node_count。

    数据结构: { time_points: [...], node_pools: [...], total, total_all, facets, granularity, page, page_size }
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
        return success_response(_trend_payload(
            time_points=[], key="node_pools", rows=[], total=0, total_all=0,
            facets={"clusters": [], "specs": []}, granularity=granularity,
            page=page, page_size=page_size,
        ))

    time_points, snap_time_map = _build_time_axis(snaps, granularity)
    snap_ids = list(snap_time_map.keys())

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

    logger.info(f"[Trend:node-pools] region_id={region_id}, granularity={granularity}, "
                f"节点池总数={len(node_pools)}")

    if changed_only:
        time_points, node_pools = _drop_unchanged_time_points(time_points, node_pools)

    # 下拉选项取自**未过滤**的完整集合，保证筛选后选项不会消失
    facets = {
        "clusters": sorted({r["cluster_name"] for r in node_pools if r.get("cluster_name")}),
        "specs": sorted({r["spec"] for r in node_pools if r.get("spec")}),
    }

    filtered = _filter_rows(
        node_pools, name_key="node_pool_name", search=search, spec=spec,
        cluster=cluster, change_type=change_type, hide_idle=hide_idle, gpu_only=gpu_only,
    )
    page_rows, total = _sort_and_paginate(
        filtered, name_key="node_pool_name", sort_key=sort_key,
        sort_order=sort_order, page=page, page_size=page_size,
    )

    return success_response(_trend_payload(
        time_points=time_points, key="node_pools", rows=page_rows,
        total=total, total_all=len(node_pools), facets=facets,
        granularity=granularity, page=page, page_size=page_size,
    ))


# ── 业务汇总趋势（新接口：按区域聚合所有业务）────────────────────

@router.get("/businesses")
def get_businesses_trend(
    region_id: int = Query(..., description="区域ID（必填）"),
    start_time: str | None = Query(None, description="开始时间"),
    end_time: str | None = Query(None, description="结束时间"),
    granularity: Annotated[str, Query(description="时间粒度: raw/day/week/month")] = "raw",
    search: Annotated[str | None, Query(description="按业务名称模糊搜索")] = None,
    business: Annotated[str | None, Query(description="按业务名称精确筛选")] = None,
    change_type: Annotated[str | None, Query(description="变化类型: all/expand/shrink/none")] = None,
    hide_idle: Annotated[bool, Query(description="隐藏全周期为 0 的业务")] = False,
    changed_only: Annotated[bool, Query(description="只保留发生变化的时间点")] = False,
    split_type: Annotated[bool, Query(description="按资源类型拆分：通算(CPU)/智算(GPU+NPU)")] = False,
    resource_type: Annotated[str, Query(description="只看某类资源: ALL/CPU/AI（仅拆分行生效）")] = RESOURCE_TYPE_ALL,
    sort_key: Annotated[str | None, Query(description="排序字段: name/first/last/delta")] = None,
    sort_order: Annotated[str, Query(description="排序方向: asc/desc")] = "asc",
    page: Annotated[int, Query(description="页码，从 1 开始")] = 1,
    page_size: Annotated[int, Query(description="每页条数；0 表示不分页（返回全部）")] = 0,
    db: Session = Depends(get_db),
):
    """业务维度汇总 — 聚合该区域下所有业务在每个快照时间点的总节点数。

    数据结构: { time_points: [...], businesses: [...], total, total_all, facets, granularity, page, page_size }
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
        return success_response(_trend_payload(
            time_points=[], key="businesses", rows=[], total=0, total_all=0,
            facets={"businesses": []}, granularity=granularity,
            page=page, page_size=page_size,
        ))

    time_points, snap_time_map = _build_time_axis(snaps, granularity)
    snap_ids = list(snap_time_map.keys())

    # 查询所有明细
    details = db.query(SyncSnapshotNodePool).filter(
        SyncSnapshotNodePool.snapshot_id.in_(snap_ids)
    ).all()

    # ── 规格 → 类型 / 单台卡数：用于把「通算(CPU)」与「智算(GPU/NPU)」分开 ──
    spec_names = {((d.spec or "").strip() or UNKNOWN_SPEC) for d in details}
    spec_type_map: dict[str, str] = {}
    spec_card_map: dict[str, int] = {}
    spec_model_map: dict[str, str] = {}
    known = [n for n in spec_names if n != UNKNOWN_SPEC]
    if known:
        for s in db.query(Spec).filter(Spec.name.in_(known)).all():
            spec_type_map[s.name] = (s.type or "CPU").strip().upper()
            if s.card_count:
                spec_card_map[s.name] = int(s.card_count)
            if s.card_model:
                spec_model_map[s.name] = s.card_model

    def _is_ai(spec_name: str) -> bool:
        """GPU/NPU 归为智算；规格库没登记的类型按通算处理"""
        return spec_type_map.get(spec_name, "CPU") in ("GPU", "NPU")

    # 每业务 × 每规格 × 每时点的节点数
    biz_spec_data: dict[int, dict[str, dict[str, int]]] = {}
    for d in details:
        biz_ids = d.get_business_ids()
        t = snap_time_map.get(d.snapshot_id)
        if not t or not biz_ids:
            continue
        spec = (d.spec or "").strip() or UNKNOWN_SPEC
        for bid in biz_ids:
            biz_spec_data.setdefault(bid, {}).setdefault(spec, {})
            biz_spec_data[bid][spec][t] = biz_spec_data[bid][spec].get(t, 0) + (d.node_count or 0)

    # 获取业务名称映射
    all_biz_ids = list(biz_spec_data.keys())
    biz_name_map: dict[int, str] = {}
    if all_biz_ids:
        businesses = db.query(Business).filter(Business.id.in_(all_biz_ids)).all()
        for b in businesses:
            biz_name_map[b.id] = b.name

    def _history_of(bid: int, spec_filter) -> list[dict]:
        totals: dict[str, int] = {}
        for spec, time_map in biz_spec_data.get(bid, {}).items():
            if not spec_filter(spec):
                continue
            for tp, v in time_map.items():
                totals[tp] = totals.get(tp, 0) + v
        return [{"time": tp, "node_count": totals.get(tp, 0)} for tp in time_points]

    def _cards_of(bid: int) -> list[int]:
        """智算卡数 = Σ(该规格节点数 × 单台卡数)，按时间点对齐"""
        totals: dict[str, int] = {}
        for spec, time_map in biz_spec_data.get(bid, {}).items():
            if not _is_ai(spec):
                continue
            per_node = spec_card_map.get(spec, 0)
            if not per_node:
                continue
            for tp, v in time_map.items():
                totals[tp] = totals.get(tp, 0) + v * per_node
        return [totals.get(tp, 0) for tp in time_points]

    # 构建返回结构
    result_biz: list[dict] = []
    for bid in sorted(biz_spec_data.keys()):
        name = biz_name_map.get(bid, f"业务#{bid}")
        if not split_type:
            result_biz.append({
                "business_id": bid,
                "business_name": name,
                "resource_type": RESOURCE_TYPE_ALL,
                "history": _history_of(bid, lambda _s: True),
            })
            continue

        rows_by_type = []
        for rtype, pred in (
            (RESOURCE_TYPE_CPU, lambda s: not _is_ai(s)),
            (RESOURCE_TYPE_AI, _is_ai),
        ):
            history = _history_of(bid, pred)
            # 没有该类资源就不占一行（避免每个业务都挂一条 0 的智算行）
            if not any(h["node_count"] for h in history):
                continue
            row = {
                "business_id": bid,
                "business_name": name,
                "resource_type": rtype,
                "history": history,
            }
            if rtype == RESOURCE_TYPE_AI:
                row["cards"] = _cards_of(bid)
                # 规格明细：展开后能看到每个 GPU/NPU 规格各有多少台、多少卡
                breakdown = []
                for spec, time_map in biz_spec_data.get(bid, {}).items():
                    if not _is_ai(spec):
                        continue
                    per_node = spec_card_map.get(spec, 0)
                    breakdown.append({
                        "spec": spec,
                        "card_model": spec_model_map.get(spec),
                        "card_count": per_node or None,
                        "history": [{"time": tp, "node_count": time_map.get(tp, 0)} for tp in time_points],
                        "cards": [time_map.get(tp, 0) * per_node for tp in time_points],
                    })
                # 按最终节点数倒序，最占资源的规格排前面
                breakdown.sort(key=lambda b: (b["history"][-1]["node_count"] if b["history"] else 0), reverse=True)
                row["spec_breakdown"] = breakdown
            rows_by_type.append(row)

        # 两类都为 0 时至少保留一行，避免业务凭空消失
        if not rows_by_type:
            rows_by_type.append({
                "business_id": bid,
                "business_name": name,
                "resource_type": RESOURCE_TYPE_CPU,
                "history": _history_of(bid, lambda _s: True),
            })
        result_biz.extend(rows_by_type)

    if changed_only:
        time_points, result_biz = _drop_unchanged_time_points(time_points, result_biz)

    # 下拉选项取自未按类型过滤前的全量，避免"筛了智算后业务列表变少"
    facets = {
        "businesses": sorted({r["business_name"] for r in result_biz if r.get("business_name")}),
        "resource_types": [t for t in (RESOURCE_TYPE_CPU, RESOURCE_TYPE_AI)
                           if any(r.get("resource_type") == t for r in result_biz)],
    }
    if split_type and resource_type and resource_type != RESOURCE_TYPE_ALL:
        result_biz = [r for r in result_biz if r.get("resource_type") == resource_type]

    filtered = _filter_rows(
        result_biz, name_key="business_name", search=search, business=business,
        change_type=change_type, hide_idle=hide_idle,
    )
    page_rows, total = _sort_and_paginate(
        filtered, name_key="business_name", sort_key=sort_key,
        sort_order=sort_order, page=page, page_size=page_size,
    )

    return success_response(_trend_payload(
        time_points=time_points, key="businesses", rows=page_rows,
        total=total, total_all=len(result_biz), facets=facets,
        granularity=granularity, page=page, page_size=page_size,
    ))


# ── 规格汇总趋势 ──────────────────────────────────────────────────

@router.get("/specs")
def get_specs_trend(
    region_id: int = Query(..., description="区域ID（必填）"),
    start_time: str | None = Query(None, description="开始时间"),
    end_time: str | None = Query(None, description="结束时间"),
    granularity: Annotated[str, Query(description="时间粒度: raw/day/week/month")] = "raw",
    search: Annotated[str | None, Query(description="按规格名称模糊搜索")] = None,
    type: Annotated[str | None, Query(description="按规格类型精确筛选: CPU/GPU/NPU")] = None,
    change_type: Annotated[str | None, Query(description="变化类型: all/expand/shrink/none")] = None,
    hide_idle: Annotated[bool, Query(description="隐藏全周期为 0 的规格")] = False,
    changed_only: Annotated[bool, Query(description="只保留发生变化的时间点")] = False,
    gpu_only: Annotated[bool, Query(description="仅保留 GPU 规格")] = False,
    sort_key: Annotated[str | None, Query(description="排序字段: name/type/first/last/delta")] = None,
    sort_order: Annotated[str, Query(description="排序方向: asc/desc")] = "asc",
    page: Annotated[int, Query(description="页码，从 1 开始")] = 1,
    page_size: Annotated[int, Query(description="每页条数；0 表示不分页（返回全部）")] = 0,
    db: Session = Depends(get_db),
):
    """规格维度汇总 — 按规格名称汇聚该区域所有节点池在每个快照时间点的节点总数。

    数据结构: { time_points: [...], specs: [{spec, type, card_model, card_count, history: [...]}], total, total_all, facets, ... }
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
        return success_response(_trend_payload(
            time_points=[], key="specs", rows=[], total=0, total_all=0,
            facets={"types": [], "specs": []}, granularity=granularity,
            page=page, page_size=page_size,
        ))

    time_points, snap_time_map = _build_time_axis(snaps, granularity)
    snap_ids = list(snap_time_map.keys())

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

    if changed_only:
        time_points, result_specs = _drop_unchanged_time_points(time_points, result_specs)

    facets = {
        "types": [t for t in ("CPU", "GPU", "NPU") if any(r.get("type") == t for r in result_specs)],
        "specs": sorted({r["spec"] for r in result_specs if r.get("spec")}),
    }
    filtered = _filter_rows(
        result_specs, name_key="spec", search=search, rtype=type,
        change_type=change_type, hide_idle=hide_idle, gpu_only=gpu_only,
    )
    page_rows, total = _sort_and_paginate(
        filtered, name_key="spec", sort_key=sort_key,
        sort_order=sort_order, page=page, page_size=page_size,
    )

    return success_response(_trend_payload(
        time_points=time_points, key="specs", rows=page_rows,
        total=total, total_all=len(result_specs), facets=facets,
        granularity=granularity, page=page, page_size=page_size,
    ))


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

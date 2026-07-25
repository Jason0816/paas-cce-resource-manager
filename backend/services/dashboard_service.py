"""仪表盘服务"""

import logging
from datetime import date as date_type, timedelta
from sqlalchemy.orm import Session
from sqlalchemy import func
from models.business import Business
from models.cluster import Cluster
from models.node_pool import NodePool, node_pool_tags
from models.node import Node
from models.region import Region
from models.spec import Spec
from models.business_requirement import BusinessRequirement
from models.supply import Supply
from models.spec_replace_rule import SpecReplaceRule
from schemas.dashboard import (
    DashboardSummary, CardsSummary, SpecDemandItem, SatisfactionItem, SpecGapSummary,
    SpecTypeSummary, BusinessReqDistribution, RegionNodeDistribution,
    RegionSupplyDistribution, UrgentGapItem,
    BusinessResourceSatisfactionItem, GapTrendPoint, GapDetailRow,
    PendingTasks, LowSatisfactionBiz, SpWithoutReq,
)
from models.sub_process import SubProcess
from services.gap_service import calculate_all_gaps, calculate_business_gap, _get_pool_default_spec, _get_pool_effective_count

logger = logging.getLogger(__name__)


def _calculate_cards(db, region_id, source, target_date, demand_by_spec, allocation_by_spec, supply_by_spec, all_reqs, cluster_ids, gaps, spec_map, overall_satisfaction_rate):
    region_count = db.query(Region).count()
    business_count = db.query(Business).count()
    businesses_with_sub_process = db.query(Business).filter(Business.sub_processes.any()).count()
    cluster_query = db.query(Cluster).filter(Cluster.is_deleted == False)
    if region_id is not None:
        cluster_query = cluster_query.filter(Cluster.region_id == region_id)
    cluster_count = cluster_query.count()
    pool_query = db.query(NodePool).filter(NodePool.is_deleted == False)
    cids = cluster_ids if cluster_ids else []
    if cids:
        pool_query = pool_query.filter(NodePool.cluster_id.in_(cids))
    pool_count = pool_query.count()
    node_count = 0
    if cids:
        pool_list = db.query(NodePool).filter(NodePool.cluster_id.in_(cids), NodePool.is_deleted == False).all()
        node_count = sum(p.current_count or p.desired_count for p in pool_list)
    else:
        all_pools = db.query(NodePool).filter(NodePool.is_deleted == False).all()
        node_count = sum(p.current_count or p.desired_count for p in all_pools)

    total_req_specs = len(all_reqs)
    manual_requirement_count = db.query(BusinessRequirement).filter(BusinessRequirement.is_deleted == False, BusinessRequirement.source == "manual").count()
    calculated_requirement_count = db.query(BusinessRequirement).filter(BusinessRequirement.is_deleted == False, BusinessRequirement.source == "calculated").count()
    requirement_count = sum(demand_by_spec.values())

    supply_query = db.query(Supply)
    if region_id is not None:
        supply_query = supply_query.filter(Supply.region_id == region_id)
    all_supplies = supply_query.all()
    supply_by_type: dict[str, int] = {"CPU": 0, "GPU": 0, "NPU": 0}
    total_supply_quantity = 0
    for s in all_supplies:
        total_supply_quantity += s.available_quantity
        sp = spec_map.get(s.spec)
        t = sp.type if sp else "CPU"
        supply_by_type[t] = supply_by_type.get(t, 0) + s.available_quantity

    total_cpu_demand = sum((spec_map.get(sn).cpu_cores if spec_map.get(sn) else 0) * qty for sn, qty in demand_by_spec.items())
    total_cpu_allocated = sum((spec_map.get(sn).cpu_cores if spec_map.get(sn) else 0) * qty for sn, qty in allocation_by_spec.items())
    total_memory_demand = sum((spec_map.get(sn).memory_gb if spec_map.get(sn) else 0) * qty for sn, qty in demand_by_spec.items())
    total_memory_allocated = sum((spec_map.get(sn).memory_gb if spec_map.get(sn) else 0) * qty for sn, qty in allocation_by_spec.items())

    total_gap_count = sum(sum(sg.gap for sg in g.spec_gaps if sg.gap > 0) for g in gaps)

    max_gap_spec = ""
    max_gap_count = 0
    today = date_type.today()
    future_limit = today + timedelta(days=30)
    for g in gaps:
        for sg in g.spec_gaps:
            if sg.gap > max_gap_count:
                max_gap_spec = sg.spec
                max_gap_count = sg.gap

    return CardsSummary(
        total_regions=region_count, total_clusters=cluster_count,
        total_node_pools=pool_count, total_nodes=node_count,
        total_businesses=business_count, businesses_with_sub_process=businesses_with_sub_process,
        total_requirement_specs=total_req_specs,
        manual_requirement_count=manual_requirement_count,
        calculated_requirement_count=calculated_requirement_count,
        requirement_count=requirement_count,
        overall_satisfaction_rate=overall_satisfaction_rate,
        total_supply_quantity=total_supply_quantity, supply_by_type=supply_by_type,
        total_cpu_demand=total_cpu_demand, total_cpu_allocated=total_cpu_allocated,
        total_memory_demand=total_memory_demand, total_memory_allocated=total_memory_allocated,
        total_gap_count=total_gap_count,
        max_gap_spec=max_gap_spec, max_gap_count=max_gap_count,
    )


def _calculate_business_satisfaction(db, businesses, all_reqs, gaps, supply_by_spec, source, include_supply, spec_map):
    result = []
    for b in businesses:
        b_reqs = [r for r in all_reqs if r.business_id == b.id]
        if source in ("manual", "calculated"):
            b_reqs = [r for r in b_reqs if r.source == source]
        demands: dict[str, int] = {}
        for r in b_reqs:
            demands[r.spec] = demands.get(r.spec, 0) + r.quantity
        b_gap = next((g for g in gaps if g.business_id == b.id), None)
        b_allocated: dict[str, int] = {}
        if b_gap:
            for sg in b_gap.spec_gaps:
                b_allocated[sg.spec] = sg.allocated
        b_supply: dict[str, int] = {}
        if include_supply:
            for spec_name in demands:
                b_supply[spec_name] = supply_by_spec.get(spec_name, 0)
        total_demand = sum(demands.values())
        total_allocated_for_rate = sum(b_allocated.get(s, 0) for s in demands)
        satisfaction_rate = total_allocated_for_rate / total_demand if total_demand > 0 else 1.0
        result.append(BusinessResourceSatisfactionItem(
            business_id=b.id, business_name=b.name,
            demands=demands, allocated=b_allocated, supply=b_supply,
            satisfaction_rate=round(satisfaction_rate, 4),
        ))
    return result


def _calculate_gap_trend(db, effective_allocation_by_spec, supply_by_spec, source, include_supply, target_date):
    trend = []
    req_query = db.query(BusinessRequirement.target_date).filter(BusinessRequirement.is_deleted == False)
    if source in ("manual", "calculated"):
        req_query = req_query.filter(BusinessRequirement.source == source)
    all_dates_rows = req_query.distinct().order_by(BusinessRequirement.target_date).all()
    dates = [d_row[0] for d_row in all_dates_rows if d_row[0] is not None]
    if not dates:
        return []
    for d in dates:
        reqs_q = db.query(BusinessRequirement).filter(
            BusinessRequirement.target_date <= d,
            BusinessRequirement.is_deleted == False,
        )
        if source in ("manual", "calculated"):
            reqs_q = reqs_q.filter(BusinessRequirement.source == source)
        reqs = reqs_q.all()
        demand_by_spec: dict[str, int] = {}
        for r in reqs:
            demand_by_spec[r.spec] = demand_by_spec.get(r.spec, 0) + r.quantity
        total_demand = sum(demand_by_spec.values())
        total_allocated = sum(effective_allocation_by_spec.get(s, 0) for s in demand_by_spec)
        gap = max(0, total_demand - total_allocated)
        total_supply = 0
        if include_supply:
            total_supply = sum(supply_by_spec.get(s, 0) for s in demand_by_spec)
            gap = max(0, total_demand - total_allocated - total_supply)
        trend.append(GapTrendPoint(
            date=d.isoformat(),
            demand=total_demand,
            allocated=total_allocated,
            gap=gap,
            supply=total_supply,
        ))
    return trend


def _calculate_satisfaction_ranking(gaps, include_supply, supply_by_spec, demand_by_spec):
    ranking = []
    for g in gaps:
        total_gap = sum(sg.gap for sg in g.spec_gaps if sg.gap > 0)
        gap_specs = [sg.spec for sg in g.spec_gaps if sg.gap > 0]
        item = SatisfactionItem(
            business_id=g.business_id, business_name=g.business_name,
            satisfaction_rate=g.satisfaction_rate, total_gap=total_gap, gap_specs=gap_specs,
        )
        if include_supply:
            total_demand_biz = sum(sg.demand for sg in g.spec_gaps)
            total_alloc_biz = sum(sg.allocated for sg in g.spec_gaps)
            total_supply_biz = sum(supply_by_spec.get(sg.spec, 0) for sg in g.spec_gaps)
            supply_rate = (total_alloc_biz + total_supply_biz) / total_demand_biz if total_demand_biz > 0 else 1.0
            item.supply_satisfaction_rate = round(min(1.0, supply_rate), 4)
        ranking.append(item)
    ranking.sort(key=lambda x: x.satisfaction_rate)
    return ranking


def _calculate_gap_details(db, gaps, supply_by_spec, include_supply):
    details = []
    for g in gaps:
        for sg in g.spec_gaps:
            if sg.gap > 0:
                repl_parts = []
                for o in sg.replacement_available[:2]:
                    repl_parts.append(f"{o.replacement_spec}(x{o.equivalent_count:.0f})")
                repl_summary = ", ".join(repl_parts)
                if len(sg.replacement_available) > 2:
                    repl_summary += " 等"
                if not repl_summary:
                    repl_summary = "-"
                details.append(GapDetailRow(
                    business_id=g.business_id,
                    business_name=g.business_name,
                    spec=sg.spec,
                    demand=sg.demand,
                    allocated=sg.allocated,
                    gap=sg.gap,
                    replacement_summary=repl_summary,
                ))
    return details


def get_summary(db: Session, region_id: int | None = None, include_supply: bool = False, source: str = "manual", target_date: str | None = None) -> DashboardSummary:
    """获取仪表盘汇总数据"""
    logger.info("get_summary: region_id=%s, include_supply=%s, source=%s, target_date=%s", region_id, include_supply, source, target_date)
    # === 基础统计 ===
    cluster_query = db.query(Cluster).filter(Cluster.is_deleted == False)
    if region_id is not None:
        cluster_query = cluster_query.filter(Cluster.region_id == region_id)
    cluster_ids = [c.id for c in cluster_query.all()]

    # === 需求 ===
    all_reqs_query = db.query(BusinessRequirement).filter(BusinessRequirement.is_deleted == False)
    if source in ("manual", "calculated"):
        all_reqs_query = all_reqs_query.filter(BusinessRequirement.source == source)
    if target_date is not None:
        try:
            td = date_type.fromisoformat(target_date)
            all_reqs_query = all_reqs_query.filter(BusinessRequirement.target_date <= td)
        except ValueError:
            pass
    all_reqs = all_reqs_query.all()
    demand_by_spec: dict[str, int] = {}
    for req in all_reqs:
        demand_by_spec[req.spec] = demand_by_spec.get(req.spec, 0) + req.quantity

    # === 已分配 ===
    allocation_by_spec: dict[str, int] = {}
    pools_for_alloc = db.query(NodePool).filter(NodePool.cluster_id.in_(cluster_ids), NodePool.is_deleted == False).all() if cluster_ids else db.query(NodePool).filter(NodePool.is_deleted == False).all()
    for p in pools_for_alloc:
        pool_spec = _get_pool_default_spec(p)
        count = _get_pool_effective_count(p)
        if pool_spec and count > 0:
            allocation_by_spec[pool_spec] = allocation_by_spec.get(pool_spec, 0) + count

    # === 供应 ===
    supply_query = db.query(Supply)
    if region_id is not None:
        supply_query = supply_query.filter(Supply.region_id == region_id)
    if target_date is not None:
        try:
            td = date_type.fromisoformat(target_date)
            supply_query = supply_query.filter(Supply.supply_date <= td)
        except ValueError:
            pass
    all_supplies = supply_query.all()
    supply_by_spec: dict[str, int] = {}
    for s in all_supplies:
        supply_by_spec[s.spec] = supply_by_spec.get(s.spec, 0) + s.available_quantity

    specs = db.query(Spec).all()
    spec_map = {s.name: s for s in specs}

    # === Gap计算 ===
    from schemas.gap import GapAllBySourceResponse
    gap_result = calculate_all_gaps(db, region_id, mode="supply" if include_supply else "current", source=source, target_date=target_date)
    if isinstance(gap_result, GapAllBySourceResponse):
        if source == "manual":
            gaps = gap_result.manual_gaps
        elif source == "calculated":
            gaps = gap_result.calculated_gaps
        else:
            gaps = gap_result.manual_gaps + gap_result.calculated_gaps
    else:
        gaps = gap_result

    # === 从Gap结果构建有效分配（含替换规则折算） ===
    effective_allocation_by_spec: dict[str, int] = {}
    for g in gaps:
        for sg in g.spec_gaps:
            effective_allocation_by_spec[sg.spec] = effective_allocation_by_spec.get(sg.spec, 0) + sg.allocated

    overall_demand = sum(demand_by_spec.values())
    total_gap_all = sum(sum(sg.gap for sg in g.spec_gaps if sg.gap > 0) for g in gaps)
    overall_satisfaction_rate = 1.0 - (total_gap_all / overall_demand) if overall_demand > 0 else 1.0

    businesses = db.query(Business).all()

    # === 5个子函数计算 ===
    cards = _calculate_cards(db, region_id, source, target_date, demand_by_spec, allocation_by_spec, supply_by_spec, all_reqs, cluster_ids, gaps, spec_map, overall_satisfaction_rate)

    business_satisfaction = _calculate_business_satisfaction(db, businesses, all_reqs, gaps, supply_by_spec, source, include_supply, spec_map)

    gap_trend = _calculate_gap_trend(db, effective_allocation_by_spec, supply_by_spec, source, include_supply, target_date)

    satisfaction_ranking = _calculate_satisfaction_ranking(gaps, include_supply, supply_by_spec, demand_by_spec)

    gap_details = _calculate_gap_details(db, gaps, supply_by_spec, include_supply)

    # === 向后兼容字段 ===
    business_req_dist = []
    for b in businesses:
        b_reqs = [r for r in all_reqs if r.business_id == b.id]
        if b_reqs:
            b_specs: dict[str, int] = {}
            for r in b_reqs:
                b_specs[r.spec] = b_specs.get(r.spec, 0) + r.quantity
            business_req_dist.append(BusinessReqDistribution(
                business_id=b.id, business_name=b.name,
                specs=[SpecDemandItem(spec=s, quantity=q) for s, q in sorted(b_specs.items())],
            ))

    all_spec_names = set(demand_by_spec.keys()) | set(allocation_by_spec.keys()) | set(supply_by_spec.keys())
    spec_gap_comparison = []
    for spec_name in sorted(all_spec_names):
        d = demand_by_spec.get(spec_name, 0)
        a = allocation_by_spec.get(spec_name, 0)
        sv = supply_by_spec.get(spec_name, 0)
        spec_gap_comparison.append(SpecGapSummary(spec=spec_name, total_demand=d, total_allocated=a, total_supply=sv, gap=max(0, d - a)))

    all_regions = db.query(Region).all()
    region_node_dist = []
    for r in all_regions:
        r_cluster_ids = [c.id for c in db.query(Cluster).filter(Cluster.region_id == r.id, Cluster.is_deleted == False).all()]
        if r_cluster_ids:
            r_pools = db.query(NodePool).filter(NodePool.cluster_id.in_(r_cluster_ids), NodePool.is_deleted == False).all()
            r_node_count = sum(p.current_count or p.desired_count for p in r_pools)
        else:
            r_node_count = 0
        region_node_dist.append(RegionNodeDistribution(region_id=r.id, region_name=r.name, node_count=r_node_count))

    all_supplies_all = db.query(Supply).all()
    region_supply_dist = []
    for r in all_regions:
        r_supplies = [s for s in all_supplies_all if s.region_id == r.id]
        cpu_s = sum(s.available_quantity for s in r_supplies if (spec_map.get(s.spec) and spec_map[s.spec].type == "CPU") or not spec_map.get(s.spec))
        gpu_s = sum(s.available_quantity for s in r_supplies if spec_map.get(s.spec) and spec_map[s.spec].type == "GPU")
        npu_s = sum(s.available_quantity for s in r_supplies if spec_map.get(s.spec) and spec_map[s.spec].type == "NPU")
        region_supply_dist.append(RegionSupplyDistribution(region_id=r.id, region_name=r.name, cpu_supply=cpu_s, gpu_supply=gpu_s, npu_supply=npu_s))

    type_stats: dict[str, dict] = {}
    for spec_name, qty in demand_by_spec.items():
        s = spec_map.get(spec_name)
        t = s.type if s else "CPU"
        if t not in type_stats:
            type_stats[t] = {"demand_count": 0, "allocated_count": 0, "demand_cpu": 0.0, "demand_memory": 0.0}
        type_stats[t]["demand_count"] += qty
        if s:
            type_stats[t]["demand_cpu"] += s.cpu_cores * qty
            type_stats[t]["demand_memory"] += s.memory_gb * qty
    for spec_name, qty in allocation_by_spec.items():
        s = spec_map.get(spec_name)
        t = s.type if s else "CPU"
        if t not in type_stats:
            type_stats[t] = {"demand_count": 0, "allocated_count": 0, "demand_cpu": 0.0, "demand_memory": 0.0}
        type_stats[t]["allocated_count"] += qty
    spec_type_summary = [SpecTypeSummary(type=t, **v) for t, v in sorted(type_stats.items())]

    urgent_gaps = []
    for g in gaps:
        for sg in g.spec_gaps:
            if sg.gap > 0:
                repl = ", ".join(f"{o.replacement_spec}(x{o.equivalent_count:.0f})" for o in sg.replacement_available[:2])
                urgent_gaps.append(UrgentGapItem(
                    business_id=g.business_id, business_name=g.business_name,
                    spec=sg.spec, gap=sg.gap, replacement_options=repl or "无",
                ))
    urgent_gaps.sort(key=lambda x: -x.gap)
    urgent_gap_list = urgent_gaps[:5]

    return DashboardSummary(
        cards=cards,
        business_satisfaction=business_satisfaction,
        gap_trend=gap_trend,
        satisfaction_ranking=satisfaction_ranking,
        gap_details=gap_details,
        business_requirement_distribution=business_req_dist,
        spec_gap_comparison=spec_gap_comparison,
        region_node_distribution=region_node_dist,
        region_supply_distribution=region_supply_dist,
        spec_type_summary=spec_type_summary,
        urgent_gap_list=urgent_gap_list,
    )


def get_pending_tasks(db: Session, satisfaction_threshold: float = 0.6) -> PendingTasks:
    """获取待处理事项"""
    logger.info("get_pending_tasks: satisfaction_threshold=%s", satisfaction_threshold)
    from models.node_pool import NodePoolTag

    # 1. 低满足率业务
    gap_result = calculate_all_gaps(db, mode="current", source="all")
    from schemas.gap import GapAllBySourceResponse
    if isinstance(gap_result, GapAllBySourceResponse):
        all_gaps = gap_result.manual_gaps + gap_result.calculated_gaps
    else:
        all_gaps = gap_result

    # 按业务聚合满足率（取最低的）
    biz_rates: dict[int, tuple[str, float]] = {}
    for g in all_gaps:
        existing = biz_rates.get(g.business_id)
        rate = g.satisfaction_rate
        if existing is None or rate < existing[1]:
            biz_rates[g.business_id] = (g.business_name, rate)

    low_satisfaction = sorted(
        [LowSatisfactionBiz(business_id=bid, business_name=name, satisfaction_rate=round(rate, 4))
         for bid, (name, rate) in biz_rates.items() if rate < satisfaction_threshold],
        key=lambda x: x.satisfaction_rate
    )

    # 2. 未打标签的节点池
    tagged_pool_ids = {r.node_pool_id for r in db.query(NodePoolTag.node_pool_id).distinct().all()}
    total_pools = db.query(func.count(NodePool.id)).scalar() or 0
    untagged_count = total_pools - len(tagged_pool_ids)

    # 3. 未填写需求的子流程
    sp_with_req_ids = {
        r.sub_process_id for r in
        db.query(BusinessRequirement.sub_process_id).filter(
            BusinessRequirement.sub_process_id.isnot(None),
            BusinessRequirement.is_deleted == False,
        ).distinct().all()
    }
    all_sps = db.query(SubProcess).filter(SubProcess.is_deleted == False).all()
    sps_without = []
    for sp in all_sps:
        if sp.id not in sp_with_req_ids:
            biz = db.query(Business).filter(Business.id == sp.business_id).first()
            sps_without.append(SpWithoutReq(
                business_id=sp.business_id,
                business_name=biz.name if biz else f"Business-{sp.business_id}",
                sub_process_id=sp.id,
                sub_process_name=sp.name,
            ))

    total_warnings = len(low_satisfaction) + (1 if untagged_count > 0 else 0) + len(sps_without)

    return PendingTasks(
        low_satisfaction_businesses=low_satisfaction,
        untagged_node_pools_count=untagged_count,
        subprocesses_without_requirements=sps_without,
        total_warnings=total_warnings,
    )

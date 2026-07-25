"""Gap计算引擎"""

import logging
from datetime import date as date_type
from sqlalchemy.orm import Session
from sqlalchemy import func
from models.business import Business
from models.business_requirement import BusinessRequirement
from models.node_pool import NodePool, NodePoolTag
from models.node import Node
from models.spec_replace_rule import SpecReplaceRule
from models.region import Region
from models.cluster import Cluster
from models.supply_allocation import SupplyAllocation
from models.supply import Supply
from models.sub_process import SubProcess
from schemas.gap import (
    BusinessGapResult, SpecGap, ReplacementOption, RegionAllocationDetail, SupplyAllocationDetail,
    SubProcessGapResult, BusinessSubProcessGapResult, GapAllBySourceResponse,
)

logger = logging.getLogger(__name__)


def _get_pool_sharing_counts(db: Session, pool_ids: list[int], sub_process_id: int | None = None) -> dict[int, int]:
    if not pool_ids:
        return {}
    query = (
        db.query(NodePoolTag.node_pool_id, func.count(NodePoolTag.id).label("cnt"))
        .filter(NodePoolTag.node_pool_id.in_(pool_ids))
    )
    if sub_process_id is not None:
        query = query.filter(NodePoolTag.sub_process_id == sub_process_id)
    else:
        query = query.filter(NodePoolTag.sub_process_id.is_(None))
    rows = query.group_by(NodePoolTag.node_pool_id).all()
    return {row.node_pool_id: row.cnt for row in rows}


def _get_pool_default_spec(pool: NodePool) -> str:
    return pool.custom_default_spec or pool.default_spec or pool.spec


def _get_pool_effective_count(pool: NodePool) -> int:
    return pool.current_count if pool.current_count > 0 else pool.desired_count


def _build_allocated_map(db: Session, business_id: int, region_id: int | None = None, sub_process_id: int | None = None) -> tuple[dict[str, float], dict[int, dict[str, float]]]:
    pool_query = (
        db.query(NodePool)
        .join(NodePoolTag, NodePool.id == NodePoolTag.node_pool_id)
        .filter(NodePoolTag.business_id == business_id, NodePool.is_deleted == False)
    )
    if sub_process_id is not None:
        pool_query = pool_query.filter(NodePoolTag.sub_process_id == sub_process_id)
    else:
        pool_query = pool_query.filter(NodePoolTag.sub_process_id.is_(None))

    if region_id is not None:
        pool_query = pool_query.join(Cluster, NodePool.cluster_id == Cluster.id).filter(Cluster.region_id == region_id)
    tagged_pools = pool_query.all()

    pool_ids = [p.id for p in tagged_pools]
    sharing_counts = _get_pool_sharing_counts(db, pool_ids, sub_process_id)

    cluster_map: dict[int, Cluster] = {}
    allocated_map: dict[str, float] = {}
    region_allocations: dict[int, dict[str, float]] = {}

    for pool in tagged_pools:
        if pool.cluster_id not in cluster_map:
            cluster_map[pool.cluster_id] = db.query(Cluster).filter(Cluster.id == pool.cluster_id).first()
        cluster = cluster_map[pool.cluster_id]
        if not cluster:
            continue

        rid = cluster.region_id
        if rid not in region_allocations:
            region_allocations[rid] = {}

        pool_spec = _get_pool_default_spec(pool)
        count = _get_pool_effective_count(pool)
        if not pool_spec or count <= 0:
            continue

        share_count = sharing_counts.get(pool.id, 1)
        weight = 1.0 / share_count

        allocated_map[pool_spec] = allocated_map.get(pool_spec, 0.0) + count * weight
        region_allocations[rid][pool_spec] = region_allocations[rid].get(pool_spec, 0.0) + count * weight

    return allocated_map, region_allocations


def _build_allocated_map_business_level(db: Session, business_id: int, region_id: int | None = None) -> tuple[dict[str, float], dict[int, dict[str, float]]]:
    pool_query = (
        db.query(NodePool)
        .join(NodePoolTag, NodePool.id == NodePoolTag.node_pool_id)
        .filter(NodePoolTag.business_id == business_id, NodePool.is_deleted == False)
    )
    if region_id is not None:
        pool_query = pool_query.join(Cluster, NodePool.cluster_id == Cluster.id).filter(Cluster.region_id == region_id)
    tagged_pools = pool_query.distinct().all()

    pool_ids = [p.id for p in tagged_pools]

    total_sharing_counts = (
        db.query(NodePoolTag.node_pool_id, func.count(NodePoolTag.id).label("cnt"))
        .filter(NodePoolTag.node_pool_id.in_(pool_ids))
        .group_by(NodePoolTag.node_pool_id)
        .all()
    )
    total_sharing = {row.node_pool_id: row.cnt for row in total_sharing_counts}

    biz_tag_counts = (
        db.query(NodePoolTag.node_pool_id, func.count(NodePoolTag.id).label("cnt"))
        .filter(NodePoolTag.node_pool_id.in_(pool_ids), NodePoolTag.business_id == business_id)
        .group_by(NodePoolTag.node_pool_id)
        .all()
    )
    biz_tag_map = {row.node_pool_id: row.cnt for row in biz_tag_counts}

    cluster_map: dict[int, Cluster] = {}
    allocated_map: dict[str, float] = {}
    region_allocations: dict[int, dict[str, float]] = {}

    for pool in tagged_pools:
        if pool.cluster_id not in cluster_map:
            cluster_map[pool.cluster_id] = db.query(Cluster).filter(Cluster.id == pool.cluster_id).first()
        cluster = cluster_map[pool.cluster_id]
        if not cluster:
            continue
        rid = cluster.region_id
        if rid not in region_allocations:
            region_allocations[rid] = {}

        pool_spec = _get_pool_default_spec(pool)
        count = _get_pool_effective_count(pool)
        if not pool_spec or count <= 0:
            continue

        total_share = total_sharing.get(pool.id, 1)
        biz_tags = biz_tag_map.get(pool.id, 1)
        weight = biz_tags / total_share

        allocated_map[pool_spec] = allocated_map.get(pool_spec, 0.0) + count * weight
        region_allocations[rid][pool_spec] = region_allocations[rid].get(pool_spec, 0.0) + count * weight

    return allocated_map, region_allocations


def _get_global_spec_counts(db: Session) -> dict[str, int]:
    global_spec_counts: dict[str, int] = {}
    all_pools = db.query(NodePool).filter(NodePool.is_deleted == False).all()
    for p in all_pools:
        pool_spec = _get_pool_default_spec(p)
        count = _get_pool_effective_count(p)
        if pool_spec and count > 0:
            global_spec_counts[pool_spec] = global_spec_counts.get(pool_spec, 0) + count
    return global_spec_counts


def _calculate_spec_gaps(
    db: Session,
    business_id: int,
    demand_map: dict[str, int],
    allocated_int: dict[str, int],
    global_spec_counts: dict[str, int],
) -> list[SpecGap]:
    spec_gaps: list[SpecGap] = []
    for spec, demand_qty in demand_map.items():
        direct_allocated = allocated_int.get(spec, 0)

        replacement_allocated = 0
        replacement_rules = db.query(SpecReplaceRule).filter(
            SpecReplaceRule.original_spec == spec,
            (SpecReplaceRule.business_id == business_id) | (SpecReplaceRule.business_id.is_(None)),
        ).all()
        for rule in replacement_rules:
            repl_count = allocated_int.get(rule.replacement_spec, 0)
            if repl_count > 0:
                replacement_allocated += int(repl_count * rule.ratio)

        reverse_rules = db.query(SpecReplaceRule).filter(
            SpecReplaceRule.replacement_spec == spec,
            (SpecReplaceRule.business_id == business_id) | (SpecReplaceRule.business_id.is_(None)),
        ).all()
        for rule in reverse_rules:
            orig_count = allocated_int.get(rule.original_spec, 0)
            if orig_count > 0 and rule.ratio > 0:
                replacement_allocated += int(orig_count * rule.ratio)

        effective_allocated = direct_allocated + replacement_allocated
        direct_gap = max(0, demand_qty - effective_allocated)
        spec_gaps.append(SpecGap(
            spec=spec, demand=demand_qty, allocated=effective_allocated,
            gap=direct_gap, replacement_available=[],
        ))

    for spec in allocated_int:
        if spec not in demand_map and allocated_int[spec] > 0:
            spec_gaps.append(SpecGap(
                spec=spec, demand=0, allocated=allocated_int[spec],
                gap=0, replacement_available=[],
            ))

    for gap_item in spec_gaps:
        direct = allocated_int.get(gap_item.spec, 0)
        if gap_item.gap > 0 or gap_item.allocated > direct:
            _, options = _apply_replacement_rules(
                db, gap_item.spec, gap_item.gap, allocated_int, business_id
            )
            gap_item.replacement_available = options

    return spec_gaps


def _compute_gap_from_maps(
    db: Session,
    business_id: int,
    requirements: list,
    allocated_map: dict[str, float],
    region_allocations: dict[int, dict[str, float]],
    mode: str,
    supply_alloc_details: list[SupplyAllocationDetail],
    business_name: str,
    business_id_out: int | None = None,
) -> BusinessGapResult:
    bid = business_id_out or business_id
    demand_map: dict[str, int] = {}
    for req in requirements:
        demand_map[req.spec] = demand_map.get(req.spec, 0) + req.quantity

    allocated_int: dict[str, int] = {k: int(v) for k, v in allocated_map.items()}
    region_alloc_int: dict[int, dict[str, int]] = {
        rid: {k: int(v) for k, v in alloc.items()}
        for rid, alloc in region_allocations.items()
    }

    global_spec_counts = _get_global_spec_counts(db) if demand_map else {}

    if mode == "supply":
        for alloc in db.query(SupplyAllocation).filter(SupplyAllocation.business_id == business_id).all():
            supply = db.query(Supply).filter(Supply.id == alloc.supply_id).first()
            if supply:
                global_spec_counts[supply.spec] = global_spec_counts.get(supply.spec, 0) + alloc.allocated_quantity

    spec_gaps = _calculate_spec_gaps(db, business_id, demand_map, allocated_int, global_spec_counts) if (demand_map or allocated_int) else []

    total_demand = sum(req.quantity for req in requirements)
    total_gap = sum(g.gap for g in spec_gaps)
    total_allocated = sum(min(g.allocated, g.demand) for g in spec_gaps if g.demand > 0)
    satisfaction_rate = 1.0 - (total_gap / total_demand) if total_demand > 0 else (1.0 if total_allocated > 0 else 1.0)

    region_details: list[RegionAllocationDetail] = []
    for rid, alloc in region_alloc_int.items():
        region = db.query(Region).filter(Region.id == rid).first()
        region_details.append(RegionAllocationDetail(
            region_id=rid,
            region_name=region.name if region else f"Region-{rid}",
            allocations=alloc,
        ))

    return BusinessGapResult(
        business_id=bid,
        business_name=business_name,
        total_demand=total_demand,
        total_allocated=max(0, total_allocated),
        satisfaction_rate=round(satisfaction_rate, 4),
        spec_gaps=spec_gaps,
        region_details=region_details,
        mode=mode,
        supply_allocations=supply_alloc_details,
    )


def calculate_business_gap(db: Session, business_id: int, region_id: int | None = None, mode: str = "current", granularity: str = "business", source: str = "all", target_date: str | None = None) -> BusinessGapResult | BusinessSubProcessGapResult | None:
    logger.info("calculate_business_gap: business_id=%s, region_id=%s, mode=%s, granularity=%s, source=%s, target_date=%s", business_id, region_id, mode, granularity, source, target_date)
    business = db.query(Business).filter(Business.id == business_id, Business.is_deleted == False).first()
    if not business:
        return None

    if granularity == "sub_process":
        return _calculate_sub_process_granularity(db, business, region_id, mode, source, target_date)

    req_query = db.query(BusinessRequirement).filter(BusinessRequirement.business_id == business_id, BusinessRequirement.is_deleted == False)
    if source in ("manual", "calculated"):
        req_query = req_query.filter(BusinessRequirement.source == source)
    if target_date is not None:
        try:
            td = date_type.fromisoformat(target_date)
            req_query = req_query.filter(BusinessRequirement.target_date <= td)
        except ValueError:
            pass
    requirements = req_query.all()
    allocated_map, region_allocations = _build_allocated_map_business_level(db, business_id, region_id)

    supply_alloc_details: list[SupplyAllocationDetail] = []
    if mode == "supply":
        allocs = db.query(SupplyAllocation).filter(SupplyAllocation.business_id == business_id).all()
        for alloc in allocs:
            supply = db.query(Supply).filter(Supply.id == alloc.supply_id).first()
            if supply:
                if target_date is not None:
                    try:
                        td = date_type.fromisoformat(target_date)
                        if supply.supply_date > td:
                            continue
                    except ValueError:
                        pass
                region = db.query(Region).filter(Region.id == supply.region_id).first()
                supply_alloc_details.append(SupplyAllocationDetail(
                    supply_id=supply.id, spec=supply.spec,
                    region_name=region.name if region else f"Region-{supply.region_id}",
                    allocated_quantity=alloc.allocated_quantity,
                    sub_process_id=alloc.sub_process_id,
                ))
                allocated_map[supply.spec] = allocated_map.get(supply.spec, 0.0) + alloc.allocated_quantity

    result = _compute_gap_from_maps(db, business_id, requirements, allocated_map, region_allocations, mode, supply_alloc_details, business.name)
    result.source = source
    return result


def _calculate_sub_process_granularity(db: Session, business: Business, region_id: int | None, mode: str, source: str = "all", target_date: str | None = None) -> BusinessSubProcessGapResult:
    sub_processes = db.query(SubProcess).filter(SubProcess.business_id == business.id, SubProcess.is_deleted == False).all()

    biz_req_query = db.query(BusinessRequirement).filter(
        BusinessRequirement.business_id == business.id,
        BusinessRequirement.sub_process_id.is_(None),
        BusinessRequirement.is_deleted == False,
    )
    if source in ("manual", "calculated"):
        biz_req_query = biz_req_query.filter(BusinessRequirement.source == source)
    if target_date is not None:
        try:
            td = date_type.fromisoformat(target_date)
            biz_req_query = biz_req_query.filter(BusinessRequirement.target_date <= td)
        except ValueError:
            pass
    biz_reqs = biz_req_query.all()
    biz_allocated, biz_region_alloc = _build_allocated_map(db, business.id, region_id, sub_process_id=None)

    biz_supply_details: list[SupplyAllocationDetail] = []
    if mode == "supply":
        allocs = db.query(SupplyAllocation).filter(
            SupplyAllocation.business_id == business.id,
            SupplyAllocation.sub_process_id.is_(None),
        ).all()
        for alloc in allocs:
            supply = db.query(Supply).filter(Supply.id == alloc.supply_id).first()
            if supply:
                if target_date is not None:
                    try:
                        td = date_type.fromisoformat(target_date)
                        if supply.supply_date > td:
                            continue
                    except ValueError:
                        pass
                region = db.query(Region).filter(Region.id == supply.region_id).first()
                biz_supply_details.append(SupplyAllocationDetail(
                    supply_id=supply.id, spec=supply.spec,
                    region_name=region.name if region else f"Region-{supply.region_id}",
                    allocated_quantity=alloc.allocated_quantity,
                ))
                biz_allocated[supply.spec] = biz_allocated.get(supply.spec, 0.0) + alloc.allocated_quantity

    business_level_gap = _compute_gap_from_maps(
        db, business.id, biz_reqs, biz_allocated, biz_region_alloc, mode, biz_supply_details, business.name
    )
    business_level_gap.source = source

    sp_gaps: list[SubProcessGapResult] = []
    for sp in sub_processes:
        sp_req_query = db.query(BusinessRequirement).filter(BusinessRequirement.sub_process_id == sp.id, BusinessRequirement.is_deleted == False)
        if source in ("manual", "calculated"):
            sp_req_query = sp_req_query.filter(BusinessRequirement.source == source)
        if target_date is not None:
            try:
                td = date_type.fromisoformat(target_date)
                sp_req_query = sp_req_query.filter(BusinessRequirement.target_date <= td)
            except ValueError:
                pass
        sp_reqs = sp_req_query.all()
        sp_allocated, sp_region_alloc = _build_allocated_map(db, business.id, region_id, sub_process_id=sp.id)

        sp_supply_details: list[SupplyAllocationDetail] = []
        if mode == "supply":
            sp_allocs = db.query(SupplyAllocation).filter(SupplyAllocation.sub_process_id == sp.id).all()
            for alloc in sp_allocs:
                supply = db.query(Supply).filter(Supply.id == alloc.supply_id).first()
                if supply:
                    if target_date is not None:
                        try:
                            td = date_type.fromisoformat(target_date)
                            if supply.supply_date > td:
                                continue
                        except ValueError:
                            pass
                    region = db.query(Region).filter(Region.id == supply.region_id).first()
                    sp_supply_details.append(SupplyAllocationDetail(
                        supply_id=supply.id, spec=supply.spec,
                        region_name=region.name if region else f"Region-{supply.region_id}",
                        allocated_quantity=alloc.allocated_quantity,
                        sub_process_id=sp.id,
                    ))
                    sp_allocated[supply.spec] = sp_allocated.get(supply.spec, 0.0) + alloc.allocated_quantity

        sp_result = _compute_gap_from_maps(
            db, business.id, sp_reqs, sp_allocated, sp_region_alloc, mode, sp_supply_details, sp.name
        )
        sp_gaps.append(SubProcessGapResult(
            sub_process_id=sp.id,
            sub_process_name=sp.name,
            total_demand=sp_result.total_demand,
            total_allocated=sp_result.total_allocated,
            satisfaction_rate=sp_result.satisfaction_rate,
            spec_gaps=sp_result.spec_gaps,
            region_details=sp_result.region_details,
            supply_allocations=sp_result.supply_allocations,
        ))

    return BusinessSubProcessGapResult(
        business_id=business.id,
        business_name=business.name,
        mode=mode,
        granularity="sub_process",
        business_level_gap=business_level_gap,
        sub_process_gaps=sp_gaps,
    )


def calculate_all_gaps(db: Session, region_id: int | None = None, mode: str = "current", granularity: str = "business", source: str = "all", target_date: str | None = None) -> list[BusinessGapResult] | list[BusinessSubProcessGapResult] | GapAllBySourceResponse:
    logger.info("calculate_all_gaps: region_id=%s, mode=%s, granularity=%s, source=%s, target_date=%s", region_id, mode, granularity, source, target_date)
    if source == "all":
        manual_results = []
        calculated_results = []
        businesses = db.query(Business).filter(Business.is_deleted == False).all()
        for b in businesses:
            manual_gap = calculate_business_gap(db, b.id, region_id, mode, granularity, source="manual", target_date=target_date)
            if manual_gap:
                manual_results.append(major_result_for_all(major=manual_gap))
            calc_gap = calculate_business_gap(db, b.id, region_id, mode, granularity, source="calculated", target_date=target_date)
            if calc_gap:
                calculated_results.append(major_result_for_all(major=calc_gap))
        if granularity == "sub_process":
            return GapAllBySourceResponse(manual_gaps=manual_results, calculated_gaps=calculated_results)
        return GapAllBySourceResponse(manual_gaps=manual_results, calculated_gaps=calculated_results)
    businesses = db.query(Business).filter(Business.is_deleted == False).all()
    results = []
    for b in businesses:
        gap = calculate_business_gap(db, b.id, region_id, mode, granularity, source=source, target_date=target_date)
        if gap:
            results.append(gap)
    return results


def major_result_for_all(major):
    return major


def _apply_replacement_rules(
    db: Session,
    spec: str,
    gap: int,
    allocated_map: dict[str, int],
    business_id: int,
) -> tuple[int, list[ReplacementOption]]:
    forward_rules = db.query(SpecReplaceRule).filter(
        SpecReplaceRule.original_spec == spec,
        (SpecReplaceRule.business_id == business_id) | (SpecReplaceRule.business_id.is_(None)),
    ).all()

    reverse_rules = db.query(SpecReplaceRule).filter(
        SpecReplaceRule.replacement_spec == spec,
        (SpecReplaceRule.business_id == business_id) | (SpecReplaceRule.business_id.is_(None)),
    ).all()

    all_options: list[ReplacementOption] = []

    for rule in forward_rules:
        available = allocated_map.get(rule.replacement_spec, 0)
        equivalent = available * rule.ratio if available > 0 else 0
        all_options.append(ReplacementOption(
            replacement_spec=rule.replacement_spec,
            available_count=available,
            ratio=rule.ratio,
            equivalent_count=round(equivalent, 2),
        ))

    for rule in reverse_rules:
        available = allocated_map.get(rule.original_spec, 0)
        equivalent = available * rule.ratio if available > 0 else 0
        all_options.append(ReplacementOption(
            replacement_spec=rule.original_spec,
            available_count=available,
            ratio=rule.ratio,
            equivalent_count=round(equivalent, 2),
        ))

    all_options.sort(key=lambda o: o.equivalent_count, reverse=True)

    remaining_gap = gap
    for opt in all_options:
        if remaining_gap <= 0:
            break
        if opt.equivalent_count > 0:
            remaining_gap -= min(remaining_gap, opt.equivalent_count)

    return int(remaining_gap), all_options

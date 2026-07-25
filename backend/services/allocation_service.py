"""自动分配算法引擎"""

import logging
from datetime import date as date_type
from copy import deepcopy
from sqlalchemy.orm import Session
from sqlalchemy import func
from models.business import Business
from models.business_requirement import BusinessRequirement
from models.supply import Supply
from models.supply_allocation import SupplyAllocation
from models.spec_replace_rule import SpecReplaceRule
from models.region import Region
from models.node_pool import NodePool, NodePoolTag
from models.cluster import Cluster
from models.sub_process import SubProcess
from services.gap_service import calculate_business_gap
from services.audit_service import log_operation

logger = logging.getLogger(__name__)


def auto_allocate(db: Session, dry_run: bool = False, target_date: str | None = None) -> dict:
    """全局自动分配：贪心算法，生成默认分配方案

    dry_run=True时不写入DB，仅返回拟分配方案。
    target_date 不为空时仅考虑该日期及之前的需求和供应。
    """
    logger.info("auto_allocate: dry_run=%s, target_date=%s", dry_run, target_date)
    if not dry_run:
        db.query(SupplyAllocation).delete()
        db.flush()

    td: date_type | None = None
    if target_date:
        try:
            td = date_type.fromisoformat(target_date)
        except ValueError:
            pass

    businesses = db.query(Business).filter(Business.is_deleted == False).all()
    supply_query = db.query(Supply).filter(Supply.available_quantity > 0)
    if td is not None:
        supply_query = supply_query.filter(Supply.supply_date <= td)
    all_supplies = supply_query.all()
    supply_usage: dict[int, int] = {s.id: 0 for s in all_supplies}

    allocations_made: list[dict] = []

    for business in businesses:
        gap_result = calculate_business_gap(db, business.id, mode="current", granularity="business", target_date=target_date)
        if not gap_result:
            continue

        tagged_pool_region_ids = _get_business_region_ids(db, business.id)

        for spec_gap in gap_result.spec_gaps:
            gap = spec_gap.gap
            if gap <= 0:
                continue

            spec = spec_gap.spec
            rules = _get_replacement_rules(db, business.id, spec)

            req = db.query(BusinessRequirement).filter(
                BusinessRequirement.business_id == business.id,
                BusinessRequirement.spec == spec,
                BusinessRequirement.is_deleted == False,
            ).first()
            sp_id = req.sub_process_id if req else None

            remaining = _allocate_direct_same_region(
                db, business.id, spec, gap, tagged_pool_region_ids,
                all_supplies, supply_usage, allocations_made, sp_id, dry_run,
            )
            if remaining <= 0:
                continue

            remaining = _allocate_replace_same_region(
                db, business.id, spec, remaining, tagged_pool_region_ids,
                all_supplies, supply_usage, allocations_made, rules, sp_id, dry_run,
            )
            if remaining <= 0:
                continue

            remaining = _allocate_direct_cross_region(
                db, business.id, spec, remaining, tagged_pool_region_ids,
                all_supplies, supply_usage, allocations_made, sp_id, dry_run,
            )
            if remaining <= 0:
                continue

            _allocate_replace_cross_region(
                db, business.id, spec, remaining, tagged_pool_region_ids,
                all_supplies, supply_usage, allocations_made, rules, sp_id, dry_run,
            )

    if not dry_run:
        db.commit()
        log_operation(db, "auto_allocate", "allocation", None, f"生成{len(allocations_made)}条分配记录")

    return {"dry_run": dry_run, "allocations": allocations_made}


def _get_business_region_ids(db: Session, business_id: int) -> set[int]:
    pool_ids = (
        db.query(NodePoolTag.node_pool_id)
        .filter(NodePoolTag.business_id == business_id)
        .all()
    )
    pool_id_list = [p[0] for p in pool_ids]
    if not pool_id_list:
        return set()
    clusters = db.query(Cluster).join(NodePool, NodePool.cluster_id == Cluster.id).filter(NodePool.id.in_(pool_id_list), NodePool.is_deleted == False).all()
    return {c.region_id for c in clusters}


def _get_replacement_rules(db: Session, business_id: int, original_spec: str) -> list:
    return db.query(SpecReplaceRule).filter(
        SpecReplaceRule.original_spec == original_spec,
        (SpecReplaceRule.business_id == business_id) | (SpecReplaceRule.business_id.is_(None)),
    ).order_by(SpecReplaceRule.ratio.desc()).all()


def _get_available_supply(supply: Supply, supply_usage: dict[int, int]) -> int:
    return max(0, supply.available_quantity - supply_usage.get(supply.id, 0))


def _create_allocation(db: Session, business_id: int, supply_id: int, quantity: int,
                       supply_usage: dict[int, int], allocations_made: list[dict],
                       sub_process_id: int | None = None, dry_run: bool = False,
                       all_supplies: list[Supply] = None) -> None:
    if not dry_run:
        alloc = SupplyAllocation(business_id=business_id, supply_id=supply_id, allocated_quantity=quantity, sub_process_id=sub_process_id, requirement_source="manual")
        db.add(alloc)
    supply_usage[supply_id] = supply_usage.get(supply_id, 0) + quantity
    spec = ""
    region_name = ""
    if all_supplies:
        supply = next((s for s in all_supplies if s.id == supply_id), None)
        if supply:
            spec = supply.spec
            region = db.query(Region).filter(Region.id == supply.region_id).first()
            region_name = region.name if region else f"Region-{supply.region_id}"
    allocations_made.append({"business_id": business_id, "supply_id": supply_id, "quantity": quantity, "sub_process_id": sub_process_id, "spec": spec, "region_name": region_name, "allocated_quantity": quantity})


def _allocate_direct_same_region(
    db, business_id, spec, remaining, region_ids,
    all_supplies, supply_usage, allocations_made, sub_process_id=None, dry_run=False,
) -> int:
    for supply in all_supplies:
        if remaining <= 0:
            break
        if supply.spec != spec or supply.region_id not in region_ids:
            continue
        avail = _get_available_supply(supply, supply_usage)
        if avail <= 0:
            continue
        take = min(remaining, avail)
        _create_allocation(db, business_id, supply.id, take, supply_usage, allocations_made, sub_process_id, dry_run, all_supplies)
        remaining -= take
    return remaining


def _allocate_replace_same_region(
    db, business_id, spec, remaining, region_ids,
    all_supplies, supply_usage, allocations_made, rules, sub_process_id=None, dry_run=False,
) -> int:
    for rule in rules:
        if remaining <= 0:
            break
        for supply in all_supplies:
            if remaining <= 0:
                break
            if supply.spec != rule.replacement_spec or supply.region_id not in region_ids:
                continue
            avail = _get_available_supply(supply, supply_usage)
            if avail <= 0:
                continue
            equivalent = int(avail * rule.ratio)
            if equivalent <= 0:
                continue
            take_equiv = min(remaining, equivalent)
            actual_take = max(1, (take_equiv + int(rule.ratio) - 1) // max(1, int(rule.ratio)))
            actual_take = min(actual_take, avail)
            _create_allocation(db, business_id, supply.id, actual_take, supply_usage, allocations_made, sub_process_id, dry_run, all_supplies)
            remaining -= int(actual_take * rule.ratio)
    return max(0, remaining)


def _allocate_direct_cross_region(
    db, business_id, spec, remaining, region_ids,
    all_supplies, supply_usage, allocations_made, sub_process_id=None, dry_run=False,
) -> int:
    for supply in all_supplies:
        if remaining <= 0:
            break
        if supply.spec != spec or supply.region_id in region_ids:
            continue
        avail = _get_available_supply(supply, supply_usage)
        if avail <= 0:
            continue
        take = min(remaining, avail)
        _create_allocation(db, business_id, supply.id, take, supply_usage, allocations_made, sub_process_id, dry_run, all_supplies)
        remaining -= take
    return remaining


def _allocate_replace_cross_region(
    db, business_id, spec, remaining, region_ids,
    all_supplies, supply_usage, allocations_made, rules, sub_process_id=None, dry_run=False,
) -> int:
    for rule in rules:
        if remaining <= 0:
            break
        for supply in all_supplies:
            if remaining <= 0:
                break
            if supply.spec != rule.replacement_spec or supply.region_id in region_ids:
                continue
            avail = _get_available_supply(supply, supply_usage)
            if avail <= 0:
                continue
            equivalent = int(avail * rule.ratio)
            if equivalent <= 0:
                continue
            take_equiv = min(remaining, equivalent)
            actual_take = max(1, (take_equiv + int(rule.ratio) - 1) // max(1, int(rule.ratio)))
            actual_take = min(actual_take, avail)
            _create_allocation(db, business_id, supply.id, actual_take, supply_usage, allocations_made, sub_process_id, dry_run, all_supplies)
            remaining -= int(actual_take * rule.ratio)
    return max(0, remaining)

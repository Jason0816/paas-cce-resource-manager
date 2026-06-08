"""Gap分析API"""

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session
from database import get_db
from services.gap_service import calculate_business_gap, calculate_all_gaps
from services.allocation_service import auto_allocate
from services.audit_service import log_operation
from schemas.supply_allocation import AllocationCreate, AllocationResponse
from schemas.gap import AutoAllocateResponse
from models.supply_allocation import SupplyAllocation
from models.supply import Supply
from models.region import Region
from models.sub_process import SubProcess
from utils.response import success_response, error_response

router = APIRouter(prefix="/api", tags=["gap"])


@router.get("/businesses/{business_id}/gap")
def get_business_gap(
    business_id: int,
    region_id: int | None = Query(None),
    mode: str = Query("current"),
    granularity: str = Query("business"),
    source: str = Query("all"),
    target_date: str | None = Query(None),
    db: Session = Depends(get_db),
):
    if mode not in ("current", "supply"):
        return error_response(4001, "mode参数必须为current或supply")
    if granularity not in ("business", "sub_process"):
        return error_response(4001, "granularity参数必须为business或sub_process")
    result = calculate_business_gap(db, business_id, region_id, mode, granularity, source, target_date)
    if not result:
        return error_response(4001, "业务不存在")
    return success_response(result.model_dump())


@router.get("/gap/all")
def get_all_gaps(
    region_id: int | None = Query(None),
    mode: str = Query("current"),
    granularity: str = Query("business"),
    source: str = Query("all"),
    target_date: str | None = Query(None),
    db: Session = Depends(get_db),
):
    if mode not in ("current", "supply"):
        return error_response(4001, "mode参数必须为current或supply")
    if granularity not in ("business", "sub_process"):
        return error_response(4001, "granularity参数必须为business或sub_process")
    results = calculate_all_gaps(db, region_id, mode, granularity, source, target_date)
    if isinstance(results, list):
        return success_response([r.model_dump() for r in results])
    return success_response(results.model_dump())


@router.get("/gap/overview")
def gap_overview(
    region_id: int | None = Query(None),
    mode: str = Query("current"),
    granularity: str = Query("business"),
    source: str = Query("all"),
    target_date: str | None = Query(None),
    db: Session = Depends(get_db),
):
    if mode not in ("current", "supply"):
        return error_response(4001, "mode参数必须为current或supply")
    if granularity not in ("business", "sub_process"):
        return error_response(4001, "granularity参数必须为business或sub_process")
    results = calculate_all_gaps(db, region_id, mode, granularity, source, target_date)
    if isinstance(results, list):
        return success_response([r.model_dump() for r in results])
    return success_response(results.model_dump())


@router.get("/businesses/{business_id}/allocations")
def get_allocations(business_id: int, db: Session = Depends(get_db)):
    allocs = db.query(SupplyAllocation).filter(SupplyAllocation.business_id == business_id).all()
    result = []
    for alloc in allocs:
        supply = db.query(Supply).filter(Supply.id == alloc.supply_id).first()
        if not supply:
            continue
        region = db.query(Region).filter(Region.id == supply.region_id).first()
        result.append(AllocationResponse(
            id=alloc.id, supply_id=alloc.supply_id, spec=supply.spec,
            region_name=region.name if region else f"Region-{supply.region_id}",
            allocated_quantity=alloc.allocated_quantity,
            supply_available_quantity=supply.available_quantity,
        ).model_dump())
    return success_response(result)


@router.post("/businesses/{business_id}/allocations")
def save_allocations(business_id: int, data: AllocationCreate, db: Session = Depends(get_db)):
    for item in data.allocations:
        supply = db.query(Supply).filter(Supply.id == item.supply_id).first()
        if not supply:
            return error_response(4001, f"供应记录{item.supply_id}不存在")
        if item.sub_process_id is not None:
            sp = db.query(SubProcess).filter(SubProcess.id == item.sub_process_id, SubProcess.business_id == business_id).first()
            if not sp:
                return error_response(-1, f"子流程{item.sub_process_id}不存在或不属于该业务")
        other_alloc_total = db.query(SupplyAllocation).filter(
            SupplyAllocation.supply_id == item.supply_id,
            SupplyAllocation.business_id != business_id,
        ).all()
        other_total = sum(a.allocated_quantity for a in other_alloc_total)
        if other_total + item.quantity > supply.available_quantity:
            return error_response(4001, f"供应{item.supply_id}分配总量超过可用量")

    db.query(SupplyAllocation).filter(SupplyAllocation.business_id == business_id).delete()
    db.flush()

    for item in data.allocations:
        if item.quantity > 0:
            alloc = SupplyAllocation(
                business_id=business_id, supply_id=item.supply_id,
                allocated_quantity=item.quantity, sub_process_id=item.sub_process_id,
                requirement_source="manual",
            )
            db.add(alloc)

    db.commit()
    log_operation(db, "save_allocations", "allocation", business_id, f"保存{len(data.allocations)}条分配")

    return get_allocations(business_id, db)


@router.delete("/businesses/{business_id}/allocations/{allocation_id}")
def delete_allocation(business_id: int, allocation_id: int, db: Session = Depends(get_db)):
    alloc = db.query(SupplyAllocation).filter(
        SupplyAllocation.id == allocation_id,
        SupplyAllocation.business_id == business_id,
    ).first()
    if not alloc:
        return error_response(4001, "分配记录不存在")
    db.delete(alloc)
    db.commit()
    log_operation(db, "delete", "allocation", allocation_id, f"删除业务{business_id}的分配记录")
    return success_response(message="删除成功")


@router.post("/gap/auto-allocate")
def trigger_auto_allocate(
    dry_run: bool = Query(False),
    target_date: str | None = Query(None),
    db: Session = Depends(get_db),
):
    result = auto_allocate(db, dry_run=dry_run, target_date=target_date)
    return success_response(result)

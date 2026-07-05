"""供应管理服务"""

import logging
from datetime import date as date_type
from sqlalchemy.orm import Session
from models.supply import Supply
from models.region import Region
from models.spec import Spec
from schemas.supply import SupplyCreate, SupplyUpdate, SupplyResponse
from services.audit_service import log_operation

logger = logging.getLogger(__name__)


def get_supplies(db: Session, region_id: int | None = None, page: int = 1, page_size: int = 20) -> dict:
    query = db.query(Supply)
    if region_id is not None:
        query = query.filter(Supply.region_id == region_id)
    total = query.count()
    items = query.order_by(Supply.id.desc()).offset((page - 1) * page_size).limit(page_size).all()
    result_items = []
    for s in items:
        region = db.query(Region).filter(Region.id == s.region_id).first()
        result_items.append(SupplyResponse(
            id=s.id, region_id=s.region_id,
            region_name=region.name if region else f"Region-{s.region_id}",
            spec=s.spec, available_quantity=s.available_quantity,
            supply_date=s.supply_date,
            created_at=s.created_at, updated_at=s.updated_at,
        ))
    return {"items": [i.model_dump() for i in result_items], "total": total, "page": page, "page_size": page_size}


def create_supply(db: Session, data: SupplyCreate) -> SupplyResponse:
    logger.info("create_supply: region_id=%s, spec=%s, qty=%s", data.region_id, data.spec, data.available_quantity)
    region = db.query(Region).filter(Region.id == data.region_id).first()
    if not region:
        raise ValueError("Region不存在")
    if data.available_quantity < 0:
        raise ValueError("可供应数量不能为负数")

    supply_date_val = data.supply_date or date_type.today()

    existing = db.query(Supply).filter(
        Supply.region_id == data.region_id,
        Supply.spec == data.spec,
        Supply.supply_date == supply_date_val,
    ).first()
    if existing:
        raise ValueError(f"该Region下规格{data.spec}在{supply_date_val}的供应记录已存在")

    if data.sync_to_spec_library:
        existing_spec = db.query(Spec).filter(Spec.name == data.spec).first()
        if not existing_spec:
            new_spec = Spec(name=data.spec, cpu_cores=0, memory_gb=0, type="CPU")
            db.add(new_spec)
            db.flush()

    supply = Supply(region_id=data.region_id, spec=data.spec, available_quantity=data.available_quantity, supply_date=supply_date_val)
    db.add(supply)
    db.commit()
    db.refresh(supply)

    log_operation(db, "create_supply", "supply", supply.id, f"region_id={data.region_id}, spec={data.spec}, qty={data.available_quantity}, date={supply_date_val}")

    return SupplyResponse(
        id=supply.id, region_id=supply.region_id,
        region_name=region.name, spec=supply.spec,
        available_quantity=supply.available_quantity,
        supply_date=supply.supply_date,
        created_at=supply.created_at, updated_at=supply.updated_at,
    )


def update_supply(db: Session, supply_id: int, data: SupplyUpdate) -> SupplyResponse:
    logger.info("update_supply: supply_id=%s", supply_id)
    supply = db.query(Supply).filter(Supply.id == supply_id).first()
    if not supply:
        raise ValueError("供应记录不存在")

    if data.region_id is not None:
        region = db.query(Region).filter(Region.id == data.region_id).first()
        if not region:
            raise ValueError("Region不存在")
        supply.region_id = data.region_id
    if data.spec is not None:
        supply.spec = data.spec
    if data.available_quantity is not None:
        if data.available_quantity < 0:
            raise ValueError("可供应数量不能为负数")
        supply.available_quantity = data.available_quantity
    if data.supply_date is not None:
        supply.supply_date = data.supply_date

    db.commit()
    db.refresh(supply)

    log_operation(db, "update_supply", "supply", supply.id, f"spec={supply.spec}, qty={supply.available_quantity}, date={supply.supply_date}")

    region = db.query(Region).filter(Region.id == supply.region_id).first()
    return SupplyResponse(
        id=supply.id, region_id=supply.region_id,
        region_name=region.name if region else f"Region-{supply.region_id}",
        spec=supply.spec, available_quantity=supply.available_quantity,
        supply_date=supply.supply_date,
        created_at=supply.created_at, updated_at=supply.updated_at,
    )


def delete_supply(db: Session, supply_id: int) -> None:
    logger.info("delete_supply: supply_id=%s", supply_id)
    supply = db.query(Supply).filter(Supply.id == supply_id).first()
    if not supply:
        raise ValueError("供应记录不存在")
    log_operation(db, "delete_supply", "supply", supply_id, f"spec={supply.spec}")
    db.delete(supply)
    db.commit()


def get_spec_options(db: Session) -> list[str]:
    spec_names = {s.name for s in db.query(Spec).all()}
    supply_specs = {s.spec for s in db.query(Supply).all()}
    all_specs = spec_names | supply_specs
    return sorted(all_specs)


def preview_supply_impact(db: Session, data) -> list:
    """预览新增供应对各业务缺口的影响，按手动/计算需求拆分"""
    from models.business import Business
    from services.gap_service import calculate_business_gap

    businesses = db.query(Business).filter(Business.is_deleted == False).all()
    results = []

    for b in businesses:
        manual = _calc_impact_for_source(db, b.id, data, "manual")
        calculated = _calc_impact_for_source(db, b.id, data, "calculated")

        total_gap = manual["current_gap"] + calculated["current_gap"]
        total_after = manual["gap_after_supply"] + calculated["gap_after_supply"]
        total_imp = manual["improvement"] + calculated["improvement"]

        if total_gap > 0 or total_imp > 0:
            results.append({
                "business_id": b.id,
                "business_name": b.name,
                "manual": manual,
                "calculated": calculated,
                "current_gap": total_gap,
                "gap_after_supply": total_after,
                "improvement": total_imp,
            })

    results.sort(key=lambda x: -x["improvement"])
    return results


def _calc_impact_for_source(db: Session, business_id: int, data, source: str) -> dict:
    from services.gap_service import calculate_business_gap

    supply_result = calculate_business_gap(db, business_id, mode="supply", granularity="business", source=source)
    current_gap = sum(sg.gap for sg in supply_result.spec_gaps) if supply_result else 0

    spec_gap = next((sg for sg in (supply_result.spec_gaps if supply_result else []) if sg.spec == data.spec), None)
    if spec_gap and spec_gap.gap > 0:
        gap_after = max(0, current_gap - min(data.available_quantity, spec_gap.gap))
    else:
        gap_after = current_gap

    return {
        "current_gap": current_gap,
        "gap_after_supply": gap_after,
        "improvement": current_gap - gap_after,
    }

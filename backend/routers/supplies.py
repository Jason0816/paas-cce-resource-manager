"""供应管理API"""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from database import get_db
from schemas.supply import SupplyCreate, SupplyUpdate, SupplyImpactPreviewRequest
from services.supply_service import get_supplies, create_supply, update_supply, delete_supply, get_spec_options, preview_supply_impact
from utils.response import success_response, error_response

router = APIRouter(prefix="/api/supplies", tags=["supplies"])


@router.get("")
def list_supplies(
    region_id: int | None = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    result = get_supplies(db, region_id, page, page_size)
    return success_response(result)


@router.post("")
def add_supply(data: SupplyCreate, db: Session = Depends(get_db)):
    try:
        result = create_supply(db, data)
        return success_response(result.model_dump())
    except ValueError as e:
        return error_response(4001, str(e))


@router.put("/{supply_id}")
def edit_supply(supply_id: int, data: SupplyUpdate, db: Session = Depends(get_db)):
    try:
        result = update_supply(db, supply_id, data)
        return success_response(result.model_dump())
    except ValueError as e:
        return error_response(4001, str(e))


@router.delete("/{supply_id}")
def remove_supply(supply_id: int, db: Session = Depends(get_db)):
    try:
        delete_supply(db, supply_id)
        return success_response(None, "删除成功")
    except ValueError as e:
        return error_response(4001, str(e))


@router.get("/spec-options")
def spec_options(db: Session = Depends(get_db)):
    options = get_spec_options(db)
    return success_response(options)


@router.post("/preview-impact")
def preview_impact(data: SupplyImpactPreviewRequest, db: Session = Depends(get_db)):
    result = preview_supply_impact(db, data)
    return success_response(result)

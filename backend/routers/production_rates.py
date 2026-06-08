"""生产资源速率API"""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from database import get_db
from models.production_resource_rate import ProductionResourceRate
from schemas.production_rate import ProductionRateCreate, ProductionRateUpdate, ProductionRateResponse
from utils.response import success_response, error_response
from services.audit_service import log_operation

router = APIRouter(prefix="/api/production-resource-rates", tags=["production_rates"])


@router.get("")
def list_rates(
    business_id: int | None = Query(None),
    db: Session = Depends(get_db),
):
    query = db.query(ProductionResourceRate)
    if business_id is not None:
        query = query.filter(ProductionResourceRate.business_id == business_id)
    rates = query.order_by(ProductionResourceRate.id).all()
    return success_response([ProductionRateResponse.model_validate(r).model_dump() for r in rates])


@router.get("/{rate_id}")
def get_rate(rate_id: int, db: Session = Depends(get_db)):
    rate = db.query(ProductionResourceRate).filter(ProductionResourceRate.id == rate_id).first()
    if not rate:
        return error_response(-1, "生产资源速率不存在")
    return success_response(ProductionRateResponse.model_validate(rate).model_dump())


@router.post("")
def create_rate(data: ProductionRateCreate, db: Session = Depends(get_db)):
    rate = ProductionResourceRate(
        business_id=data.business_id,
        spec=data.spec,
        output_per_unit_per_day=data.output_per_unit_per_day,
        unit_type=data.unit_type,
        remark=data.remark,
    )
    db.add(rate)
    db.commit()
    db.refresh(rate)
    log_operation(db, "create", "production_resource_rate", rate.id, f"创建速率: {data.spec}, output={data.output_per_unit_per_day}")
    return success_response(ProductionRateResponse.model_validate(rate).model_dump())


@router.put("/{rate_id}")
def update_rate(rate_id: int, data: ProductionRateUpdate, db: Session = Depends(get_db)):
    rate = db.query(ProductionResourceRate).filter(ProductionResourceRate.id == rate_id).first()
    if not rate:
        return error_response(-1, "生产资源速率不存在")
    if data.spec is not None:
        rate.spec = data.spec
    if data.output_per_unit_per_day is not None:
        rate.output_per_unit_per_day = data.output_per_unit_per_day
    if data.unit_type is not None:
        rate.unit_type = data.unit_type
    if data.remark is not None:
        rate.remark = data.remark
    db.commit()
    db.refresh(rate)
    log_operation(db, "update", "production_resource_rate", rate.id, f"更新速率: {rate.spec}")
    return success_response(ProductionRateResponse.model_validate(rate).model_dump())


@router.delete("/{rate_id}")
def delete_rate(rate_id: int, db: Session = Depends(get_db)):
    rate = db.query(ProductionResourceRate).filter(ProductionResourceRate.id == rate_id).first()
    if not rate:
        return error_response(-1, "生产资源速率不存在")
    log_operation(db, "delete", "production_resource_rate", rate_id, f"删除速率: {rate.spec}")
    db.delete(rate)
    db.commit()
    return success_response(message="删除成功")

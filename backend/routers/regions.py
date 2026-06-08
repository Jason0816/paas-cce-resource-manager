"""区域管理API"""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from database import get_db
from models.region import Region
from schemas.region import RegionCreate, RegionUpdate, RegionResponse
from utils.response import success_response, error_response
from services.audit_service import log_operation

router = APIRouter(prefix="/api/regions", tags=["regions"])


@router.get("")
def list_regions(db: Session = Depends(get_db)):
    regions = db.query(Region).all()
    return success_response([RegionResponse.model_validate(r).model_dump() for r in regions])


@router.post("")
def create_region(data: RegionCreate, db: Session = Depends(get_db)):
    existing = db.query(Region).filter(Region.region_id == data.region_id).first()
    if existing:
        return error_response(1002, "区域ID重复")
    region = Region(name=data.name, region_id=data.region_id, description=data.description)
    db.add(region)
    db.commit()
    db.refresh(region)
    log_operation(db, "create", "region", region.id, f"创建区域: {data.name}")
    return success_response(RegionResponse.model_validate(region).model_dump())


@router.put("/{region_id}")
def update_region(region_id: int, data: RegionUpdate, db: Session = Depends(get_db)):
    region = db.query(Region).filter(Region.id == region_id).first()
    if not region:
        return error_response(1001, "区域不存在")
    if data.region_id is not None and data.region_id != region.region_id:
        existing = db.query(Region).filter(Region.region_id == data.region_id).first()
        if existing:
            return error_response(1002, "区域ID重复")
        region.region_id = data.region_id
    if data.name is not None:
        region.name = data.name
    if data.description is not None:
        region.description = data.description
    db.commit()
    db.refresh(region)
    log_operation(db, "update", "region", region.id, f"更新区域: {region.name}")
    return success_response(RegionResponse.model_validate(region).model_dump())


@router.delete("/{region_id}")
def delete_region(region_id: int, db: Session = Depends(get_db)):
    region = db.query(Region).filter(Region.id == region_id).first()
    if not region:
        return error_response(1001, "区域不存在")
    name = region.name
    db.delete(region)
    db.commit()
    log_operation(db, "delete", "region", region_id, f"删除区域: {name}")
    return success_response(message="删除成功")

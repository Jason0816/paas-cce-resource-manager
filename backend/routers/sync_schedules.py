"""定时同步配置 CRUD API"""

from datetime import datetime
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from database import get_db
from models.region import Region
from models.sync_schedule import SyncSchedule
from schemas.sync import (
    SyncScheduleCreate,
    SyncScheduleResponse,
)
from utils.response import success_response, error_response
from services.sync_scheduler import (
    add_job,
    remove_job,
    reschedule_job,
    trigger_sync_now,
)

router = APIRouter(prefix="/api/sync-schedules", tags=["sync_schedules"])


@router.get("")
def list_sync_schedules(db: Session = Depends(get_db)):
    """获取所有区域的定时同步配置列表（含 region 名称，未配置的 region 也会返回）"""
    from sqlalchemy.orm import joinedload

    schedules = db.query(SyncSchedule).options(joinedload(SyncSchedule.region)).all()
    configured_region_ids = {s.region_id for s in schedules}
    result = []
    for s in schedules:
        d = SyncScheduleResponse.model_validate(s).model_dump()
        d["region_name"] = s.region.name if s.region else ""
        d["region_id_str"] = s.region.region_id if s.region else ""
        result.append(d)

    unconfigured = (
        db.query(Region).filter(~Region.id.in_(configured_region_ids)).all()
        if configured_region_ids
        else db.query(Region).all()
    )
    for r in unconfigured:
        result.append({
            "id": None,
            "region_id": r.id,
            "region_name": r.name,
            "region_id_str": r.region_id,
            "enabled": False,
            "cron_expression": "",
            "next_run_time": None,
            "created_at": None,
            "updated_at": None,
            "is_unconfigured": True,
        })

    result.sort(key=lambda x: x["region_id"])
    return success_response(result)


@router.get("/{region_id}")
def get_sync_schedule(region_id: int, db: Session = Depends(get_db)):
    """获取单个区域的定时同步配置"""
    sched = db.query(SyncSchedule).filter(SyncSchedule.region_id == region_id).first()
    if not sched:
        return success_response(None)
    return success_response(SyncScheduleResponse.model_validate(sched).model_dump())


@router.post("/{region_id}")
def upsert_sync_schedule(region_id: int, data: SyncScheduleCreate, db: Session = Depends(get_db)):
    """创建或更新定时同步配置（存在则更新）"""
    region = db.query(Region).filter(Region.id == region_id).first()
    if not region:
        return error_response(1001, "区域不存在")

    sched = db.query(SyncSchedule).filter(SyncSchedule.region_id == region_id).first()
    if sched:
        sched.enabled = data.enabled
        sched.cron_expression = data.cron_expression
        sched.updated_at = datetime.now()
        db.commit()
        db.refresh(sched)
        if sched.enabled:
            reschedule_job(region_id, region.region_id, sched.cron_expression)
        else:
            remove_job(region_id)
    else:
        sched = SyncSchedule(
            region_id=region_id,
            enabled=data.enabled,
            cron_expression=data.cron_expression,
        )
        db.add(sched)
        db.commit()
        db.refresh(sched)
        if sched.enabled:
            add_job(region_id, region.region_id, sched.cron_expression)

    return success_response(SyncScheduleResponse.model_validate(sched).model_dump())


@router.delete("/{region_id}")
def delete_sync_schedule(region_id: int, db: Session = Depends(get_db)):
    """删除定时同步配置并停止任务"""
    sched = db.query(SyncSchedule).filter(SyncSchedule.region_id == region_id).first()
    if not sched:
        return error_response(1001, "配置不存在")

    db.delete(sched)
    db.commit()
    remove_job(region_id)
    return success_response(message="已删除定时同步配置")


@router.post("/{region_id}/trigger")
def trigger_sync_schedule(region_id: int, db: Session = Depends(get_db)):
    """手动触发一次同步（立即执行并生成快照）"""
    region = db.query(Region).filter(Region.id == region_id).first()
    if not region:
        return error_response(1001, "区域不存在")

    try:
        stats = trigger_sync_now(region_id, region.region_id)
        return success_response({
            "region_id": region.region_id,
            "region_name": region.name,
            "status": "success",
            **stats,
        })
    except Exception as e:
        return error_response(2003, f"同步失败: {str(e)}")

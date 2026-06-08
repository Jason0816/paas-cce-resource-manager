"""仪表盘API"""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from database import get_db
from services.dashboard_service import get_summary, get_pending_tasks
from utils.response import success_response

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("/summary")
def dashboard_summary(
    region_id: int | None = Query(None),
    include_supply: bool = Query(False),
    source: str = Query("manual"),
    target_date: str | None = Query(None),
    db: Session = Depends(get_db),
):
    result = get_summary(db, region_id, include_supply, source, target_date)
    return success_response(result.model_dump())


@router.get("/pending-tasks")
def pending_tasks(db: Session = Depends(get_db)):
    result = get_pending_tasks(db)
    return success_response(result.model_dump())

"""审计日志API"""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from database import get_db
from services.audit_service import get_logs, get_audit_stats
from schemas.audit_log import AuditLogResponse
from utils.response import success_response

router = APIRouter(prefix="/api/audit-logs", tags=["audit_logs"])


@router.get("")
def list_audit_logs(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    operation: str | None = Query(None),
    target_type: str | None = Query(None),
    start_time: str | None = Query(None),
    end_time: str | None = Query(None),
    db: Session = Depends(get_db),
):
    result = get_logs(db, page, page_size, operation, target_type, start_time, end_time)
    items = [AuditLogResponse.model_validate(item).model_dump() for item in result["items"]]
    return success_response({
        "items": items,
        "total": result["total"],
        "page": result["page"],
        "page_size": result["page_size"],
    })


@router.get("/stats")
def audit_log_stats(db: Session = Depends(get_db)):
    """返回按操作类型的日志计数统计"""
    stats = get_audit_stats(db)
    return success_response(stats)

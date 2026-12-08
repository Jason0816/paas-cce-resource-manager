"""审计日志服务"""

import logging
from datetime import datetime
from sqlalchemy.orm import Session
from sqlalchemy import func
from models.audit_log import AuditLog

logger = logging.getLogger(__name__)


def log_operation(db: Session, operation: str, target_type: str, target_id: int | None = None, detail: str | None = None):
    """记录审计日志。

    ⚠️ 这里必须自己处理提交：会话关闭（get_db 的 finally）会回滚未提交的事务。
    绝大多数调用点是「先 db.commit() 业务数据，再记审计」，此时会话里没有其他待提交
    改动，直接提交这条审计即可；少数调用点（如定时同步的 with transaction）是在业务
    事务内部记日志，此时存在待提交改动，交给调用方一起提交，避免把半截事务提前落库。
    """
    logger.info("log_operation: operation=%s, target_type=%s, target_id=%s", operation, target_type, target_id)

    # 记账前先看会话里是否还有其它未提交的改动
    has_pending_changes = bool(db.new or db.dirty or db.deleted)

    log = AuditLog(operation=operation, target_type=target_type, target_id=target_id, detail=detail)
    db.add(log)
    db.flush()

    if not has_pending_changes:
        # 只有审计这一条需要落库 → 立即提交，避免随会话关闭被回滚
        db.commit()


def get_logs(
    db: Session,
    page: int = 1,
    page_size: int = 20,
    operation: str | None = None,
    target_type: str | None = None,
    start_time: str | None = None,
    end_time: str | None = None,
):
    """分页查询审计日志"""
    logger.info("get_logs: page=%s, page_size=%s, operation=%s, target_type=%s", page, page_size, operation, target_type)
    query = db.query(AuditLog)
    if operation:
        query = query.filter(AuditLog.operation == operation)
    if target_type:
        query = query.filter(AuditLog.target_type == target_type)
    if start_time:
        try:
            dt = datetime.fromisoformat(start_time)
            query = query.filter(AuditLog.timestamp >= dt)
        except ValueError:
            logger.warning("get_logs: invalid start_time format: %s", start_time)
    if end_time:
        try:
            dt = datetime.fromisoformat(end_time)
            query = query.filter(AuditLog.timestamp <= dt)
        except ValueError:
            logger.warning("get_logs: invalid end_time format: %s", end_time)
    query = query.order_by(AuditLog.timestamp.desc())
    total = query.count()
    items = query.offset((page - 1) * page_size).limit(page_size).all()
    return {"items": items, "total": total, "page": page, "page_size": page_size}


def get_audit_stats(db: Session):
    """获取审计日志统计：按操作类型计数"""
    stats = db.query(AuditLog.operation, func.count(AuditLog.id)).group_by(AuditLog.operation).all()
    return [{"operation": op, "count": cnt} for op, cnt in stats]

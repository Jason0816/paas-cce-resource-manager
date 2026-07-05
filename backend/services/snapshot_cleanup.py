"""快照数据自动清理

定期清理超过保留期限的 SyncSnapshot 和 SyncSnapshotNodePool 记录，
防止数据库无限增长。
"""

import logging
from datetime import datetime, timedelta
from database import SessionLocal, transaction
from models.sync_snapshot import SyncSnapshot

logger = logging.getLogger(__name__)

# 默认保留天数
DEFAULT_RETENTION_DAYS = 90


def cleanup_old_snapshots(retention_days: int = DEFAULT_RETENTION_DAYS) -> int:
    """删除超过保留期限的快照数据（CASCADE 自动删除关联的 SyncSnapshotNodePool）。

    Args:
        retention_days: 保留天数，默认 90 天

    Returns:
        删除的快照数量
    """
    cutoff = datetime.now() - timedelta(days=retention_days)
    db = SessionLocal()
    try:
        with transaction(db):
            count = db.query(SyncSnapshot).filter(
                SyncSnapshot.sync_time < cutoff
            ).delete(synchronize_session="fetch")
            if count > 0:
                logger.info(f"[Cleanup] 清理了 {count} 条过期快照 (早于 {cutoff.isoformat()})")
        return count
    except Exception as e:
        logger.error(f"[Cleanup] 清理快照失败: {e}")
        return 0
    finally:
        db.close()


def get_snapshot_stats() -> dict:
    """获取快照存储统计"""
    db = SessionLocal()
    try:
        from sqlalchemy import func
        total = db.query(func.count(SyncSnapshot.id)).scalar() or 0
        oldest = db.query(func.min(SyncSnapshot.sync_time)).scalar()
        newest = db.query(func.max(SyncSnapshot.sync_time)).scalar()
        return {
            "total_snapshots": total,
            "oldest_sync_time": oldest.isoformat() if oldest else None,
            "newest_sync_time": newest.isoformat() if newest else None,
            "retention_days": DEFAULT_RETENTION_DAYS,
        }
    finally:
        db.close()

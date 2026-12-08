"""快照数据自动清理

定期清理超过保留期限的 SyncSnapshot 和 SyncSnapshotNodePool 记录，
防止数据库无限增长。
"""

import logging
from datetime import datetime, timedelta
from database import SessionLocal, transaction
from models.sync_snapshot import SyncSnapshot, SyncSnapshotNodePool
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

# 默认保留天数
DEFAULT_RETENTION_DAYS = 90


def cleanup_old_snapshots(retention_days: int = DEFAULT_RETENTION_DAYS) -> int:
    """删除超过保留期限的快照及其明细。

    注意：不能依赖外键 CASCADE。
    - SQLite 默认不开启外键（PRAGMA foreign_keys=0）
    - bulk delete 也会绕过 ORM 的 cascade 配置
    所以这里先按 snapshot_id 显式删明细，再删快照本身。

    Args:
        retention_days: 保留天数，默认 90 天

    Returns:
        删除的快照数量
    """
    cutoff = datetime.now() - timedelta(days=retention_days)
    db = SessionLocal()
    try:
        with transaction(db):
            expired_ids = [
                row[0] for row in db.query(SyncSnapshot.id).filter(
                    SyncSnapshot.sync_time < cutoff
                ).all()
            ]
            count = 0
            if expired_ids:
                db.query(SyncSnapshotNodePool).filter(
                    SyncSnapshotNodePool.snapshot_id.in_(expired_ids)
                ).delete(synchronize_session=False)
                count = db.query(SyncSnapshot).filter(
                    SyncSnapshot.id.in_(expired_ids)
                ).delete(synchronize_session=False)
                logger.info(f"[Cleanup] 清理了 {count} 条过期快照 (早于 {cutoff.isoformat()})")

            # 顺带回收历史上因旧逻辑残留的孤儿明细
            orphans = cleanup_orphan_details(db)

        if orphans:
            logger.info(f"[Cleanup] 回收孤儿明细 {orphans} 条")
        return count
    except Exception as e:
        logger.error(f"[Cleanup] 清理快照失败: {e}")
        return 0
    finally:
        db.close()


def cleanup_orphan_details(db: Session, commit: bool = False) -> int:
    """删除 snapshot_id 指向已不存在的快照的明细行（历史遗留数据）。

    Args:
        db: 数据库会话
        commit: 是否由本函数提交；在事务上下文里调用时传 False，交给外层提交
    """
    snapshot_ids = db.query(SyncSnapshot.id)
    orphan_filter = ~SyncSnapshotNodePool.snapshot_id.in_(snapshot_ids)
    deleted = db.query(SyncSnapshotNodePool).filter(orphan_filter).delete(synchronize_session=False)
    if commit and deleted:
        db.commit()
    return deleted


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

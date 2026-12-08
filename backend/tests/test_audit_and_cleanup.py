"""审计日志 & 快照清理回归测试

覆盖两个已修复的缺陷：
1. log_operation 只 flush 不 commit —— 调用方先 commit 业务数据后再记审计，
   会话关闭时该条审计会被回滚（线上表现为"操作日志查不到"）
2. 快照清理依赖 CASCADE —— SQLite 未开外键且 bulk delete 绕过 ORM 级联，
   导致 sync_snapshot_node_pools 残留孤儿行
"""

import sys
import os
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

_test_engine = create_engine("sqlite://", echo=False, connect_args={"check_same_thread": False})

import database
database.engine = _test_engine
database.SessionLocal = sessionmaker(bind=_test_engine, autocommit=False, autoflush=False)

from database import Base
from models.region import Region
from models.spec import Spec
from models.audit_log import AuditLog
from models.sync_snapshot import SyncSnapshot, SyncSnapshotNodePool
from services.audit_service import log_operation
from services.snapshot_cleanup import cleanup_old_snapshots, cleanup_orphan_details

from datetime import datetime, timedelta

Base.metadata.create_all(bind=_test_engine)


class AuditLogTestCase(unittest.TestCase):
    def setUp(self):
        self.db = database.SessionLocal()

    def tearDown(self):
        self.db.rollback()
        self.db.query(AuditLog).delete()
        self.db.query(Region).delete()
        self.db.commit()
        self.db.close()

    def test_audit_survives_when_caller_committed_first(self):
        """调用方先 commit 业务数据、再记审计 —— 审计不能丢"""
        region = Region(name="测试区", region_id="cn-test")
        self.db.add(region)
        self.db.commit()
        self.db.refresh(region)
        region_id = region.id  # commit 会使实例属性过期，先取出

        log_operation(self.db, "create", "region", region_id, "创建区域: 测试区")
        self.db.close()  # 模拟 get_db 的 finally

        check = database.SessionLocal()
        try:
            self.assertEqual(check.query(Region).count(), 1)
            self.assertEqual(check.query(AuditLog).count(), 1)
            log = check.query(AuditLog).first()
            self.assertEqual(log.operation, "create")
            self.assertEqual(log.target_type, "region")
            self.assertEqual(log.target_id, region_id)
        finally:
            check.close()

    def test_audit_does_not_commit_pending_business_changes(self):
        """存在未提交的业务改动时，记审计不应把它提前落库"""
        region = Region(name="未提交区", region_id="cn-pending")
        self.db.add(region)  # 故意不提交

        log_operation(self.db, "create", "region", None, "记录日志")
        # 此时业务改动仍在同一事务里，回滚应一并撤销
        self.db.rollback()
        self.db.close()

        check = database.SessionLocal()
        try:
            self.assertEqual(check.query(Region).count(), 0)
        finally:
            check.close()

    def test_audit_written_then_rolled_back_together(self):
        """先记审计、后提交（同步任务的事务内用法）也要能落库"""
        log_operation(self.db, "sync", "region", 1, "定时同步")
        self.db.commit()
        self.db.close()

        check = database.SessionLocal()
        try:
            self.assertEqual(check.query(AuditLog).count(), 1)
        finally:
            check.close()


class SnapshotCleanupTestCase(unittest.TestCase):
    def setUp(self):
        self.db = database.SessionLocal()

    def tearDown(self):
        self.db.query(SyncSnapshotNodePool).delete()
        self.db.query(SyncSnapshot).delete()
        self.db.commit()
        self.db.close()

    def _make_snapshot(self, days_ago: int, details: int = 2) -> SyncSnapshot:
        snap = SyncSnapshot(
            region_id=1,
            sync_time=datetime.now() - timedelta(days=days_ago),
            cluster_count=1, node_pool_count=details, node_count=10,
        )
        self.db.add(snap)
        self.db.flush()
        for i in range(details):
            self.db.add(SyncSnapshotNodePool(
                snapshot_id=snap.id, node_pool_id=i + 1,
                node_pool_name=f"pool-{i}", cluster_name="c1",
                node_count=5, spec="s1", business_ids="[]",
            ))
        self.db.commit()
        return snap

    def test_expired_snapshot_and_details_both_removed(self):
        self._make_snapshot(days_ago=200)   # 过期
        self._make_snapshot(days_ago=10)    # 保留

        removed = cleanup_old_snapshots(retention_days=90)

        self.assertEqual(removed, 1)
        self.db.expire_all()
        self.assertEqual(self.db.query(SyncSnapshot).count(), 1)
        # 过期那份的明细必须一起删掉，不能留孤儿
        self.assertEqual(self.db.query(SyncSnapshotNodePool).count(), 2)

    def test_orphan_details_are_reclaimed(self):
        snap = self._make_snapshot(days_ago=10, details=3)
        # 模拟旧逻辑留下的孤儿：直接删父快照，明细还在
        self.db.query(SyncSnapshot).delete()
        self.db.commit()
        self.assertEqual(self.db.query(SyncSnapshotNodePool).count(), 3)

        deleted = cleanup_orphan_details(self.db, commit=True)

        self.assertEqual(deleted, 3)
        self.assertEqual(self.db.query(SyncSnapshotNodePool).count(), 0)
        del snap

    def test_cleanup_is_noop_when_nothing_expired(self):
        self._make_snapshot(days_ago=5)
        self.assertEqual(cleanup_old_snapshots(retention_days=90), 0)
        self.assertEqual(self.db.query(SyncSnapshotNodePool).count(), 2)


if __name__ == "__main__":
    unittest.main(verbosity=2)

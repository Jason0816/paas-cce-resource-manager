"""SyncSnapshot & SyncSnapshotNodePool ORM模型"""

from datetime import datetime
from sqlalchemy import String, Integer, DateTime, ForeignKey, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base
import json


class SyncSnapshot(Base):
    __tablename__ = "sync_snapshots"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    region_id: Mapped[int] = mapped_column(Integer, ForeignKey("regions.id"), nullable=False, index=True)
    sync_time: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=datetime.now)
    cluster_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    node_pool_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    node_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    spec_distribution: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    raw_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=datetime.now)

    region: Mapped["Region"] = relationship()
    node_pool_details: Mapped[list["SyncSnapshotNodePool"]] = relationship(
        back_populates="snapshot", cascade="all, delete-orphan"
    )

    def get_spec_distribution(self) -> dict:
        try:
            return json.loads(self.spec_distribution)
        except (json.JSONDecodeError, TypeError):
            return {}

    def set_spec_distribution(self, dist: dict):
        self.spec_distribution = json.dumps(dist, ensure_ascii=False)

    def get_raw_summary(self) -> dict | None:
        if not self.raw_summary:
            return None
        try:
            return json.loads(self.raw_summary)
        except (json.JSONDecodeError, TypeError):
            return None

    def set_raw_summary(self, data: dict):
        self.raw_summary = json.dumps(data, ensure_ascii=False)


class SyncSnapshotNodePool(Base):
    """节点池级快照明细 — 每次同步时每个节点池各生成一条"""

    __tablename__ = "sync_snapshot_node_pools"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    snapshot_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("sync_snapshots.id", ondelete="CASCADE"), nullable=False, index=True
    )
    node_pool_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("node_pools.id"), nullable=False
    )
    node_pool_name: Mapped[str] = mapped_column(String(100), nullable=False)
    cluster_name: Mapped[str] = mapped_column(String(100), nullable=False, default="")
    node_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    spec: Mapped[str] = mapped_column(String(50), nullable=False, default="")
    business_ids: Mapped[str] = mapped_column(Text, nullable=False, default="[]")  # JSON: [1, 2]
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=datetime.now)

    snapshot: Mapped["SyncSnapshot"] = relationship(back_populates="node_pool_details")
    node_pool: Mapped["NodePool"] = relationship()

    def get_business_ids(self) -> list[int]:
        try:
            return json.loads(self.business_ids)
        except (json.JSONDecodeError, TypeError):
            return []

    def set_business_ids(self, ids: list[int]):
        self.business_ids = json.dumps(ids, ensure_ascii=False)

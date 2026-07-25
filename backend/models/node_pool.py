"""NodePool ORM模型"""

from datetime import datetime
from sqlalchemy import String, Integer, ForeignKey, Text, Boolean, DateTime
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base
import json


class NodePoolTag(Base):
    __tablename__ = "node_pool_tags"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    node_pool_id: Mapped[int] = mapped_column(Integer, ForeignKey("node_pools.id"), nullable=False, index=True)
    business_id: Mapped[int] = mapped_column(Integer, ForeignKey("businesses.id"), nullable=False, index=True)
    sub_process_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("sub_processes.id"), nullable=True, default=None, index=True)

    node_pool: Mapped["NodePool"] = relationship(back_populates="tag_records")
    business: Mapped["Business"] = relationship()
    sub_process: Mapped["SubProcess | None"] = relationship()


node_pool_tags = NodePoolTag.__table__


class NodePool(Base):
    __tablename__ = "node_pools"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    node_pool_id: Mapped[str] = mapped_column(String(100), nullable=False)
    spec: Mapped[str] = mapped_column(String(50), nullable=False)
    specs: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    default_spec: Mapped[str] = mapped_column(String(50), nullable=False, default="")
    custom_default_spec: Mapped[str] = mapped_column(String(50), nullable=False, default="")
    current_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    desired_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    cluster_id: Mapped[int] = mapped_column(Integer, ForeignKey("clusters.id"), nullable=False)
    is_deleted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    cluster: Mapped["Cluster"] = relationship(back_populates="node_pools")
    nodes: Mapped[list["Node"]] = relationship(back_populates="node_pool", cascade="all, delete-orphan")
    businesses: Mapped[list["Business"]] = relationship(secondary="node_pool_tags", back_populates="node_pools", overlaps="tag_records,node_pool,business")
    tag_records: Mapped[list["NodePoolTag"]] = relationship(back_populates="node_pool", cascade="all, delete-orphan", overlaps="businesses,node_pools,business")

    def get_specs(self) -> list[dict]:
        try:
            return json.loads(self.specs)
        except (json.JSONDecodeError, TypeError):
            return []

    def set_specs(self, specs_list: list[dict]):
        self.specs = json.dumps(specs_list, ensure_ascii=False)

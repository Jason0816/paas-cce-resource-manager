"""Business ORM模型"""

from datetime import datetime
from sqlalchemy import String, Text, DateTime, Integer, Boolean
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base


class Business(Base):
    __tablename__ = "businesses"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    owner: Mapped[str | None] = mapped_column(String(100), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_deleted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=datetime.now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=datetime.now, onupdate=datetime.now)

    sub_processes: Mapped[list["SubProcess"]] = relationship(back_populates="business", cascade="all, delete-orphan", order_by="SubProcess.sort_order")
    requirements: Mapped[list["BusinessRequirement"]] = relationship(back_populates="business", cascade="all, delete-orphan")
    replace_rules: Mapped[list["SpecReplaceRule"]] = relationship(back_populates="business")
    node_pools: Mapped[list["NodePool"]] = relationship(secondary="node_pool_tags", back_populates="businesses", overlaps="tag_records,business,node_pool")
    supply_allocations: Mapped[list["SupplyAllocation"]] = relationship(back_populates="business", cascade="all, delete-orphan")

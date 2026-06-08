"""SubProcess ORM模型"""

from datetime import datetime
from sqlalchemy import String, Integer, Text, ForeignKey, DateTime, Boolean, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base


class SubProcess(Base):
    __tablename__ = "sub_processes"
    __table_args__ = (UniqueConstraint("business_id", "name", name="uq_subprocess_biz_name"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    business_id: Mapped[int] = mapped_column(Integer, ForeignKey("businesses.id"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_deleted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=datetime.now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=datetime.now, onupdate=datetime.now)

    business: Mapped["Business"] = relationship(back_populates="sub_processes")
    requirements: Mapped[list["BusinessRequirement"]] = relationship(back_populates="sub_process", cascade="all, delete-orphan")
    supply_allocations: Mapped[list["SupplyAllocation"]] = relationship(back_populates="sub_process", cascade="all, delete-orphan")

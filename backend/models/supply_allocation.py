"""SupplyAllocation ORM模型"""

from datetime import datetime
from sqlalchemy import Integer, String, ForeignKey, DateTime, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base


class SupplyAllocation(Base):
    __tablename__ = "supply_allocations"
    __table_args__ = (UniqueConstraint("business_id", "supply_id", "sub_process_id", name="uq_alloc_biz_supply_sp"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    business_id: Mapped[int] = mapped_column(Integer, ForeignKey("businesses.id"), nullable=False, index=True)
    supply_id: Mapped[int] = mapped_column(Integer, ForeignKey("supplies.id", ondelete="CASCADE"), nullable=False, index=True)
    allocated_quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    sub_process_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("sub_processes.id"), nullable=True, default=None)
    requirement_source: Mapped[str | None] = mapped_column(String(10), nullable=True, default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=datetime.now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=datetime.now, onupdate=datetime.now)

    business: Mapped["Business"] = relationship(back_populates="supply_allocations")
    supply: Mapped["Supply"] = relationship(back_populates="allocations")
    sub_process: Mapped["SubProcess | None"] = relationship(back_populates="supply_allocations")

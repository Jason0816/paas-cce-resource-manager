"""Supply ORM模型"""

from datetime import datetime, date
from sqlalchemy import String, Integer, ForeignKey, DateTime, Date, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base


class Supply(Base):
    __tablename__ = "supplies"
    __table_args__ = (UniqueConstraint("region_id", "spec", "supply_date", name="uq_supply_region_spec_date"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    region_id: Mapped[int] = mapped_column(Integer, ForeignKey("regions.id"), nullable=False, index=True)
    spec: Mapped[str] = mapped_column(String(50), nullable=False)
    available_quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    supply_date: Mapped[date] = mapped_column(Date, nullable=False, default=date.today)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=datetime.now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=datetime.now, onupdate=datetime.now)

    region: Mapped["Region"] = relationship(back_populates="supplies")
    allocations: Mapped[list["SupplyAllocation"]] = relationship(back_populates="supply", cascade="all, delete-orphan")

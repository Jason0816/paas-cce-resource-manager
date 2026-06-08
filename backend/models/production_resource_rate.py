"""ProductionResourceRate ORM模型"""

from datetime import datetime
from sqlalchemy import String, Integer, Float, ForeignKey, DateTime, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base


class ProductionResourceRate(Base):
    __tablename__ = "production_resource_rates"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    business_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("businesses.id"), nullable=True, default=None, index=True)
    spec: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    output_per_unit_per_day: Mapped[float] = mapped_column(Float, nullable=False)
    unit_type: Mapped[str] = mapped_column(String(20), nullable=False, default="pieces")
    remark: Mapped[str | None] = mapped_column(Text, nullable=True, default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=datetime.now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=datetime.now, onupdate=datetime.now)

    business: Mapped["Business | None"] = relationship()

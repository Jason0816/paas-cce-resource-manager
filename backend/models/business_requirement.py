"""BusinessRequirement ORM模型"""

from datetime import datetime, date
from sqlalchemy import String, Integer, ForeignKey, Boolean, DateTime, Date
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base


class BusinessRequirement(Base):
    __tablename__ = "business_requirements"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    business_id: Mapped[int] = mapped_column(Integer, ForeignKey("businesses.id"), nullable=False)
    spec: Mapped[str] = mapped_column(String(50), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    sub_process_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("sub_processes.id"), nullable=True, default=None)
    target_date: Mapped[date] = mapped_column(Date, nullable=False, default=date.today)
    source: Mapped[str] = mapped_column(String(10), nullable=False, default="manual")
    is_deleted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    business: Mapped["Business"] = relationship(back_populates="requirements")
    sub_process: Mapped["SubProcess | None"] = relationship(back_populates="requirements")

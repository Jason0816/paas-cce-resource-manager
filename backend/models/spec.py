"""Spec ORM模型"""

from sqlalchemy import String, Float, Text, Integer
from sqlalchemy.orm import Mapped, mapped_column
from database import Base


class Spec(Base):
    __tablename__ = "specs"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(50), nullable=False, unique=True)
    cpu_cores: Mapped[float] = mapped_column(Float, nullable=False, default=0)
    memory_gb: Mapped[float] = mapped_column(Float, nullable=False, default=0)
    type: Mapped[str] = mapped_column(String(10), nullable=False, default="CPU")
    card_model: Mapped[str | None] = mapped_column(String(100), nullable=True)
    card_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    remark: Mapped[str | None] = mapped_column(Text, nullable=True)

"""SpecReplaceRule ORM模型"""

from sqlalchemy import String, Float, Integer, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base


class SpecReplaceRule(Base):
    __tablename__ = "spec_replace_rules"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    original_spec: Mapped[str] = mapped_column(String(50), nullable=False)
    replacement_spec: Mapped[str] = mapped_column(String(50), nullable=False)
    ratio: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    business_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("businesses.id"), nullable=True)

    business: Mapped["Business | None"] = relationship(back_populates="replace_rules")

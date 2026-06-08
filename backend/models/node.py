"""Node ORM模型"""

from sqlalchemy import String, Integer, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base


class Node(Base):
    __tablename__ = "nodes"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    node_id: Mapped[str] = mapped_column(String(100), nullable=False)
    spec: Mapped[str] = mapped_column(String(50), nullable=False)
    status: Mapped[str] = mapped_column(String(50), nullable=False)
    private_ip: Mapped[str | None] = mapped_column(String(50), nullable=True)
    node_pool_id: Mapped[int] = mapped_column(Integer, ForeignKey("node_pools.id"), nullable=False)

    node_pool: Mapped["NodePool"] = relationship(back_populates="nodes")

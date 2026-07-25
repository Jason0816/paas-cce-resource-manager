"""Cluster Pydantic Schema"""

from datetime import datetime
from pydantic import BaseModel


class ClusterCreate(BaseModel):
    name: str
    cluster_id: str
    status: str = "Available"


class ClusterResponse(BaseModel):
    id: int
    name: str
    cluster_id: str
    status: str
    created_at: datetime | None
    region_id: int
    is_deleted: bool = False
    deleted_at: datetime | None = None

    model_config = {"from_attributes": True}

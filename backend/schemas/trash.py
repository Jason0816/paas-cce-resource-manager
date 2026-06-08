"""回收站 Pydantic Schema"""

from datetime import datetime
from pydantic import BaseModel


class TrashItem(BaseModel):
    id: int
    entity_type: str
    name: str
    parent_name: str | None = None
    deleted_at: datetime | None = None
    cascade_info: str | None = None

    model_config = {"from_attributes": True}


class TrashListResponse(BaseModel):
    items: list[TrashItem] = []
    total: int = 0

    model_config = {"from_attributes": True}

"""Region Pydantic Schema"""

from datetime import datetime
from pydantic import BaseModel


class RegionCreate(BaseModel):
    name: str
    region_id: str
    description: str = ""


class RegionUpdate(BaseModel):
    name: str | None = None
    region_id: str | None = None
    description: str | None = None


class RegionResponse(BaseModel):
    id: int
    name: str
    region_id: str
    description: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}

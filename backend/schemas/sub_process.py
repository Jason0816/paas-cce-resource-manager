"""SubProcess Pydantic Schema"""

from datetime import datetime
from pydantic import BaseModel


class SubProcessCreate(BaseModel):
    name: str
    description: str = ""


class SubProcessUpdate(BaseModel):
    name: str | None = None
    description: str | None = None


class SubProcessResponse(BaseModel):
    id: int
    business_id: int
    name: str
    description: str | None
    sort_order: int
    is_deleted: bool = False
    deleted_at: datetime | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class SubProcessMoveRequest(BaseModel):
    target_business_id: int


class SubProcessCascadeInfo(BaseModel):
    requirement_count: int
    tag_count: int
    allocation_count: int

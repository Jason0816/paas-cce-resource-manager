"""ProductionResourceRate Pydantic Schema"""

from datetime import datetime
from pydantic import BaseModel, Field


class ProductionRateCreate(BaseModel):
    business_id: int | None = None
    spec: str
    output_per_unit_per_day: float = Field(gt=0)
    unit_type: str = "pieces"
    remark: str | None = None


class ProductionRateUpdate(BaseModel):
    spec: str | None = None
    output_per_unit_per_day: float | None = Field(default=None, gt=0)
    unit_type: str | None = None
    remark: str | None = None


class ProductionRateResponse(BaseModel):
    id: int
    business_id: int | None = None
    spec: str
    output_per_unit_per_day: float
    unit_type: str
    remark: str | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}

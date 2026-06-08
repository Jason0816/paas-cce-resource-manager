"""供应管理 Pydantic Schema"""

from datetime import datetime, date
from pydantic import BaseModel


class SupplyCreate(BaseModel):
    region_id: int
    spec: str
    available_quantity: int
    supply_date: date | None = None
    sync_to_spec_library: bool = False


class SupplyUpdate(BaseModel):
    region_id: int | None = None
    spec: str | None = None
    available_quantity: int | None = None
    supply_date: date | None = None


class SupplyResponse(BaseModel):
    id: int
    region_id: int
    region_name: str
    spec: str
    available_quantity: int
    supply_date: date
    created_at: datetime
    updated_at: datetime


class SupplyImpactPreviewRequest(BaseModel):
    region_id: int
    spec: str
    available_quantity: int


class SupplyImpactPreviewSourceItem(BaseModel):
    current_gap: int
    gap_after_supply: int
    improvement: int


class SupplyImpactPreviewItem(BaseModel):
    business_id: int
    business_name: str
    manual: SupplyImpactPreviewSourceItem
    calculated: SupplyImpactPreviewSourceItem
    # 向后兼容的总计字段
    current_gap: int = 0
    gap_after_supply: int = 0
    improvement: int = 0

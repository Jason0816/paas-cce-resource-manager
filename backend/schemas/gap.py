"""Gap分析 Pydantic Schema"""

from pydantic import BaseModel


class ReplacementOption(BaseModel):
    replacement_spec: str
    available_count: int
    ratio: float
    equivalent_count: float


class SpecGap(BaseModel):
    spec: str
    demand: int
    allocated: int
    gap: int
    replacement_available: list[ReplacementOption]


class RegionAllocationDetail(BaseModel):
    region_id: int
    region_name: str
    allocations: dict[str, int]


class SupplyAllocationDetail(BaseModel):
    supply_id: int
    spec: str
    region_name: str
    allocated_quantity: int
    sub_process_id: int | None = None


class BusinessGapResult(BaseModel):
    business_id: int
    business_name: str
    total_demand: int
    total_allocated: int
    satisfaction_rate: float
    spec_gaps: list[SpecGap]
    region_details: list[RegionAllocationDetail]
    mode: str = "current"
    source: str | None = None
    supply_allocations: list[SupplyAllocationDetail] = []


class SubProcessGapResult(BaseModel):
    sub_process_id: int
    sub_process_name: str
    total_demand: int
    total_allocated: int
    satisfaction_rate: float
    spec_gaps: list[SpecGap]
    region_details: list[RegionAllocationDetail]
    supply_allocations: list[SupplyAllocationDetail] = []


class BusinessSubProcessGapResult(BaseModel):
    business_id: int
    business_name: str
    mode: str = "current"
    granularity: str = "sub_process"
    business_level_gap: BusinessGapResult | None = None
    sub_process_gaps: list[SubProcessGapResult] = []


class AutoAllocateResponse(BaseModel):
    dry_run: bool = False
    allocations: list[dict] = []

    model_config = {"from_attributes": True}


class GapAllBySourceResponse(BaseModel):
    manual_gaps: list[BusinessGapResult | BusinessSubProcessGapResult] = []
    calculated_gaps: list[BusinessGapResult | BusinessSubProcessGapResult] = []

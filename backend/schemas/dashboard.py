"""Dashboard Pydantic Schema"""

from pydantic import BaseModel


class SpecDemandItem(BaseModel):
    spec: str
    quantity: int


class SatisfactionItem(BaseModel):
    business_id: int
    business_name: str
    satisfaction_rate: float
    total_gap: int
    gap_specs: list[str]
    supply_satisfaction_rate: float | None = None


class SpecGapSummary(BaseModel):
    spec: str
    total_demand: int
    total_allocated: int
    total_supply: int
    gap: int


class SpecTypeSummary(BaseModel):
    type: str
    demand_count: int
    allocated_count: int
    demand_cpu: float
    demand_memory: float


class BusinessReqDistribution(BaseModel):
    business_id: int
    business_name: str
    specs: list[SpecDemandItem]


class RegionNodeDistribution(BaseModel):
    region_id: int
    region_name: str
    node_count: int


class RegionSupplyDistribution(BaseModel):
    region_id: int
    region_name: str
    cpu_supply: int
    gpu_supply: int
    npu_supply: int


class UrgentGapItem(BaseModel):
    business_id: int
    business_name: str
    spec: str
    gap: int
    replacement_options: str


class BusinessResourceSatisfactionItem(BaseModel):
    business_id: int
    business_name: str
    demands: dict[str, int] = {}
    allocated: dict[str, int] = {}
    supply: dict[str, int] = {}
    satisfaction_rate: float = 0.0


class GapTrendPoint(BaseModel):
    date: str
    demand: int = 0
    allocated: int = 0
    gap: int = 0
    supply: int = 0


class GapDetailRow(BaseModel):
    business_id: int
    business_name: str
    spec: str
    demand: int
    allocated: int
    gap: int
    replacement_summary: str = "-"


class CardsSummary(BaseModel):
    total_regions: int
    total_clusters: int
    total_node_pools: int
    total_nodes: int
    total_businesses: int
    businesses_with_sub_process: int = 0
    total_requirement_specs: int
    manual_requirement_count: int = 0
    calculated_requirement_count: int = 0
    requirement_count: int = 0
    overall_satisfaction_rate: float
    total_supply_quantity: int
    supply_by_type: dict[str, int]
    total_cpu_demand: float
    total_cpu_allocated: float
    total_memory_demand: float
    total_memory_allocated: float
    total_gap_count: int
    max_gap_spec: str = ""
    max_gap_count: int = 0


class DashboardSummary(BaseModel):
    cards: CardsSummary
    business_satisfaction: list[BusinessResourceSatisfactionItem] = []
    gap_trend: list[GapTrendPoint] = []
    satisfaction_ranking: list[SatisfactionItem] = []
    gap_details: list[GapDetailRow] = []
    business_requirement_distribution: list[BusinessReqDistribution] = []
    spec_gap_comparison: list[SpecGapSummary] = []
    region_node_distribution: list[RegionNodeDistribution] = []
    region_supply_distribution: list[RegionSupplyDistribution] = []
    spec_type_summary: list[SpecTypeSummary] = []
    urgent_gap_list: list[UrgentGapItem] = []


class LowSatisfactionBiz(BaseModel):
    business_id: int
    business_name: str
    satisfaction_rate: float


class SpWithoutReq(BaseModel):
    business_id: int
    business_name: str
    sub_process_id: int
    sub_process_name: str


class PendingTasks(BaseModel):
    low_satisfaction_businesses: list[LowSatisfactionBiz] = []
    untagged_node_pools_count: int = 0
    subprocesses_without_requirements: list[SpWithoutReq] = []
    total_warnings: int = 0

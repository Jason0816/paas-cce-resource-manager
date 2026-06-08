"""Business Pydantic Schema"""

from datetime import datetime, date
from pydantic import BaseModel
from schemas.sub_process import SubProcessResponse, SubProcessCascadeInfo


class BusinessCreate(BaseModel):
    name: str
    owner: str = ""
    description: str = ""
    sort_order: int | None = None


class BusinessUpdate(BaseModel):
    name: str | None = None
    owner: str | None = None
    description: str | None = None


class BusinessResponse(BaseModel):
    id: int
    name: str
    owner: str | None
    description: str | None
    sort_order: int
    is_deleted: bool = False
    deleted_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    sub_processes: list[SubProcessResponse] = []

    model_config = {"from_attributes": True}


class BusinessRequirementCreate(BaseModel):
    spec: str
    quantity: int
    sub_process_id: int | None = None
    target_date: date | None = None
    source: str = "manual"


class BusinessRequirementUpdate(BaseModel):
    spec: str | None = None
    quantity: int | None = None
    sub_process_id: int | None = None
    target_date: date | None = None


class BusinessRequirementResponse(BaseModel):
    id: int
    business_id: int
    spec: str
    quantity: int
    sub_process_id: int | None = None
    target_date: date
    source: str = "manual"
    is_deleted: bool = False
    deleted_at: datetime | None = None

    model_config = {"from_attributes": True}


class CalculateRequirementRequest(BaseModel):
    rate_id: int
    target_output_per_day: float
    target_date: date | None = None


class ReorderItem(BaseModel):
    id: int
    type: str
    parent_id: int | None = None
    sort_order: int


class ReorderRequest(BaseModel):
    items: list[ReorderItem]


class ReorderResult(BaseModel):
    updated_count: int
    reassigned_count: int


class PromoteResponse(BaseModel):
    new_business: BusinessResponse
    migrated_counts: SubProcessCascadeInfo


class DemoteResponse(BaseModel):
    new_sub_process: SubProcessResponse
    migrated_counts: SubProcessCascadeInfo


class SubProcessWithReqsResponse(SubProcessResponse):
    requirements: list[BusinessRequirementResponse] = []


class BatchRequirementCreate(BaseModel):
    sub_process_ids: list[int]
    spec: str
    quantity: int
    target_date: date | None = None
    source: str = "manual"


class BatchRequirementResult(BaseModel):
    created_count: int
    failed_sub_process_ids: list[int] = []
    message: str = ""


class LinkedResourceTag(BaseModel):
    business_id: int
    sub_process_id: int | None = None
    sub_process_name: str | None = None


class LinkedResource(BaseModel):
    node_pool_id: int
    node_pool_name: str
    spec: str
    default_spec: str
    current_count: int
    cluster_id: int
    cluster_name: str
    region_id: int
    region_name: str
    tags: list[LinkedResourceTag] = []


class BusinessWithRequirementsResponse(BaseModel):
    id: int
    name: str
    owner: str | None
    description: str | None
    sort_order: int
    created_at: datetime
    updated_at: datetime
    sub_processes: list[dict] = []
    requirements: list[dict] = []

    model_config = {"from_attributes": True}

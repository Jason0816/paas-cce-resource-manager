"""NodePool Pydantic Schema"""

import json
from datetime import datetime
from pydantic import BaseModel, field_validator


class NodePoolCreate(BaseModel):
    name: str
    node_pool_id: str
    spec: str
    current_count: int = 0
    desired_count: int = 0


class SpecDetail(BaseModel):
    spec: str
    count: int


class TagItem(BaseModel):
    business_id: int
    sub_process_id: int | None = None


class CascadeChildOption(BaseModel):
    value: int
    label: str


class CascadeOption(BaseModel):
    value: int
    label: str
    children: list[CascadeChildOption] = []


class NodePoolTagResponse(BaseModel):
    id: int
    business_id: int
    sub_process_id: int | None = None
    business_name: str = ""
    sub_process_name: str | None = None

    model_config = {"from_attributes": True}


class NodePoolResponse(BaseModel):
    id: int
    name: str
    node_pool_id: str
    spec: str
    specs: list[SpecDetail] = []
    default_spec: str = ""
    custom_default_spec: str = ""
    is_default_spec_invalid: bool = False
    current_count: int
    desired_count: int
    cluster_id: int
    tags: list[int] = []
    tag_details: list[NodePoolTagResponse] = []
    is_deleted: bool = False
    deleted_at: datetime | None = None

    @field_validator("specs", mode="before")
    @classmethod
    def parse_specs_json(cls, v):
        if isinstance(v, str):
            try:
                return json.loads(v)
            except (json.JSONDecodeError, TypeError):
                return []
        return v

    model_config = {"from_attributes": True}


class NodePoolDefaultSpecUpdate(BaseModel):
    default_spec: str


class NodePoolTagUpdate(BaseModel):
    tags: list[TagItem]


class BatchTagUpdate(BaseModel):
    node_pool_ids: list[int]
    tags: list[TagItem]
    mode: str = "append"

"""Sync Pydantic Schemas"""

import json
from datetime import datetime
from pydantic import BaseModel, field_validator


# === Helpers ===

def _parse_json_dict(v):
    """将字符串或 dict 统一转为 dict"""
    if v is None:
        return None
    if isinstance(v, dict):
        return v
    if isinstance(v, str):
        try:
            return json.loads(v)
        except (json.JSONDecodeError, TypeError):
            return None
    return None


def _parse_json_list(v):
    """将字符串或 list 统一转为 list"""
    if v is None:
        return []
    if isinstance(v, list):
        return v
    if isinstance(v, str):
        try:
            parsed = json.loads(v)
            return parsed if isinstance(parsed, list) else []
        except (json.JSONDecodeError, TypeError):
            return []
    return []


# === SyncSchedule ===

class SyncScheduleCreate(BaseModel):
    enabled: bool = True
    cron_expression: str = "0 */6 * * *"


class SyncScheduleUpdate(BaseModel):
    enabled: bool | None = None
    cron_expression: str | None = None


class SyncScheduleResponse(BaseModel):
    id: int
    region_id: int
    enabled: bool
    cron_expression: str
    next_run_time: datetime | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


# === SyncSnapshot ===

class SyncSnapshotResponse(BaseModel):
    id: int
    region_id: int
    sync_time: datetime
    cluster_count: int
    node_pool_count: int
    node_count: int
    spec_distribution: dict | None = None
    raw_summary: dict | None = None
    created_at: datetime | None = None

    model_config = {"from_attributes": True}

    @field_validator("spec_distribution", "raw_summary", mode="before")
    @classmethod
    def parse_json_fields(cls, v):
        return _parse_json_dict(v)


# === SyncSnapshotNodePool ===

class SyncSnapshotNodePoolResponse(BaseModel):
    id: int
    snapshot_id: int
    node_pool_id: int
    node_pool_name: str
    cluster_name: str
    node_count: int
    spec: str
    business_ids: list[int] = []
    created_at: datetime | None = None

    model_config = {"from_attributes": True}

    @field_validator("business_ids", mode="before")
    @classmethod
    def parse_business_ids(cls, v):
        return _parse_json_list(v)


# === Trend ===

class TrendDataPoint(BaseModel):
    time: str
    value: float


class TrendResponse(BaseModel):
    data: list[TrendDataPoint]
    dimension: str
    filter_info: dict


# === NodePool Aggregate Trend ===

class NodePoolHistoryPoint(BaseModel):
    time: str
    node_count: int


class NodePoolTrendItemSummary(BaseModel):
    node_pool_id: int
    node_pool_name: str
    cluster_name: str
    spec: str = ""
    history: list[NodePoolHistoryPoint]


class NodePoolsTrendResponse(BaseModel):
    time_points: list[str]
    node_pools: list[NodePoolTrendItemSummary]


# === Business Aggregate Trend ===

class BusinessHistoryPoint(BaseModel):
    time: str
    node_count: int


class BusinessTrendSummary(BaseModel):
    business_id: int
    business_name: str
    history: list[BusinessHistoryPoint]


class BusinessesTrendResponse(BaseModel):
    time_points: list[str]
    businesses: list[BusinessTrendSummary]

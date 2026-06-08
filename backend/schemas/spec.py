"""Spec Pydantic Schema"""

from pydantic import BaseModel


class SpecCreate(BaseModel):
    name: str
    cpu_cores: float
    memory_gb: float
    type: str = "CPU"
    card_model: str | None = None
    card_count: int | None = None
    remark: str | None = None


class SpecUpdate(BaseModel):
    name: str | None = None
    cpu_cores: float | None = None
    memory_gb: float | None = None
    type: str | None = None
    card_model: str | None = None
    card_count: int | None = None
    remark: str | None = None


class SpecResponse(BaseModel):
    id: int
    name: str
    cpu_cores: float
    memory_gb: float
    type: str
    card_model: str | None
    card_count: int | None
    remark: str | None

    model_config = {"from_attributes": True}


class SpecRefCheck(BaseModel):
    can_delete: bool
    references: dict[str, int]

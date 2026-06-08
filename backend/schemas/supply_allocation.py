"""供应分配 Pydantic Schema"""

from pydantic import BaseModel


class AllocationItem(BaseModel):
    supply_id: int
    quantity: int
    sub_process_id: int | None = None


class AllocationCreate(BaseModel):
    allocations: list[AllocationItem]


class AllocationResponse(BaseModel):
    id: int
    supply_id: int
    spec: str
    region_name: str
    allocated_quantity: int
    supply_available_quantity: int
    requirement_source: str | None = None

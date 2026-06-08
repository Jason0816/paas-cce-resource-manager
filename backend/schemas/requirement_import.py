"""需求CSV导入 Pydantic Schema"""

from pydantic import BaseModel


class ImportErrorItem(BaseModel):
    row: int
    spec: str
    reason: str

    model_config = {"from_attributes": True}


class ImportResult(BaseModel):
    success_count: int = 0
    fail_count: int = 0
    skip_count: int = 0
    errors: list[ImportErrorItem] = []

    model_config = {"from_attributes": True}

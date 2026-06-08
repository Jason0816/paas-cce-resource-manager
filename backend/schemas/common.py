"""通用Schema"""

from typing import Any
from pydantic import BaseModel


class ApiResponse(BaseModel):
    code: int = 0
    data: Any = None
    message: str = ""


class ImportRequest(BaseModel):
    data_type: str  # "resources" | "businesses" | "requirements"
    format: str     # "json" | "csv"
    content: str


class ImportResult(BaseModel):
    success_count: int
    fail_count: int
    errors: list[str]

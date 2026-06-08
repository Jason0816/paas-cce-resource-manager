"""AuditLog Pydantic Schema"""

from datetime import datetime
from pydantic import BaseModel


class AuditLogResponse(BaseModel):
    id: int
    operation: str
    target_type: str
    target_id: int | None
    detail: str | None
    timestamp: datetime

    model_config = {"from_attributes": True}

"""Node Pydantic Schema"""

from pydantic import BaseModel


class NodeResponse(BaseModel):
    id: int
    name: str
    node_id: str
    spec: str
    status: str
    private_ip: str | None
    node_pool_id: int

    model_config = {"from_attributes": True}

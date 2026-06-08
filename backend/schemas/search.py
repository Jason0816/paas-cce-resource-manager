"""全局搜索 Pydantic Schema"""

from pydantic import BaseModel


class SearchItem(BaseModel):
    id: int
    name: str
    route: str

    model_config = {"from_attributes": True}


class SearchGroup(BaseModel):
    type: str
    label: str
    items: list[SearchItem] = []

    model_config = {"from_attributes": True}

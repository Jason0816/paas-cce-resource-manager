"""节点管理API"""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from database import get_db
from models.node import Node
from schemas.node import NodeResponse
from utils.response import success_response

router = APIRouter(prefix="/api/node-pools", tags=["nodes"])


@router.get("/{node_pool_id}/nodes")
def list_nodes(node_pool_id: int, db: Session = Depends(get_db)):
    nodes = db.query(Node).filter(Node.node_pool_id == node_pool_id).all()
    return success_response([NodeResponse.model_validate(n).model_dump() for n in nodes])

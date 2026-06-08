"""回收站API"""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from database import get_db
from services.trash_service import list_trash, restore, permanent_delete
from utils.response import success_response, error_response

router = APIRouter(prefix="/api/trash", tags=["trash"])


@router.get("")
def get_trash(type: str | None = None, db: Session = Depends(get_db)):
    items = list_trash(db, type)
    return success_response([item.model_dump() for item in items])


@router.post("/{entity_type}/{entity_id}/restore")
def restore_item(entity_type: str, entity_id: int, db: Session = Depends(get_db)):
    if entity_type not in ("business", "sub_process", "requirement"):
        return error_response(-1, "不支持的实体类型")
    ok, err = restore(db, entity_type, entity_id)
    if err:
        return error_response(-1, err)
    return success_response(message="恢复成功")


@router.delete("/{entity_type}/{entity_id}")
def permanent_delete_item(entity_type: str, entity_id: int, db: Session = Depends(get_db)):
    if entity_type not in ("business", "sub_process", "requirement"):
        return error_response(-1, "不支持的实体类型")
    ok, err = permanent_delete(db, entity_type, entity_id)
    if err:
        return error_response(-1, err)
    return success_response(message="永久删除成功")

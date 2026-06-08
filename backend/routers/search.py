"""全局搜索API"""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from database import get_db
from services.search_service import global_search
from utils.response import success_response

router = APIRouter(prefix="/api", tags=["search"])


@router.get("/search")
def search(keyword: str = Query(..., min_length=1), db: Session = Depends(get_db)):
    result = global_search(db, keyword)
    return success_response([g.model_dump() for g in result])

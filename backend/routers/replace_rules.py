"""规格替换规则API"""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from database import get_db
from models.spec_replace_rule import SpecReplaceRule
from schemas.spec import SpecResponse
from utils.response import success_response, error_response
from services.audit_service import log_operation
from pydantic import BaseModel


class ReplaceRuleCreate(BaseModel):
    original_spec: str
    replacement_spec: str
    ratio: float = 1.0
    business_id: int | None = None


class ReplaceRuleUpdate(BaseModel):
    original_spec: str | None = None
    replacement_spec: str | None = None
    ratio: float | None = None
    business_id: int | None = None


class ReplaceRuleResponse(BaseModel):
    id: int
    original_spec: str
    replacement_spec: str
    ratio: float
    business_id: int | None
    model_config = {"from_attributes": True}


router = APIRouter(prefix="/api/spec-replace-rules", tags=["replace_rules"])


@router.get("")
def list_rules(business_id: int | None = Query(None), db: Session = Depends(get_db)):
    query = db.query(SpecReplaceRule)
    if business_id is not None:
        query = query.filter(SpecReplaceRule.business_id == business_id)
    rules = query.all()
    return success_response([ReplaceRuleResponse.model_validate(r).model_dump() for r in rules])


@router.post("")
def create_rule(data: ReplaceRuleCreate, db: Session = Depends(get_db)):
    rule = SpecReplaceRule(
        original_spec=data.original_spec,
        replacement_spec=data.replacement_spec,
        ratio=data.ratio,
        business_id=data.business_id,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)
    log_operation(db, "create", "spec_replace_rule", rule.id, f"创建替换规则: {data.original_spec} -> {data.replacement_spec}")
    return success_response(ReplaceRuleResponse.model_validate(rule).model_dump())


@router.put("/{rule_id}")
def update_rule(rule_id: int, data: ReplaceRuleUpdate, db: Session = Depends(get_db)):
    rule = db.query(SpecReplaceRule).filter(SpecReplaceRule.id == rule_id).first()
    if not rule:
        return error_response(6001, "替换规则不存在")
    if data.original_spec is not None:
        rule.original_spec = data.original_spec
    if data.replacement_spec is not None:
        rule.replacement_spec = data.replacement_spec
    if data.ratio is not None:
        rule.ratio = data.ratio
    if data.business_id is not None:
        rule.business_id = data.business_id
    db.commit()
    db.refresh(rule)
    log_operation(db, "update", "spec_replace_rule", rule.id, f"更新替换规则")
    return success_response(ReplaceRuleResponse.model_validate(rule).model_dump())


@router.delete("/{rule_id}")
def delete_rule(rule_id: int, db: Session = Depends(get_db)):
    rule = db.query(SpecReplaceRule).filter(SpecReplaceRule.id == rule_id).first()
    if not rule:
        return error_response(6001, "替换规则不存在")
    db.delete(rule)
    db.commit()
    log_operation(db, "delete", "spec_replace_rule", rule_id, f"删除替换规则")
    return success_response(message="删除成功")

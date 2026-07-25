"""规格基础库API"""

import re
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from database import get_db
from models.spec import Spec
from models.business_requirement import BusinessRequirement
from models.spec_replace_rule import SpecReplaceRule
from models.supply import Supply
from models.node_pool import NodePool
from schemas.spec import SpecCreate, SpecUpdate, SpecResponse, SpecRefCheck
from utils.response import success_response, error_response
from services.audit_service import log_operation

router = APIRouter(prefix="/api/specs", tags=["specs"])

VALID_TYPES = {"CPU", "GPU", "NPU"}


def parse_hwcloud_spec(name: str) -> dict | None:
    """解析华为云ECS规格名称，返回vcpu和memory_gib，无法解析返回None

    规则：{系列}.{核数标识}.{内存比}
    核数标识：large=2, xlarge=4, 2xlarge=8, 4xlarge=16, 8xlarge=32...
    内存 = vcpu × 内存比
    """
    pattern = r'^([a-z]\w*)\.(\d*xlarge|large)\.(\d+)$'
    m = re.match(pattern, name)
    if not m:
        return None

    core_part = m.group(2)
    mem_ratio = int(m.group(3))

    if core_part == 'large':
        vcpu = 2
    elif core_part == 'xlarge':
        vcpu = 4
    else:
        prefix = int(core_part.replace('xlarge', ''))
        vcpu = prefix * 4

    memory_gib = vcpu * mem_ratio
    return {"vcpu": vcpu, "memory_gib": memory_gib}


@router.get("")
def list_specs(
    search: str | None = Query(None),
    type: str | None = Query(None),
    db: Session = Depends(get_db),
):
    query = db.query(Spec)
    if search:
        query = query.filter(Spec.name.contains(search))
    if type and type in VALID_TYPES:
        query = query.filter(Spec.type == type)
    specs = query.order_by(Spec.id).all()
    return success_response([SpecResponse.model_validate(s).model_dump() for s in specs])


@router.get("/{spec_id}")
def get_spec(spec_id: int, db: Session = Depends(get_db)):
    spec = db.query(Spec).filter(Spec.id == spec_id).first()
    if not spec:
        return error_response(5001, "规格不存在")
    return success_response(SpecResponse.model_validate(spec).model_dump())


@router.get("/{spec_id}/ref-check")
def check_spec_refs(spec_id: int, db: Session = Depends(get_db)):
    spec = db.query(Spec).filter(Spec.id == spec_id).first()
    if not spec:
        return error_response(5001, "规格不存在")
    name = spec.name
    refs: dict[str, int] = {}
    refs["business_requirements"] = db.query(BusinessRequirement).filter(BusinessRequirement.spec == name).count()
    refs["replace_rules_as_original"] = db.query(SpecReplaceRule).filter(SpecReplaceRule.original_spec == name).count()
    refs["replace_rules_as_replacement"] = db.query(SpecReplaceRule).filter(SpecReplaceRule.replacement_spec == name).count()
    refs["supplies"] = db.query(Supply).filter(Supply.spec == name).count()
    total = sum(refs.values())
    return success_response(SpecRefCheck(can_delete=total == 0, references=refs).model_dump())


@router.get("/{spec_id}/usage")
def get_spec_usage(spec_id: int, db: Session = Depends(get_db)):
    spec = db.query(Spec).filter(Spec.id == spec_id).first()
    if not spec:
        return error_response(5001, "规格不存在")
    name = spec.name
    refs: dict[str, int] = {}
    refs["business_requirements"] = db.query(BusinessRequirement).filter(BusinessRequirement.spec == name).count()
    refs["replace_rules_as_original"] = db.query(SpecReplaceRule).filter(SpecReplaceRule.original_spec == name).count()
    refs["replace_rules_as_replacement"] = db.query(SpecReplaceRule).filter(SpecReplaceRule.replacement_spec == name).count()
    refs["supplies"] = db.query(Supply).filter(Supply.spec == name).count()
    node_pool_default_specs = db.query(NodePool).filter(NodePool.custom_default_spec == name, NodePool.is_deleted == False).count()
    total = sum(refs.values()) + node_pool_default_specs
    return success_response({
        "references": refs,
        "node_pool_default_specs": node_pool_default_specs,
        "can_delete": total == 0,
    })


@router.post("")
def create_spec(data: SpecCreate, db: Session = Depends(get_db)):
    if data.type not in VALID_TYPES:
        return error_response(5001, f"类型必须为 {VALID_TYPES} 之一")
    existing = db.query(Spec).filter(Spec.name == data.name).first()
    if existing:
        return error_response(5001, "规格名称重复")
    if data.type in {"GPU", "NPU"}:
        if not data.card_model:
            return error_response(5001, "GPU/NPU规格的卡型号不能为空")
        if data.card_count is None or data.card_count < 1:
            return error_response(5001, "GPU/NPU规格的卡数量必须为正整数")
    if data.type == "CPU":
        data.card_model = None
        data.card_count = None
    spec = Spec(name=data.name, cpu_cores=data.cpu_cores, memory_gb=data.memory_gb, type=data.type, card_model=data.card_model, card_count=data.card_count, remark=data.remark)
    db.add(spec)
    db.commit()
    db.refresh(spec)
    detail_parts = [f"创建规格: {data.name}, 类型: {data.type}"]
    if data.card_model:
        detail_parts.append(f"卡型号: {data.card_model}")
    if data.card_count:
        detail_parts.append(f"卡数量: {data.card_count}")
    log_operation(db, "create", "spec", spec.id, ", ".join(detail_parts))
    return success_response(SpecResponse.model_validate(spec).model_dump())


@router.put("/{spec_id}")
def update_spec(spec_id: int, data: SpecUpdate, db: Session = Depends(get_db)):
    spec = db.query(Spec).filter(Spec.id == spec_id).first()
    if not spec:
        return error_response(5001, "规格不存在")
    if data.type is not None and data.type not in VALID_TYPES:
        return error_response(5001, f"类型必须为 {VALID_TYPES} 之一")
    if data.name is not None:
        existing = db.query(Spec).filter(Spec.name == data.name, Spec.id != spec_id).first()
        if existing:
            return error_response(5001, "规格名称重复")
        spec.name = data.name
    if data.cpu_cores is not None:
        spec.cpu_cores = data.cpu_cores
    if data.memory_gb is not None:
        spec.memory_gb = data.memory_gb
    if data.type is not None:
        spec.type = data.type
    effective_type = data.type if data.type is not None else spec.type
    if effective_type in {"GPU", "NPU"}:
        effective_card_model = data.card_model if data.card_model is not None else spec.card_model
        effective_card_count = data.card_count if data.card_count is not None else spec.card_count
        if not effective_card_model:
            return error_response(5001, "GPU/NPU规格的卡型号不能为空")
        if effective_card_count is None or effective_card_count < 1:
            return error_response(5001, "GPU/NPU规格的卡数量必须为正整数")
        if data.card_model is not None:
            spec.card_model = data.card_model
        if data.card_count is not None:
            spec.card_count = data.card_count
    elif effective_type == "CPU":
        spec.card_model = None
        spec.card_count = None
    else:
        if data.card_model is not None:
            spec.card_model = data.card_model
        if data.card_count is not None:
            spec.card_count = data.card_count
    if data.remark is not None:
        spec.remark = data.remark
    db.commit()
    db.refresh(spec)
    detail_parts = [f"更新规格: {spec.name}"]
    if spec.card_model or spec.card_count:
        detail_parts.append(f"卡型号: {spec.card_model or '无'}, 卡数量: {spec.card_count or '无'}")
    log_operation(db, "update", "spec", spec.id, ", ".join(detail_parts))
    return success_response(SpecResponse.model_validate(spec).model_dump())


@router.delete("/{spec_id}")
def delete_spec(spec_id: int, db: Session = Depends(get_db)):
    spec = db.query(Spec).filter(Spec.id == spec_id).first()
    if not spec:
        return error_response(5001, "规格不存在")
    name = spec.name
    req_count = db.query(BusinessRequirement).filter(BusinessRequirement.spec == name).count()
    rule_count = db.query(SpecReplaceRule).filter(
        (SpecReplaceRule.original_spec == name) | (SpecReplaceRule.replacement_spec == name)
    ).count()
    supply_count = db.query(Supply).filter(Supply.spec == name).count()
    np_default_count = db.query(NodePool).filter(NodePool.custom_default_spec == name, NodePool.is_deleted == False).count()
    if req_count + rule_count + supply_count + np_default_count > 0:
        parts = []
        if req_count > 0:
            parts.append(f"{req_count} 个需求")
        if rule_count > 0:
            parts.append(f"{rule_count} 个替换规则")
        if supply_count > 0:
            parts.append(f"{supply_count} 个供应")
        if np_default_count > 0:
            parts.append(f"{np_default_count} 个节点池默认规格")
        return error_response(5001, f"该规格被 {'、'.join(parts)} 引用，无法删除")
    db.delete(spec)
    db.commit()
    log_operation(db, "delete", "spec", spec_id, f"删除规格: {name}")
    return success_response(message="删除成功")


@router.post("/parse-spec-name")
def parse_spec_name(body: dict | None = None):
    """解析单个规格名称"""
    name = (body or {}).get("name", "")
    if not name:
        return error_response(5001, "请提供规格名称")
    result = parse_hwcloud_spec(name)
    if result is None:
        return success_response({"parsed": False, "name": name})
    return success_response({"parsed": True, "name": name, **result})


@router.post("/auto-parse-all")
def auto_parse_all_specs(db: Session = Depends(get_db)):
    """批量解析所有规格名称，更新cpu_cores和memory_gb（仅更新解析成功且当前值为0的）"""
    specs = db.query(Spec).all()
    updated = []
    for spec in specs:
        result = parse_hwcloud_spec(spec.name)
        if result and (spec.cpu_cores == 0 or spec.memory_gb == 0):
            spec.cpu_cores = result["vcpu"]
            spec.memory_gb = result["memory_gib"]
            updated.append({
                "id": spec.id, "name": spec.name,
                "cpu_cores": result["vcpu"], "memory_gb": result["memory_gib"],
            })
    if updated:
        db.commit()
        log_operation(db, "auto_parse", "spec", None, f"自动解析更新{len(updated)}条规格")
    return success_response({"updated_count": len(updated), "updated": updated})

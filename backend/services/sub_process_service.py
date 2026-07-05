"""子流程管理服务"""

import logging
from sqlalchemy.orm import Session
from models.sub_process import SubProcess
from models.business import Business
from models.business_requirement import BusinessRequirement
from models.node_pool import NodePoolTag
from models.supply_allocation import SupplyAllocation
from services.audit_service import log_operation

logger = logging.getLogger(__name__)


def get_sub_processes(db: Session, business_id: int) -> list[SubProcess]:
    return db.query(SubProcess).filter(SubProcess.business_id == business_id, SubProcess.is_deleted == False).order_by(SubProcess.sort_order, SubProcess.id).all()


def create_sub_process(db: Session, business_id: int, name: str, description: str = "") -> tuple[SubProcess | None, str | None]:
    logger.info("create_sub_process: business_id=%s, name=%s", business_id, name)
    business = db.query(Business).filter(Business.id == business_id, Business.is_deleted == False).first()
    if not business:
        return None, "业务不存在"
    existing = db.query(SubProcess).filter(SubProcess.business_id == business_id, SubProcess.name == name, SubProcess.is_deleted == False).first()
    if existing:
        return None, "同一业务下子流程名称重复"
    max_sp = db.query(SubProcess).filter(SubProcess.business_id == business_id, SubProcess.is_deleted == False).order_by(SubProcess.sort_order.desc()).first()
    next_sort = (max_sp.sort_order + 1) if max_sp else 0
    sp = SubProcess(business_id=business_id, name=name, description=description, sort_order=next_sort)
    db.add(sp)
    db.commit()
    db.refresh(sp)
    log_operation(db, "create", "sub_process", sp.id, f"创建子流程: {business.name}/{name}")
    return sp, None


def update_sub_process(db: Session, sub_process_id: int, name: str | None = None, description: str | None = None) -> tuple[SubProcess | None, str | None]:
    logger.info("update_sub_process: sub_process_id=%s, name=%s", sub_process_id, name)
    sp = db.query(SubProcess).filter(SubProcess.id == sub_process_id, SubProcess.is_deleted == False).first()
    if not sp:
        return None, "子流程不存在"
    if name is not None and name != sp.name:
        existing = db.query(SubProcess).filter(SubProcess.business_id == sp.business_id, SubProcess.name == name, SubProcess.id != sub_process_id, SubProcess.is_deleted == False).first()
        if existing:
            return None, "同一业务下子流程名称重复"
        sp.name = name
    if description is not None:
        sp.description = description
    db.commit()
    db.refresh(sp)
    log_operation(db, "update", "sub_process", sp.id, f"更新子流程: {sp.name}")
    return sp, None


def delete_sub_process(db: Session, sub_process_id: int) -> tuple[bool, str | None]:
    logger.info("delete_sub_process: sub_process_id=%s", sub_process_id)
    sp = db.query(SubProcess).filter(SubProcess.id == sub_process_id, SubProcess.is_deleted == False).first()
    if not sp:
        return False, "子流程不存在"
    req_count = db.query(BusinessRequirement).filter(BusinessRequirement.sub_process_id == sub_process_id).count()
    tag_count = db.query(NodePoolTag).filter(NodePoolTag.sub_process_id == sub_process_id).count()
    alloc_count = db.query(SupplyAllocation).filter(SupplyAllocation.sub_process_id == sub_process_id).count()
    log_operation(db, "delete", "sub_process", sub_process_id, f"删除子流程: {sp.name}, 级联删除需求{req_count}条/标签{tag_count}条/分配{alloc_count}条")
    db.delete(sp)
    db.commit()
    return True, None


def move_sub_process(db: Session, sub_process_id: int, target_business_id: int) -> tuple[SubProcess | None, str | None]:
    logger.info("move_sub_process: sub_process_id=%s, target_business_id=%s", sub_process_id, target_business_id)
    sp = db.query(SubProcess).filter(SubProcess.id == sub_process_id, SubProcess.is_deleted == False).first()
    if not sp:
        return None, "子流程不存在"
    target_biz = db.query(Business).filter(Business.id == target_business_id, Business.is_deleted == False).first()
    if not target_biz:
        return None, "目标业务不存在"
    existing = db.query(SubProcess).filter(SubProcess.business_id == target_business_id, SubProcess.name == sp.name, SubProcess.is_deleted == False).first()
    if existing:
        return None, "目标业务下已存在同名子流程"
    old_biz_id = sp.business_id
    sp.business_id = target_business_id
    db.query(BusinessRequirement).filter(BusinessRequirement.sub_process_id == sub_process_id).update({"business_id": target_business_id})
    db.query(NodePoolTag).filter(NodePoolTag.sub_process_id == sub_process_id).update({"business_id": target_business_id})
    db.query(SupplyAllocation).filter(SupplyAllocation.sub_process_id == sub_process_id).update({"business_id": target_business_id})
    db.commit()
    db.refresh(sp)
    log_operation(db, "move", "sub_process", sp.id, f"移动子流程: {sp.name} 从业务{old_biz_id}到业务{target_business_id}")
    return sp, None


def check_cascade_delete(db: Session, sub_process_id: int) -> dict:
    sp = db.query(SubProcess).filter(SubProcess.id == sub_process_id, SubProcess.is_deleted == False).first()
    if not sp:
        return {"requirement_count": 0, "tag_count": 0, "allocation_count": 0}
    req_count = db.query(BusinessRequirement).filter(BusinessRequirement.sub_process_id == sub_process_id).count()
    tag_count = db.query(NodePoolTag).filter(NodePoolTag.sub_process_id == sub_process_id).count()
    alloc_count = db.query(SupplyAllocation).filter(SupplyAllocation.sub_process_id == sub_process_id).count()
    return {"requirement_count": req_count, "tag_count": tag_count, "allocation_count": alloc_count}


def get_cascade_options(db: Session) -> list[dict]:
    businesses = db.query(Business).filter(Business.is_deleted == False).all()
    result = []
    for biz in businesses:
        children = [{"value": sp.id, "label": sp.name} for sp in biz.sub_processes if not sp.is_deleted]
        result.append({"value": biz.id, "label": biz.name, "children": children})
    return result


def check_tag_ambiguity(db: Session, node_pool_id: int, business_id: int, sub_process_id: int | None) -> str | None:
    if sub_process_id is None:
        conflict = db.query(NodePoolTag).filter(
            NodePoolTag.node_pool_id == node_pool_id,
            NodePoolTag.business_id == business_id,
            NodePoolTag.sub_process_id.isnot(None),
        ).first()
        if conflict:
            return "已有子流程级标签，不可添加业务级标签以避免歧义"
    else:
        conflict = db.query(NodePoolTag).filter(
            NodePoolTag.node_pool_id == node_pool_id,
            NodePoolTag.business_id == business_id,
            NodePoolTag.sub_process_id.is_(None),
        ).first()
        if conflict:
            return "已有业务级标签，不可添加子流程级标签以避免歧义"
    return None

"""排序服务：批量重排序、提升/降级"""

import logging
from sqlalchemy.orm import Session
from models.business import Business
from models.sub_process import SubProcess
from models.business_requirement import BusinessRequirement
from models.node_pool import NodePoolTag
from models.supply_allocation import SupplyAllocation
from schemas.business import ReorderItem, ReorderResult, PromoteResponse, DemoteResponse
from schemas.sub_process import SubProcessCascadeInfo
from services.audit_service import log_operation

logger = logging.getLogger(__name__)


def validate_reorder_items(db: Session, items: list[ReorderItem]) -> str | None:
    if len(items) > 200:
        return "items长度超过200"
    for item in items:
        if item.type not in ("business", "sub_process"):
            return f"无效type: {item.type}"
        if item.type == "business" and item.parent_id is not None:
            return f"业务(id={item.id})的parent_id必须为null"
        if item.type == "business":
            if not db.query(Business).filter(Business.id == item.id, Business.is_deleted == False).first():
                return f"业务(id={item.id})不存在"
        elif item.type == "sub_process":
            sp = db.query(SubProcess).filter(SubProcess.id == item.id, SubProcess.is_deleted == False).first()
            if not sp:
                return f"子流程(id={item.id})不存在"
            if item.parent_id is not None:
                target_biz = db.query(Business).filter(Business.id == item.parent_id, Business.is_deleted == False).first()
                if not target_biz:
                    return f"目标业务(id={item.parent_id})不存在"
                if sp.business_id != item.parent_id:
                    conflict = db.query(SubProcess).filter(
                        SubProcess.business_id == item.parent_id,
                        SubProcess.name == sp.name,
                        SubProcess.id != item.id,
                        SubProcess.is_deleted == False,
                    ).first()
                    if conflict:
                        return f"目标业务(id={item.parent_id})下已存在同名子流程'{sp.name}'"
    return None


def sync_sub_process_relations(db: Session, sub_process_id: int, new_business_id: int) -> dict:
    req_count = db.query(BusinessRequirement).filter(BusinessRequirement.sub_process_id == sub_process_id).update({"business_id": new_business_id})
    tag_count = db.query(NodePoolTag).filter(NodePoolTag.sub_process_id == sub_process_id).update({"business_id": new_business_id})
    alloc_count = db.query(SupplyAllocation).filter(SupplyAllocation.sub_process_id == sub_process_id).update({"business_id": new_business_id})
    return {"requirement_count": req_count, "tag_count": tag_count, "allocation_count": alloc_count}


def batch_reorder(db: Session, items: list[ReorderItem]) -> ReorderResult:
    logger.info("batch_reorder: items_count=%s", len(items))
    updated_count = 0
    reassigned_count = 0
    for item in items:
        if item.type == "business":
            biz = db.query(Business).filter(Business.id == item.id, Business.is_deleted == False).first()
            if biz:
                biz.sort_order = item.sort_order
                updated_count += 1
        elif item.type == "sub_process":
            sp = db.query(SubProcess).filter(SubProcess.id == item.id, SubProcess.is_deleted == False).first()
            if sp:
                sp.sort_order = item.sort_order
                updated_count += 1
                if item.parent_id is not None and sp.business_id != item.parent_id:
                    sync_sub_process_relations(db, sp.id, item.parent_id)
                    sp.business_id = item.parent_id
                    reassigned_count += 1
    db.commit()
    log_operation(db, "reorder", "business", None, f"批量重排序: updated={updated_count}, reassigned={reassigned_count}")
    return ReorderResult(updated_count=updated_count, reassigned_count=reassigned_count)


def promote_sub_process(db: Session, sub_process_id: int) -> tuple[PromoteResponse | None, str | None]:
    logger.info("promote_sub_process: sub_process_id=%s", sub_process_id)
    sp = db.query(SubProcess).filter(SubProcess.id == sub_process_id, SubProcess.is_deleted == False).first()
    if not sp:
        logger.warning("promote_sub_process: sub_process_id=%s not found", sub_process_id)
        return None, "子流程不存在"
    existing_biz = db.query(Business).filter(Business.name == sp.name, Business.is_deleted == False).first()
    if existing_biz:
        logger.warning("promote_sub_process: business name=%s already exists", sp.name)
        return None, f"已存在同名业务'{sp.name}'，提升失败"
    max_sort = db.query(Business).filter(Business.is_deleted == False).order_by(Business.sort_order.desc()).first()
    next_sort = (max_sort.sort_order + 1) if max_sort else 0
    new_biz = Business(name=sp.name, owner="", description=sp.description or "", sort_order=next_sort)
    db.add(new_biz)
    db.flush()
    req_count = db.query(BusinessRequirement).filter(BusinessRequirement.sub_process_id == sp.id).update({"business_id": new_biz.id, "sub_process_id": None})
    tag_count = db.query(NodePoolTag).filter(NodePoolTag.sub_process_id == sp.id).update({"business_id": new_biz.id, "sub_process_id": None})
    alloc_count = db.query(SupplyAllocation).filter(SupplyAllocation.sub_process_id == sp.id).update({"business_id": new_biz.id, "sub_process_id": None})
    db.delete(sp)
    db.commit()
    db.refresh(new_biz)
    log_operation(db, "promote", "sub_process", sub_process_id, f"提升子流程为业务: {new_biz.name}, 迁移需求{req_count}/标签{tag_count}/分配{alloc_count}")
    from schemas.business import BusinessResponse
    return PromoteResponse(
        new_business=BusinessResponse.model_validate(new_biz).model_copy(update={"sub_processes": []}),
        migrated_counts=SubProcessCascadeInfo(requirement_count=req_count, tag_count=tag_count, allocation_count=alloc_count),
    ), None


def demote_business(db: Session, business_id: int, target_business_id: int) -> tuple[DemoteResponse | None, str | None]:
    logger.info("demote_business: business_id=%s, target_business_id=%s", business_id, target_business_id)
    biz = db.query(Business).filter(Business.id == business_id, Business.is_deleted == False).first()
    if not biz:
        logger.warning("demote_business: business_id=%s not found", business_id)
        return None, "业务不存在"
    target_biz = db.query(Business).filter(Business.id == target_business_id, Business.is_deleted == False).first()
    if not target_biz:
        logger.warning("demote_business: target_business_id=%s not found", target_business_id)
        return None, "目标业务不存在"
    sp_count = db.query(SubProcess).filter(SubProcess.business_id == business_id, SubProcess.is_deleted == False).count()
    if sp_count > 0:
        logger.warning("demote_business: business_id=%s has %s sub_processes, cannot demote", business_id, sp_count)
        return None, f"该业务下存在{sp_count}个子流程，无法降级"
    conflict = db.query(SubProcess).filter(SubProcess.business_id == target_business_id, SubProcess.name == biz.name, SubProcess.is_deleted == False).first()
    if conflict:
        logger.warning("demote_business: target business already has sub_process name=%s", biz.name)
        return None, f"目标业务下已存在同名子流程'{biz.name}'"
    max_sp_sort = db.query(SubProcess).filter(SubProcess.business_id == target_business_id, SubProcess.is_deleted == False).order_by(SubProcess.sort_order.desc()).first()
    next_sp_sort = (max_sp_sort.sort_order + 1) if max_sp_sort else 0
    new_sp = SubProcess(business_id=target_business_id, name=biz.name, description=biz.description or "", sort_order=next_sp_sort)
    db.add(new_sp)
    db.flush()
    req_count = db.query(BusinessRequirement).filter(BusinessRequirement.business_id == business_id, BusinessRequirement.sub_process_id.is_(None)).update({"business_id": target_business_id, "sub_process_id": new_sp.id})
    tag_count = db.query(NodePoolTag).filter(NodePoolTag.business_id == business_id, NodePoolTag.sub_process_id.is_(None)).update({"business_id": target_business_id, "sub_process_id": new_sp.id})
    alloc_count = db.query(SupplyAllocation).filter(SupplyAllocation.business_id == business_id, SupplyAllocation.sub_process_id.is_(None)).update({"business_id": target_business_id, "sub_process_id": new_sp.id})
    db.delete(biz)
    db.commit()
    db.refresh(new_sp)
    log_operation(db, "demote", "business", business_id, f"降级业务为子流程: {new_sp.name}, 迁移需求{req_count}/标签{tag_count}/分配{alloc_count}")
    from schemas.sub_process import SubProcessResponse
    return DemoteResponse(
        new_sub_process=SubProcessResponse.model_validate(new_sp),
        migrated_counts=SubProcessCascadeInfo(requirement_count=req_count, tag_count=tag_count, allocation_count=alloc_count),
    ), None

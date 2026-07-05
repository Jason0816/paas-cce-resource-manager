"""回收站服务：软删除/恢复/永久删除"""

import logging
from datetime import datetime
from sqlalchemy.orm import Session
from models.business import Business
from models.sub_process import SubProcess
from models.business_requirement import BusinessRequirement
from schemas.trash import TrashItem
from services.audit_service import log_operation

logger = logging.getLogger(__name__)


def soft_delete_business(db: Session, business_id: int) -> tuple[bool, str | None]:
    logger.info("soft_delete_business: business_id=%s", business_id)
    biz = db.query(Business).filter(Business.id == business_id, Business.is_deleted == False).first()
    if not biz:
        logger.warning("soft_delete_business: business_id=%s not found or already deleted", business_id)
        return False, "业务不存在或已删除"
    now = datetime.now()
    biz.is_deleted = True
    biz.deleted_at = now
    for sp in db.query(SubProcess).filter(SubProcess.business_id == business_id, SubProcess.is_deleted == False).all():
        sp.is_deleted = True
        sp.deleted_at = now
    for req in db.query(BusinessRequirement).filter(BusinessRequirement.business_id == business_id, BusinessRequirement.is_deleted == False).all():
        req.is_deleted = True
        req.deleted_at = now
    db.commit()
    log_operation(db, "soft_delete", "business", business_id, f"软删除业务: {biz.name}")
    return True, None


def soft_delete_sub_process(db: Session, sub_process_id: int) -> tuple[bool, str | None]:
    logger.info("soft_delete_sub_process: sub_process_id=%s", sub_process_id)
    sp = db.query(SubProcess).filter(SubProcess.id == sub_process_id, SubProcess.is_deleted == False).first()
    if not sp:
        logger.warning("soft_delete_sub_process: sub_process_id=%s not found or already deleted", sub_process_id)
        return False, "子流程不存在或已删除"
    now = datetime.now()
    sp.is_deleted = True
    sp.deleted_at = now
    for req in db.query(BusinessRequirement).filter(BusinessRequirement.sub_process_id == sub_process_id, BusinessRequirement.is_deleted == False).all():
        req.is_deleted = True
        req.deleted_at = now
    db.commit()
    log_operation(db, "soft_delete", "sub_process", sub_process_id, f"软删除子流程: {sp.name}")
    return True, None


def soft_delete_requirement(db: Session, req_id: int) -> tuple[bool, str | None]:
    logger.info("soft_delete_requirement: req_id=%s", req_id)
    req = db.query(BusinessRequirement).filter(BusinessRequirement.id == req_id, BusinessRequirement.is_deleted == False).first()
    if not req:
        logger.warning("soft_delete_requirement: req_id=%s not found or already deleted", req_id)
        return False, "需求条目不存在或已删除"
    now = datetime.now()
    req.is_deleted = True
    req.deleted_at = now
    db.commit()
    log_operation(db, "soft_delete", "business_requirement", req_id, f"软删除需求: {req.spec} x{req.quantity}")
    return True, None


def list_trash(db: Session, entity_type: str | None = None) -> list[TrashItem]:
    items: list[TrashItem] = []

    if entity_type is None or entity_type == "business":
        for biz in db.query(Business).filter(Business.is_deleted == True).order_by(Business.deleted_at.desc()).all():
            sp_count = db.query(SubProcess).filter(SubProcess.business_id == biz.id, SubProcess.is_deleted == True).count()
            req_count = db.query(BusinessRequirement).filter(BusinessRequirement.business_id == biz.id, BusinessRequirement.is_deleted == True).count()
            cascade = f"子流程{sp_count}条, 需求{req_count}条" if (sp_count or req_count) else None
            items.append(TrashItem(id=biz.id, entity_type="business", name=biz.name, deleted_at=biz.deleted_at, cascade_info=cascade))

    if entity_type is None or entity_type == "sub_process":
        for sp in db.query(SubProcess).filter(SubProcess.is_deleted == True).order_by(SubProcess.deleted_at.desc()).all():
            biz = db.query(Business).filter(Business.id == sp.business_id).first()
            req_count = db.query(BusinessRequirement).filter(BusinessRequirement.sub_process_id == sp.id, BusinessRequirement.is_deleted == True).count()
            cascade = f"需求{req_count}条" if req_count else None
            items.append(TrashItem(id=sp.id, entity_type="sub_process", name=sp.name, parent_name=biz.name if biz else None, deleted_at=sp.deleted_at, cascade_info=cascade))

    if entity_type is None or entity_type == "requirement":
        for req in db.query(BusinessRequirement).filter(BusinessRequirement.is_deleted == True).order_by(BusinessRequirement.deleted_at.desc()).all():
            biz = db.query(Business).filter(Business.id == req.business_id).first()
            items.append(TrashItem(id=req.id, entity_type="requirement", name=f"{req.spec} x{req.quantity}", parent_name=biz.name if biz else None, deleted_at=req.deleted_at))

    return items


def restore(db: Session, entity_type: str, entity_id: int) -> tuple[bool, str | None]:
    logger.info("restore: entity_type=%s, entity_id=%s", entity_type, entity_id)
    if entity_type == "business":
        biz = db.query(Business).filter(Business.id == entity_id, Business.is_deleted == True).first()
        if not biz:
            return False, "业务不存在或未处于删除状态"
        biz.is_deleted = False
        biz.deleted_at = None
        for sp in db.query(SubProcess).filter(SubProcess.business_id == entity_id, SubProcess.is_deleted == True).all():
            sp.is_deleted = False
            sp.deleted_at = None
        for req in db.query(BusinessRequirement).filter(BusinessRequirement.business_id == entity_id, BusinessRequirement.is_deleted == True).all():
            req.is_deleted = False
            req.deleted_at = None
        db.commit()
        log_operation(db, "restore", "business", entity_id, f"恢复业务: {biz.name}")
        return True, None

    elif entity_type == "sub_process":
        sp = db.query(SubProcess).filter(SubProcess.id == entity_id, SubProcess.is_deleted == True).first()
        if not sp:
            return False, "子流程不存在或未处于删除状态"
        parent_biz = db.query(Business).filter(Business.id == sp.business_id, Business.is_deleted == False).first()
        if not parent_biz:
            return False, "所属业务已被删除，请先恢复业务"
        sp.is_deleted = False
        sp.deleted_at = None
        for req in db.query(BusinessRequirement).filter(BusinessRequirement.sub_process_id == entity_id, BusinessRequirement.is_deleted == True).all():
            parent_biz_check = db.query(Business).filter(Business.id == req.business_id, Business.is_deleted == False).first()
            if parent_biz_check:
                req.is_deleted = False
                req.deleted_at = None
        db.commit()
        log_operation(db, "restore", "sub_process", entity_id, f"恢复子流程: {sp.name}")
        return True, None

    elif entity_type == "requirement":
        req = db.query(BusinessRequirement).filter(BusinessRequirement.id == entity_id, BusinessRequirement.is_deleted == True).first()
        if not req:
            return False, "需求条目不存在或未处于删除状态"
        parent_biz = db.query(Business).filter(Business.id == req.business_id, Business.is_deleted == False).first()
        if not parent_biz:
            return False, "所属业务已被删除，请先恢复业务"
        if req.sub_process_id is not None:
            parent_sp = db.query(SubProcess).filter(SubProcess.id == req.sub_process_id, SubProcess.is_deleted == False).first()
            if not parent_sp:
                return False, "所属子流程已被删除，请先恢复子流程"
        req.is_deleted = False
        req.deleted_at = None
        db.commit()
        log_operation(db, "restore", "business_requirement", entity_id, f"恢复需求: {req.spec} x{req.quantity}")
        return True, None

    return False, "不支持的实体类型"


def permanent_delete(db: Session, entity_type: str, entity_id: int) -> tuple[bool, str | None]:
    logger.info("permanent_delete: entity_type=%s, entity_id=%s", entity_type, entity_id)
    if entity_type == "business":
        biz = db.query(Business).filter(Business.id == entity_id, Business.is_deleted == True).first()
        if not biz:
            return False, "业务不存在或未被软删除"
        name = biz.name
        db.query(BusinessRequirement).filter(BusinessRequirement.business_id == entity_id, BusinessRequirement.is_deleted == True).delete(synchronize_session=False)
        db.query(SubProcess).filter(SubProcess.business_id == entity_id, SubProcess.is_deleted == True).delete(synchronize_session=False)
        db.delete(biz)
        db.commit()
        log_operation(db, "permanent_delete", "business", entity_id, f"永久删除业务: {name}")
        return True, None

    elif entity_type == "sub_process":
        sp = db.query(SubProcess).filter(SubProcess.id == entity_id, SubProcess.is_deleted == True).first()
        if not sp:
            return False, "子流程不存在或未被软删除"
        name = sp.name
        db.query(BusinessRequirement).filter(BusinessRequirement.sub_process_id == entity_id, BusinessRequirement.is_deleted == True).delete(synchronize_session=False)
        db.delete(sp)
        db.commit()
        log_operation(db, "permanent_delete", "sub_process", entity_id, f"永久删除子流程: {name}")
        return True, None

    elif entity_type == "requirement":
        req = db.query(BusinessRequirement).filter(BusinessRequirement.id == entity_id, BusinessRequirement.is_deleted == True).first()
        if not req:
            return False, "需求条目不存在或未被软删除"
        db.delete(req)
        db.commit()
        log_operation(db, "permanent_delete", "business_requirement", entity_id, f"永久删除需求: {req.spec} x{req.quantity}")
        return True, None

    return False, "不支持的实体类型"

"""需求CSV导入服务"""

import logging
import csv
import io
from sqlalchemy.orm import Session
from models.business import Business
from models.business_requirement import BusinessRequirement
from models.spec import Spec
from schemas.requirement_import import ImportErrorItem, ImportResult
from services.audit_service import log_operation

logger = logging.getLogger(__name__)

MAX_ROWS = 500


def download_template() -> str:
    return "spec,quantity\n"


def import_requirements(db: Session, business_id: int, file_content: bytes, sub_process_id: int | None = None) -> ImportResult:
    logger.info("import_requirements: business_id=%s, sub_process_id=%s", business_id, sub_process_id)
    biz = db.query(Business).filter(Business.id == business_id, Business.is_deleted == False).first()
    if not biz:
        return ImportResult(fail_count=1, errors=[ImportErrorItem(row=0, spec="", reason="业务不存在")])

    if sub_process_id is not None:
        from models.sub_process import SubProcess
        sp = db.query(SubProcess).filter(SubProcess.id == sub_process_id, SubProcess.business_id == business_id, SubProcess.is_deleted == False).first()
        if not sp:
            return ImportResult(fail_count=1, errors=[ImportErrorItem(row=0, spec="", reason="子流程不存在或不属于该业务")])

    try:
        text = file_content.decode("utf-8")
    except UnicodeDecodeError:
        try:
            text = file_content.decode("gbk")
        except UnicodeDecodeError:
            logger.warning("import_requirements: unsupported file encoding for business_id=%s", business_id)
            return ImportResult(fail_count=1, errors=[ImportErrorItem(row=0, spec="", reason="文件编码不支持，请使用UTF-8编码")])

    reader = csv.reader(io.StringIO(text))
    rows = list(reader)

    if not rows:
        return ImportResult(fail_count=1, errors=[ImportErrorItem(row=0, spec="", reason="文件为空")])

    header = [h.strip().lower() for h in rows[0]]
    if "spec" not in header or "quantity" not in header:
        return ImportResult(fail_count=1, errors=[ImportErrorItem(row=0, spec="", reason="表头必须包含spec和quantity列")])

    spec_idx = header.index("spec")
    qty_idx = header.index("quantity")

    data_rows = rows[1:]
    if len(data_rows) > MAX_ROWS:
        return ImportResult(fail_count=1, errors=[ImportErrorItem(row=0, spec="", reason=f"行数超过上限{MAX_ROWS}")])

    valid_specs = {s.name for s in db.query(Spec).all()}
    existing_reqs = {(r.spec, r.sub_process_id) for r in db.query(BusinessRequirement).filter(BusinessRequirement.business_id == business_id, BusinessRequirement.is_deleted == False).all()}

    success_count = 0
    fail_count = 0
    skip_count = 0
    errors: list[ImportErrorItem] = []
    to_add: list[BusinessRequirement] = []

    for i, row in enumerate(data_rows, start=2):
        if len(row) <= max(spec_idx, qty_idx):
            fail_count += 1
            errors.append(ImportErrorItem(row=i, spec="", reason="列数不足"))
            continue

        spec_name = row[spec_idx].strip()
        qty_str = row[qty_idx].strip()

        if not spec_name:
            fail_count += 1
            errors.append(ImportErrorItem(row=i, spec="", reason="规格名不能为空"))
            continue

        if valid_specs and spec_name not in valid_specs:
            fail_count += 1
            errors.append(ImportErrorItem(row=i, spec=spec_name, reason="规格不存在"))
            continue

        try:
            quantity = int(qty_str)
            if quantity <= 0:
                raise ValueError
        except (ValueError, TypeError):
            fail_count += 1
            errors.append(ImportErrorItem(row=i, spec=spec_name, reason="数量必须为正整数"))
            continue

        key = (spec_name, sub_process_id)
        if key in existing_reqs:
            skip_count += 1
            continue

        req = BusinessRequirement(business_id=business_id, spec=spec_name, quantity=quantity, sub_process_id=sub_process_id)
        to_add.append(req)
        existing_reqs.add(key)
        success_count += 1

    for req in to_add:
        db.add(req)

    if to_add:
        db.commit()
        log_operation(db, "batch_import", "business_requirement", business_id, f"CSV导入需求{success_count}条到业务{biz.name}")

    return ImportResult(success_count=success_count, fail_count=fail_count, skip_count=skip_count, errors=errors)

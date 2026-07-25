"""数据导入导出服务"""

import logging
import base64
import json
import csv
import io
import re
from io import BytesIO

import openpyxl
from sqlalchemy.orm import Session
from models.region import Region
from models.cluster import Cluster
from models.node_pool import NodePool
from models.node import Node
from models.business import Business
from models.business_requirement import BusinessRequirement
from models.spec import Spec
from models.spec_replace_rule import SpecReplaceRule
from models.supply import Supply
from models.supply_allocation import SupplyAllocation
from models.production_resource_rate import ProductionResourceRate
from schemas.common import ImportResult

logger = logging.getLogger(__name__)


def import_data(db: Session, data_type: str, format: str, content: str, mode: str = "append") -> ImportResult:
    logger.info("import_data: data_type=%s, format=%s, mode=%s", data_type, format, mode)
    success_count = 0
    fail_count = 0
    errors: list[str] = []

    try:
        if format == "json":
            data = json.loads(content)
        elif format == "csv":
            data = _parse_csv(content)
        elif format == "xlsx":
            raw = re.sub(r'^data:[^;]+;base64,', '', content)
            data = _parse_xlsx(base64.b64decode(raw))
        else:
            return ImportResult(success_count=0, fail_count=0, errors=["不支持的格式"])

        if not isinstance(data, list):
            data = [data]

        if data_type == "all":
            data_type = _detect_data_type(data)
            if not data_type:
                return ImportResult(success_count=0, fail_count=0, errors=["无法自动检测数据类型，请在导入时手动选择"])
        handler = _IMPORT_HANDLERS.get(data_type)
        if not handler:
            return ImportResult(success_count=0, fail_count=0, errors=["不支持的数据类型"])

        for item in data:
            try:
                handler(db, item)
                success_count += 1
            except Exception as e:
                fail_count += 1
                errors.append(str(e))
                logger.error("import_data: failed to import item: %s", str(e), exc_info=True)

        db.commit()
    except json.JSONDecodeError:
        logger.warning("import_data: JSON format error")
        return ImportResult(success_count=0, fail_count=0, errors=["JSON格式错误"])
    except Exception as e:
        logger.error("import_data: %s", str(e), exc_info=True)
        return ImportResult(success_count=0, fail_count=0, errors=[str(e)])

    return ImportResult(success_count=success_count, fail_count=fail_count, errors=errors)


def export_data(db: Session, data_type: str, format: str, modules: str | None = None) -> str | bytes:
    logger.info("export_data: data_type=%s, format=%s, modules=%s", data_type, format, modules)
    if data_type == "all" or modules:
        data = _export_all(db, modules)
    else:
        exporter = _EXPORT_HANDLERS.get(data_type)
        if not exporter:
            return ""
        data = exporter(db)

    if not data:
        return ""

    if format == "json":
        return json.dumps(data, ensure_ascii=False, indent=2, default=str)
    elif format == "csv":
        return _to_csv(data)
    elif format == "xlsx":
        return _to_xlsx(data)
    return ""


def _export_all(db: Session, modules: str | None = None) -> dict:
    mod_list = [m.strip() for m in modules.split(",")] if modules else ["specs", "businesses", "supplies", "resources", "regions"]
    result: dict = {}
    if "specs" in mod_list:
        result["specs"] = _export_specs(db)
        result["spec_replace_rules"] = _export_replace_rules(db)
    if "businesses" in mod_list:
        result["businesses"] = _export_businesses(db)
        result["requirements"] = _export_requirements(db)
        result["production_rates"] = _export_production_rates(db)
    if "supplies" in mod_list:
        result["supplies"] = _export_supplies(db)
        result["supply_allocations"] = _export_allocations(db)
    if "resources" in mod_list:
        result["resources"] = _export_resources(db)
    if "regions" in mod_list:
        result["regions"] = _export_regions(db)
    return result


def _export_specs(db: Session) -> list[dict]:
    return [{"id": s.id, "name": s.name, "cpu_cores": s.cpu_cores, "memory_gb": s.memory_gb, "type": s.type, "remark": s.remark} for s in db.query(Spec).all()]


def _export_replace_rules(db: Session) -> list[dict]:
    return [{"id": r.id, "original_spec": r.original_spec, "replacement_spec": r.replacement_spec, "ratio": r.ratio, "business_id": r.business_id} for r in db.query(SpecReplaceRule).all()]


def _export_businesses(db: Session) -> list[dict]:
    return [{"id": b.id, "name": b.name, "owner": b.owner, "description": b.description, "sort_order": b.sort_order} for b in db.query(Business).all()]


def _export_requirements(db: Session) -> list[dict]:
    return [{"id": r.id, "business_id": r.business_id, "spec": r.spec, "quantity": r.quantity, "sub_process_id": r.sub_process_id, "target_date": str(r.target_date) if r.target_date else None, "source": r.source} for r in db.query(BusinessRequirement).all()]


def _export_production_rates(db: Session) -> list[dict]:
    return [{"id": p.id, "business_id": p.business_id, "spec": p.spec, "output_per_unit_per_day": p.output_per_unit_per_day, "unit_type": p.unit_type, "remark": p.remark} for p in db.query(ProductionResourceRate).all()]


def _export_supplies(db: Session) -> list[dict]:
    return [{"id": s.id, "region_id": s.region_id, "spec": s.spec, "available_quantity": s.available_quantity, "supply_date": str(s.supply_date) if s.supply_date else None} for s in db.query(Supply).all()]


def _export_allocations(db: Session) -> list[dict]:
    return [{"id": a.id, "business_id": a.business_id, "supply_id": a.supply_id, "allocated_quantity": a.allocated_quantity, "sub_process_id": a.sub_process_id, "requirement_source": a.requirement_source} for a in db.query(SupplyAllocation).all()]


def _export_resources(db: Session) -> list[dict]:
    result = []
    for p in db.query(NodePool).filter(NodePool.is_deleted == False).all():
        result.append({"type": "node_pool", "id": p.id, "name": p.name, "node_pool_id": p.node_pool_id, "spec": p.spec, "custom_default_spec": p.custom_default_spec, "current_count": p.current_count, "desired_count": p.desired_count, "cluster_id": p.cluster_id})
    for n in db.query(Node).all():
        result.append({"type": "node", "id": n.id, "name": n.name, "node_id": n.node_id, "spec": n.spec, "status": n.status, "private_ip": n.private_ip, "node_pool_id": n.node_pool_id})
    for c in db.query(Cluster).filter(Cluster.is_deleted == False).all():
        result.append({"type": "cluster", "id": c.id, "name": c.name, "cluster_id": c.cluster_id, "status": c.status, "region_id": c.region_id})
    return result


def _export_regions(db: Session) -> list[dict]:
    return [{"id": r.id, "name": r.name, "region_id": r.region_id, "description": r.description} for r in db.query(Region).all()]


_EXPORT_HANDLERS = {
    "specs": _export_specs,
    "businesses": _export_businesses,
    "requirements": _export_requirements,
    "supplies": _export_supplies,
    "resources": _export_resources,
    "regions": _export_regions,
}


def _parse_csv(content: str) -> list[dict]:
    content = content.lstrip("﻿")  # 去除 UTF-8 BOM
    reader = csv.DictReader(io.StringIO(content))
    return list(reader)


def _to_csv(data) -> str:
    if isinstance(data, dict):
        parts = []
        for key, items in data.items():
            if isinstance(items, list) and items:
                output = io.StringIO()
                all_keys = list(items[0].keys())
                for item in items[1:]:
                    for k in item.keys():
                        if k not in all_keys:
                            all_keys.append(k)
                writer = csv.DictWriter(output, fieldnames=all_keys, extrasaction="ignore")
                writer.writeheader()
                writer.writerows(items)
                parts.append(f"# {key}\n{output.getvalue()}")
        return "\n".join(parts)
    if not data:
        return ""
    output = io.StringIO()
    all_keys = list(data[0].keys())
    for item in data[1:]:
        for k in item.keys():
            if k not in all_keys:
                all_keys.append(k)
    writer = csv.DictWriter(output, fieldnames=all_keys, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(data)
    return output.getvalue()


def _to_xlsx(data) -> bytes:
    """将数据转换为 Excel (.xlsx) 二进制内容，dict 的每个 key 为一个 Sheet"""
    wb = openpyxl.Workbook()
    wb.remove(wb.active)

    if isinstance(data, dict):
        for sheet_name, items in data.items():
            if not isinstance(items, list) or not items:
                continue
            ws = wb.create_sheet(title=str(sheet_name)[:31])
            _write_xlsx_sheet(ws, items)
    elif isinstance(data, list):
        ws = wb.create_sheet(title="数据")
        _write_xlsx_sheet(ws, data)

    output = BytesIO()
    wb.save(output)
    output.seek(0)
    return output.getvalue()


def _write_xlsx_sheet(ws, items: list[dict]):
    if not items:
        return
    headers = list(items[0].keys())
    ws.append(headers)
    for item in items:
        ws.append([item.get(h, "") for h in headers])


def _parse_xlsx(content_bytes: bytes) -> list[dict]:
    """从 Excel (.xlsx) 二进制内容解析数据，返回第一个 Sheet 的行列表"""
    wb = openpyxl.load_workbook(BytesIO(content_bytes))
    ws = wb.active
    rows = list(ws.iter_rows(values_only=True))
    if not rows:
        wb.close()
        return []
    headers = [str(h) if h is not None else f"col_{i}" for i, h in enumerate(rows[0])]
    result = []
    for row in rows[1:]:
        if all(v is None for v in row):
            continue
        item = {}
        for i, h in enumerate(headers):
            val = row[i] if i < len(row) else ""
            item[h] = val if val is not None else ""
        result.append(item)
    wb.close()
    return result


def _import_resource(db: Session, item: dict):
    res_type = item.get("type", "region")
    if res_type == "region":
        db.add(Region(name=item["name"], region_id=item["region_id"], description=item.get("description", "")))
    elif res_type == "cluster":
        db.add(Cluster(name=item["name"], cluster_id=item["cluster_id"], status=item.get("status", "Available"), region_id=int(item["region_id"])))
    elif res_type == "node_pool":
        db.add(NodePool(name=item["name"], node_pool_id=item["node_pool_id"], spec=item["spec"], current_count=int(item.get("current_count", 0)), desired_count=int(item.get("desired_count", 0)), cluster_id=int(item["cluster_id"]), custom_default_spec=item.get("custom_default_spec")))
    elif res_type == "node":
        db.add(Node(name=item["name"], node_id=item["node_id"], spec=item["spec"], status=item.get("status", "Running"), private_ip=item.get("private_ip"), node_pool_id=int(item["node_pool_id"])))


def _import_business(db: Session, item: dict):
    db.add(Business(name=item["name"], owner=item.get("owner", ""), description=item.get("description", "")))


def _import_requirement(db: Session, item: dict):
    from datetime import date as date_type
    td = None
    if item.get("target_date"):
        try:
            td = date_type.fromisoformat(item["target_date"])
        except ValueError:
            td = date_type.today()
    db.add(BusinessRequirement(business_id=int(item["business_id"]), spec=item["spec"], quantity=int(item["quantity"]), target_date=td or date_type.today(), source=item.get("source", "manual")))


def _import_spec(db: Session, item: dict):
    db.add(Spec(name=item["name"], cpu_cores=float(item.get("cpu_cores", 0)), memory_gb=float(item.get("memory_gb", 0)), type=item.get("type", ""), remark=item.get("remark")))


def _import_supply(db: Session, item: dict):
    from datetime import date as date_type
    sd = None
    if item.get("supply_date"):
        try:
            sd = date_type.fromisoformat(item["supply_date"])
        except ValueError:
            sd = date_type.today()
    db.add(Supply(region_id=int(item["region_id"]), spec=item["spec"], available_quantity=int(item.get("available_quantity", 0)), supply_date=sd or date_type.today()))


def _detect_data_type(data: list[dict]) -> str | None:
    """根据数据列名/字段自动检测数据类型"""
    if not data:
        return None
    keys = set(data[0].keys())

    # specs: name + cpu_cores/memory_gb 等规格字段
    if {"name", "cpu_cores"} <= keys:
        return "specs"

    # resources: 含 type 字段，值为 region/cluster/node_pool/node
    if "type" in keys:
        type_val = str(data[0].get("type", "")).lower()
        if type_val in ("region", "cluster", "node_pool", "node"):
            return "resources"

    # requirements: business_id + spec + quantity
    if {"business_id", "spec", "quantity"} <= keys:
        return "requirements"

    # supplies: region_id + spec + available_quantity
    if {"region_id", "spec", "available_quantity"} <= keys:
        return "supplies"

    # businesses: name + owner (无 cpu_cores)
    if {"name", "owner"} <= keys and "cpu_cores" not in keys:
        return "businesses"

    # regions: name + region_id (无 cpu_cores, 无 owner)
    if {"name", "region_id"} <= keys and "cpu_cores" not in keys and "owner" not in keys:
        return "regions"

    return None


_IMPORT_HANDLERS = {
    "resources": _import_resource,
    "businesses": _import_business,
    "requirements": _import_requirement,
    "specs": _import_spec,
    "supplies": _import_supply,
}

"""数据导入导出API"""

import csv
import io
import json
import openpyxl
from collections import defaultdict
from datetime import date

from fastapi import APIRouter, Depends, Query, UploadFile, File
from fastapi.responses import Response
from sqlalchemy.orm import Session
from database import get_db
from schemas.common import ImportRequest
from services.import_export_service import import_data, export_data
from services.audit_service import log_operation
from utils.response import success_response, error_response
from models.spec import Spec
from models.supply import Supply
from models.node_pool import NodePool, NodePoolTag
from models.business import Business
from models.business_requirement import BusinessRequirement
from models.sub_process import SubProcess
from models.cluster import Cluster
from models.region import Region

router = APIRouter(prefix="/api", tags=["import_export"])


@router.post("/import")
def import_api(data: ImportRequest, db: Session = Depends(get_db)):
    mode = getattr(data, 'mode', 'append')
    result = import_data(db, data.data_type, data.format, data.content, mode)
    log_operation(db, "import", "data", None, f"导入{data.data_type}: 成功{result.success_count}, 失败{result.fail_count}")
    return success_response(result.model_dump())


@router.post("/import/preview")
def import_preview(data: ImportRequest):
    try:
        if data.format == "json":
            content = data.content.lstrip("﻿")
            if not content.strip():
                return error_response(-1, "内容为空，无法预览")
            parsed = json.loads(content)
            return success_response({"data": parsed, "count": len(parsed) if isinstance(parsed, list) else 1})
        elif data.format == "csv":
            from services.import_export_service import _parse_csv
            content = data.content.lstrip("﻿")
            parsed = _parse_csv(content)
            return success_response({"data": parsed[:10], "count": len(parsed)})
        elif data.format == "xlsx":
            from services.import_export_service import _parse_xlsx
            import base64 as b64
            import re as re_mod
            raw = re_mod.sub(r'^data:[^;]+;base64,', '', data.content)
            parsed = _parse_xlsx(b64.b64decode(raw))
            return success_response({"data": parsed[:10], "count": len(parsed)})
        return error_response(-1, "不支持的格式")
    except json.JSONDecodeError as e:
        return error_response(-1, f"JSON解析失败: {e.msg} (行{e.lineno}列{e.colno})")
    except Exception as e:
        return error_response(-1, f"预览失败: {str(e)}")


@router.post("/import/diff")
def import_diff(data: ImportRequest, db: Session = Depends(get_db)):
    """导入差异对比：分析导入数据与现有数据的差异"""
    try:
        if data.format == "json":
            parsed = json.loads(data.content)
        elif data.format == "csv":
            from services.import_export_service import _parse_csv
            parsed = _parse_csv(data.content)
        else:
            return error_response(-1, "不支持的格式")

        if not isinstance(parsed, list):
            parsed = [parsed]

        new_items = []
        changed_items = []
        unchanged_items = []

        if data.data_type == "specs":
            existing = {s.name: s for s in db.query(Spec).all()}
            for item in parsed:
                name = item.get("name", "")
                if not name:
                    continue
                if name in existing:
                    existing_spec = existing[name]
                    changes = {}
                    for field in ["cpu_cores", "memory_gb", "type", "card_model", "card_count"]:
                        old_val = getattr(existing_spec, field, None)
                        new_val = item.get(field)
                        if new_val is not None and str(old_val) != str(new_val):
                            changes[field] = {"old": old_val, "new": new_val}
                    if changes:
                        changed_items.append({"name": name, "changes": changes})
                    else:
                        unchanged_items.append({"name": name})
                else:
                    new_items.append({"name": name, "data": item})

        elif data.data_type == "supplies":
            existing_supply_keys = set()
            for s in db.query(Supply).all():
                existing_supply_keys.add((s.region_id, s.spec, str(s.supply_date)))
            for item in parsed:
                key = (item.get("region_id"), item.get("spec"), str(item.get("supply_date", "")))
                if key in existing_supply_keys:
                    unchanged_items.append(item)
                else:
                    new_items.append(item)

        else:
            # 其他类型只标记为新增
            new_items = [{"data": item} for item in parsed]

        return success_response({
            "total": len(parsed),
            "new_count": len(new_items),
            "changed_count": len(changed_items),
            "unchanged_count": len(unchanged_items),
            "new_items": new_items,
            "changed_items": changed_items,
            "unchanged_items": unchanged_items,
        })
    except Exception as e:
        return error_response(-1, f"差异分析失败: {str(e)}")


@router.get("/export")
def export_api(
    data_type: str = Query("all"),
    format: str = Query("json"),
    modules: str = Query(None),
    db: Session = Depends(get_db),
):
    content = export_data(db, data_type, format, modules)
    if not content:
        return error_response(-1, "导出失败，无数据或不支持的类型")

    if format == "xlsx":
        modules_str = (modules or data_type).replace(",", "_")
        # 确保数据已转为字节（与资源需求汇总的xlsx生成保持一致的返回模式）
        if isinstance(content, str):
            content = content.encode("utf-8")
        output = io.BytesIO(content)
        output.seek(0)
        safe_name = f"cce_export_{modules_str}.xlsx"
        resp = Response(
            content=output.getvalue(),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f'attachment; filename="{safe_name}"; filename*=UTF-8\'\'{safe_name}'},
        )
        return resp

    try:
        parsed = json.loads(content)
        return success_response(parsed)
    except Exception:
        return success_response(content)


@router.get("/export/resource-demand-summary")
def export_resource_demand_summary(
    format: str = Query("csv", description="文件格式: csv 或 xlsx"),
    db: Session = Depends(get_db),
):
    """导出资源与需求汇总：按业务、集群、节点池维度汇总已打标资源的分配情况及月度需求"""
    # 1. 查询所有已打标资源
    tags = db.query(NodePoolTag).all()
    if not tags:
        return error_response(-1, "没有已打标的资源数据")

    # 2. 查询所有手动需求（source='manual'，未删除）
    all_reqs = db.query(BusinessRequirement).filter(
        BusinessRequirement.source == "manual",
        BusinessRequirement.is_deleted == False,
    ).all()

    # 3. 按业务和月份汇总需求
    biz_month_reqs: dict[int, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    all_months: set[str] = set()
    for req in all_reqs:
        month_key = req.target_date.strftime("%Y-%m")
        biz_month_reqs[req.business_id][month_key] += req.quantity
        all_months.add(month_key)

    sorted_months = sorted(all_months)

    # 4. 构建每行的数据
    rows = []
    for tag in tags:
        np = db.query(NodePool).filter(NodePool.id == tag.node_pool_id).first()
        if not np:
            continue
        cluster = db.query(Cluster).filter(Cluster.id == np.cluster_id).first()
        region = db.query(Region).filter(Region.id == cluster.region_id).first() if cluster else None
        biz = db.query(Business).filter(Business.id == tag.business_id).first()
        if not biz:
            continue

        # 确定业务名称
        business_name = biz.name
        if tag.sub_process_id:
            sp = db.query(SubProcess).filter(SubProcess.id == tag.sub_process_id).first()
            if sp:
                business_name = f"{biz.name} - {sp.name}"

        # 确定规格：custom_default_spec → 最大数量规格 → spec
        if np.custom_default_spec:
            spec = np.custom_default_spec
        else:
            specs_list = np.get_specs()
            if specs_list:
                spec = max(specs_list, key=lambda x: x.get("count", 0)).get("spec", np.spec)
            else:
                spec = np.spec

        # 节点数量
        node_count = np.current_count if np.current_count > 0 else np.desired_count

        row = {
            "业务名称": business_name,
            "负责人": biz.owner or "",
            "集群": cluster.name if cluster else "",
            "区域": region.name if region else "",
            "节点池": np.name,
            "节点规格": spec,
            "节点数量": node_count,
        }

        # 月度需求列
        biz_reqs = biz_month_reqs.get(tag.business_id, {})
        for month in sorted_months:
            month_label = f"{month[:4]}年{month[5:]}月"
            row[month_label] = biz_reqs.get(month, 0)

        rows.append(row)

    # 5. 审计日志
    log_operation(db, "export", "resource_demand_summary", None, f"导出资源与需求汇总: {len(rows)}条记录, {len(sorted_months)}个月份")

    # 6. 构建列顺序
    fixed_columns = ["业务名称", "负责人", "集群", "区域", "节点池", "节点规格", "节点数量"]
    month_columns = [f"{m[:4]}年{m[5:]}月" for m in sorted_months]
    all_columns = fixed_columns + month_columns

    # 7. 输出Excel
    if format == "xlsx":
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "资源与需求汇总"
        ws.append(all_columns)
        for row in rows:
            ws.append([row.get(c, "") for c in all_columns])
        # 调整列宽
        for i, col in enumerate(all_columns, 1):
            ws.column_dimensions[openpyxl.utils.get_column_letter(i)].width = max(12, len(col) * 2.5)
        output = io.BytesIO()
        wb.save(output)
        output.seek(0)
        return Response(
            content=output.getvalue(),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={
                "Content-Disposition": f'attachment; filename="resource_demand_summary_{date.today().isoformat()}.xlsx"; filename*=UTF-8\'\'resource_demand_summary_{date.today().isoformat()}.xlsx',
            },
        )

    # 8. 输出CSV
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=all_columns, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)

    csv_content = output.getvalue()
    output.close()

    return Response(
        content=("﻿" + csv_content).encode("utf-8-sig"),
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="resource_demand_summary_{date.today().isoformat()}.csv"; filename*=UTF-8\'\'resource_demand_summary_{date.today().isoformat()}.csv',
        },
    )


# 模板定义：列名 + 示例行数据
_TEMPLATES = {
    "specs": {
        "columns": ["name", "cpu_cores", "memory_gb", "type", "remark"],
        "samples": [
            ["c7.xlarge.2", "4", "8", "CPU", "标准计算规格"],
            ["g5.2xlarge.4", "8", "32", "GPU", "GPU推理规格"],
            ["snt9b2", "24", "48", "NPU", "NPU推理规格"],
        ],
    },
    "businesses": {
        "columns": ["name", "owner", "description"],
        "samples": [
            ["语音识别", "张三", "语音识别业务线"],
            ["图像处理", "李四", ""],
        ],
    },
    "requirements": {
        "columns": ["business_id", "spec", "quantity", "sub_process_id", "target_date", "source"],
        "samples": [
            ["1", "c7.xlarge.2", "10", "", "2026-06-01", "manual"],
            ["1", "g5.2xlarge.4", "5", "2", "2026-07-01", "manual"],
        ],
    },
    "supplies": {
        "columns": ["region_id", "spec", "available_quantity", "supply_date"],
        "samples": [
            ["1", "c7.xlarge.2", "100", "2026-06-01"],
            ["2", "g5.2xlarge.4", "50", "2026-07-15"],
        ],
    },
    "resources": {
        "columns": ["type", "name", "region_id", "cluster_id", "node_pool_id", "spec", "current_count", "desired_count", "status", "private_ip", "description"],
        "samples": [
            ["region", "华东", "cn-east-1", "", "", "", "", "", "", "", "华东区域"],
            ["cluster", "生产集群-01", "1", "cls-prod-01", "", "", "", "", "Available", "", ""],
            ["node_pool", "默认节点池-01", "", "1", "np-default-01", "c7.xlarge.2", "10", "15", "", "", ""],
            ["node", "node-001", "", "1", "1", "c7.xlarge.2", "", "", "Running", "10.0.0.1", ""],
        ],
    },
    "regions": {
        "columns": ["name", "region_id", "description"],
        "samples": [
            ["华东", "cn-east-1", "华东区域"],
            ["华南", "cn-south-1", ""],
        ],
    },
}


@router.get("/export/template")
def download_template(
    type: str = Query(..., description="模板类型: specs/businesses/requirements/supplies/resources/regions"),
    format: str = Query("csv", description="文件格式: csv 或 xlsx"),
):
    """下载导入模板（CSV 或 Excel）"""
    if type not in _TEMPLATES:
        return error_response(-1, f"不支持的模板类型: {type}，可选值: {', '.join(_TEMPLATES.keys())}")

    tpl = _TEMPLATES[type]

    if format == "xlsx":
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = f"导入模板_{type}"
        ws.append(tpl["columns"])
        for row in tpl["samples"]:
            ws.append(row)
        output = io.BytesIO()
        wb.save(output)
        output.seek(0)
        return Response(
            content=output.getvalue(),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={
                "Content-Disposition": f'attachment; filename="import_template_{type}.xlsx"; filename*=UTF-8\'\'import_template_{type}.xlsx',
            },
        )

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(tpl["columns"])
    for row in tpl["samples"]:
        writer.writerow(row)

    csv_content = output.getvalue()
    output.close()

    return Response(
        content=("﻿" + csv_content).encode("utf-8-sig"),
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="import_template_{type}.csv"; filename*=UTF-8\'\'import_template_{type}.csv',
        },
    )

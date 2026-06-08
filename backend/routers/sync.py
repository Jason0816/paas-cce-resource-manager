"""华为云CCE数据同步API"""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from database import get_db
from models.region import Region
from utils.response import success_response, error_response
from services.hw_cloud_sync import sync_all_regions, sync_region_resources
from services.audit_service import log_operation
from config import HUAWEI_AK, HUAWEI_SK

router = APIRouter(prefix="/api/sync", tags=["sync"])


@router.post("")
def trigger_sync(db: Session = Depends(get_db)):
    """触发华为云CCE数据同步（手动触发，不自动轮询）"""
    if not HUAWEI_AK or not HUAWEI_SK:
        return error_response(2001, "华为云AK/SK未配置，请在config.py或环境变量HUAWEI_AK/HUAWEI_SK中设置")
    try:
        result = sync_all_regions(db)
        return success_response(result)
    except ValueError as e:
        return error_response(2002, str(e))
    except Exception as e:
        return error_response(2003, f"同步失败: {str(e)}")


@router.post("/region/{region_id}")
def trigger_region_sync(region_id: int, db: Session = Depends(get_db)):
    """触发单个Region的CCE数据同步"""
    if not HUAWEI_AK or not HUAWEI_SK:
        return error_response(2001, "华为云AK/SK未配置")
    region = db.query(Region).filter(Region.id == region_id).first()
    if not region:
        return error_response(2004, "区域不存在")
    try:
        stats = sync_region_resources(db, region.region_id, region.id)
        log_operation(db, "sync", "region", region.id,
                      f"同步Region {region.region_id}: {stats['clusters']}集群, {stats['node_pools']}节点池, {stats['nodes']}节点")
        db.commit()
        return success_response({
            "region_id": region.region_id,
            "region_name": region.name,
            "status": "success",
            **stats,
        })
    except Exception as e:
        return error_response(2003, f"同步失败: {str(e)}")


@router.get("/status")
def sync_status():
    """获取同步配置状态（AK/SK是否已配置）"""
    return success_response({
        "ak_configured": bool(HUAWEI_AK),
        "sk_configured": bool(HUAWEI_SK),
        "ready": bool(HUAWEI_AK and HUAWEI_SK),
    })

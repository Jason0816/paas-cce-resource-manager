"""华为云CCE数据同步服务

通过华为云SDK从CCE获取真实的集群、节点池、节点数据，写入本地数据库。
仅在用户主动点击"同步"时调用，不会频繁访问API。
"""

import logging
from datetime import datetime
from sqlalchemy.orm import Session
from models.region import Region
from models.cluster import Cluster
from models.node_pool import NodePool
from models.spec import Spec
from services.audit_service import log_operation
from config import HUAWEI_AK, HUAWEI_SK, HUAWEI_PROJECT_ID, SYNC_REGIONS

logger = logging.getLogger(__name__)


def _build_cce_client(region_id: str):
    """构建CCE客户端"""
    from huaweicloudsdkcore.auth.credentials import BasicCredentials
    from huaweicloudsdkcore.http.http_config import HttpConfig
    from huaweicloudsdkcce.v3.region.cce_region import CceRegion
    from huaweicloudsdkcce.v3 import CceClient

    credentials = BasicCredentials(ak=HUAWEI_AK, sk=HUAWEI_SK)
    if HUAWEI_PROJECT_ID:
        credentials.project_id = HUAWEI_PROJECT_ID

    http_config = HttpConfig(ignore_ssl_verification=True)

    # 根据region_id映射华为云Region
    region_map = {
        "cn-north-1": CceRegion.CN_NORTH_1,
        "cn-north-4": CceRegion.CN_NORTH_4,
        "cn-east-2": CceRegion.CN_EAST_2,
        "cn-east-3": CceRegion.CN_EAST_3,
        "cn-east-5": CceRegion.CN_EAST_5,
        "cn-south-1": CceRegion.CN_SOUTH_1,
        "cn-south-2": CceRegion.CN_SOUTH_2,
        "cn-south-4": CceRegion.CN_SOUTH_4,
        "cn-southwest-2": CceRegion.CN_SOUTHWEST_2,
        "ap-southeast-1": CceRegion.AP_SOUTHEAST_1,
        "ap-southeast-2": CceRegion.AP_SOUTHEAST_2,
        "ap-southeast-3": CceRegion.AP_SOUTHEAST_3,
        "af-south-1": CceRegion.AF_SOUTH_1,
        "sa-brazil-1": CceRegion.SA_BRAZIL_1,
        "la-north-2": CceRegion.LA_NORTH_2,
        "la-south-2": CceRegion.LA_SOUTH_2,
        "tr-west-1": CceRegion.TR_WEST_1,
    }
    # 动态添加可能存在的region
    for attr_name in ["ME_EAST_1", "EU_WEST_0", "CN_NORTH_9", "CN_EAST_4"]:
        if hasattr(CceRegion, attr_name):
            key = attr_name.lower().replace("_", "-")
            region_map[key] = getattr(CceRegion, attr_name)

    region = region_map.get(region_id)
    if region is None:
        client = CceClient.new_builder().with_credentials(credentials).with_endpoint(
            f"https://cce.{region_id}.myhuaweicloud.com"
        ).with_http_config(http_config).build()
    else:
        client = CceClient.new_builder().with_credentials(credentials).with_region(region).with_http_config(http_config).build()

    return client


def _list_clusters(client):
    """列出CCE集群"""
    from huaweicloudsdkcce.v3 import ListClustersRequest

    req = ListClustersRequest()
    resp = client.list_clusters(req)
    return resp.items or []


def _list_node_pools(client, cluster_id: str):
    """列出集群下所有节点池（包含default + advanceStatus）"""
    from huaweicloudsdkcce.v3 import ListNodePoolsRequest

    try:
        req = ListNodePoolsRequest(
            cluster_id=cluster_id,
            show_default_node_pool=True,
            advance_status=True,
        )
        resp = client.list_node_pools(req)
    except TypeError:
        req = ListNodePoolsRequest(
            cluster_id=cluster_id,
            show_default_node_pool=True,
        )
        resp = client.list_node_pools(req)
    return resp.items or []


def _compute_specs_from_pool(pool_obj) -> list[dict]:
    """从节点池对象计算各规格的节点数量

    基于extensionScaleGroups和scaleGroupStatuses，
    不依赖ListNodes API。

    Returns:
        按count降序排列的规格明细列表: [{"spec": str, "count": int}, ...]
    """
    spec_obj = getattr(pool_obj, 'spec', None)
    status_obj = getattr(pool_obj, 'status', None)

    uid_to_flavor: dict[str, str] = {}
    all_flavors: list[str] = []
    seen_flavors: set[str] = set()

    if spec_obj:
        ext_groups = getattr(spec_obj, 'extension_scale_groups', None)
        if not ext_groups:
            ext_groups = getattr(spec_obj, 'extensionScaleGroups', None)

        if ext_groups and isinstance(ext_groups, list):
            for group in ext_groups:
                g_meta = getattr(group, 'metadata', None)
                g_uid = getattr(g_meta, 'uid', '') if g_meta else ''
                g_spec = getattr(group, 'spec', None)
                g_flavor = getattr(g_spec, 'flavor', None) if g_spec else None

                if g_flavor and isinstance(g_flavor, str) and g_flavor.strip():
                    flavor = g_flavor.strip()
                    uid_to_flavor[g_uid] = flavor
                    if flavor not in seen_flavors:
                        seen_flavors.add(flavor)
                        all_flavors.append(flavor)

    flavor_counts: dict[str, int] = {f: 0 for f in all_flavors}

    if status_obj:
        sg_statuses = getattr(status_obj, 'scale_group_statuses', None)
        if not sg_statuses:
            sg_statuses = getattr(status_obj, 'scaleGroupStatuses', None)

        if sg_statuses and isinstance(sg_statuses, list):
            for sg in sg_statuses:
                sg_uid = getattr(sg, 'uid', '')
                flavor = uid_to_flavor.get(sg_uid)
                if not flavor:
                    continue

                active_count = getattr(sg, 'active_node_count', None)
                if active_count is None:
                    active_count = getattr(sg, 'activeNodeCount', 0)
                if active_count is None:
                    active_count = 0

                if active_count == 0:
                    existing = getattr(sg, 'existing_node_count', None)
                    if not existing:
                        existing = getattr(sg, 'existingNodeCount', None)
                    if existing:
                        total = getattr(existing, 'total', 0)
                        if total and total > 0:
                            active_count = total

                flavor_counts[flavor] = flavor_counts.get(flavor, 0) + active_count

    if spec_obj:
        node_template = getattr(spec_obj, 'node_template', None)
        if not node_template:
            node_template = getattr(spec_obj, 'nodeTemplate', None)
        if node_template:
            tm_flavor = getattr(node_template, 'flavor', None)
            if tm_flavor and isinstance(tm_flavor, str) and tm_flavor.strip():
                tm_flavor = tm_flavor.strip()
                if tm_flavor not in seen_flavors:
                    flavor_counts[tm_flavor] = 0
                    all_flavors.append(tm_flavor)
                    seen_flavors.add(tm_flavor)

    if not all_flavors:
        if spec_obj:
            node_template = getattr(spec_obj, 'node_template', None)
            if not node_template:
                node_template = getattr(spec_obj, 'nodeTemplate', None)
            if node_template:
                tm_flavor = getattr(node_template, 'flavor', None)
                if tm_flavor and isinstance(tm_flavor, str) and tm_flavor.strip():
                    current_node = _safe_get(pool_obj, "status", "current_node", default=0)
                    return [{"spec": tm_flavor.strip(), "count": int(current_node) if current_node else 0}]
        return []

    valid_specs = [
        {"spec": s, "count": c}
        for s, c in flavor_counts.items()
        if s and s != "unknown"
    ]
    valid_specs.sort(key=lambda x: -x["count"])

    return valid_specs


def _determine_default_spec(specs_list: list[dict]) -> str:
    """根据规格明细列表确定默认规格

    Returns:
        默认规格名称，若无有效规格返回空字符串
    """
    valid = [s for s in specs_list if s.get("spec") and s["spec"] != "unknown"]
    if not valid:
        return ""
    with_count = [s for s in valid if s.get("count", 0) > 0]
    if with_count:
        return max(with_count, key=lambda x: x["count"])["spec"]
    return valid[0]["spec"]


def _ensure_spec(db: Session, spec_name: str):
    """确保规格存在于规格基础库，不存在则创建（CPU/内存设为0，后续可手动补充）"""
    existing = db.query(Spec).filter(Spec.name == spec_name).first()
    if not existing:
        spec = Spec(name=spec_name, cpu_cores=0, memory_gb=0, type="CPU")
        db.add(spec)
        db.flush()
    return spec_name


def _extract_flavor_from_obj(obj) -> str:
    """从SDK对象中尽可能提取flavor规格名称

    多策略尝试：
    1. spec.flavor
    2. spec.nodeTemplate.flavor（节点池）
    3. metadata.annotations 中的各种flavor key
    4. metadata.labels 中的flavor key
    5. 将对象to_dict()后递归搜索含flavor的字段
    """
    # 策略1: spec.flavor
    spec_obj = _safe_get(obj, "spec", default=None)
    if spec_obj:
        flavor = getattr(spec_obj, 'flavor', None)
        if flavor and isinstance(flavor, str) and flavor.strip():
            return flavor.strip()

    # 策略2: spec.nodeTemplate.flavor
    if spec_obj:
        node_template = getattr(spec_obj, 'node_template', None)
        if node_template:
            flavor = getattr(node_template, 'flavor', None)
            if flavor and isinstance(flavor, str) and flavor.strip():
                return flavor.strip()

    # 策略2.5: spec.extensionScaleGroups[].spec.flavor (CPU型节点池flavor在此)
    if spec_obj:
        ext_groups = getattr(spec_obj, 'extension_scale_groups', None)
        if not ext_groups:
            ext_groups = getattr(spec_obj, 'extensionScaleGroups', None)
        if ext_groups and isinstance(ext_groups, list):
            for group in ext_groups:
                g_spec = getattr(group, 'spec', None)
                if g_spec:
                    g_flavor = getattr(g_spec, 'flavor', None)
                    if g_flavor and isinstance(g_flavor, str) and g_flavor.strip():
                        return g_flavor.strip()

    # 策略3: metadata.annotations / labels
    meta = _safe_get(obj, "metadata", default=None)
    if meta:
        for attr_name in ('annotations', 'labels'):
            data = getattr(meta, attr_name, None)
            if data and isinstance(data, dict):
                for key in ('cce.cloud.com/flavor', 'kubernetes.io/flavor',
                            'node.kubernetes.io/instance-type', 'flavor',
                            'cce.cloud.com/node-flavor'):
                    val = data.get(key)
                    if val and isinstance(val, str) and val.strip():
                        return val.strip()

    # 策略3.5: status.nodeFlavor / status.flavor
    status_obj = _safe_get(obj, "status", default=None)
    if status_obj:
        for attr_name in ('node_flavor', 'nodeFlavor', 'flavor'):
            val = getattr(status_obj, attr_name, None)
            if val and isinstance(val, str) and val.strip():
                return val.strip()

    # 策略4: to_dict() 递归搜索
    try:
        d = obj.to_dict() if hasattr(obj, 'to_dict') else {}
        flavor = _search_flavor_in_dict(d)
        if flavor:
            return flavor
    except Exception:
        pass

    return ""


def _extract_all_flavors_from_pool(pool_obj) -> list[str]:
    """从节点池的extensionScaleGroups中提取所有不同的flavor规格名称

    Returns:
        去重后的flavor列表（按首次出现顺序）
    """
    spec_obj = getattr(pool_obj, 'spec', None)
    if not spec_obj:
        return []
    ext_groups = getattr(spec_obj, 'extension_scale_groups', None)
    if not ext_groups:
        ext_groups = getattr(spec_obj, 'extensionScaleGroups', None)
    if not ext_groups or not isinstance(ext_groups, list):
        return []
    seen = set()
    result = []
    for group in ext_groups:
        g_spec = getattr(group, 'spec', None)
        if g_spec:
            g_flavor = getattr(g_spec, 'flavor', None)
            if g_flavor and isinstance(g_flavor, str) and g_flavor.strip() and g_flavor.strip() not in seen:
                seen.add(g_flavor.strip())
                result.append(g_flavor.strip())
    return result


def _search_flavor_in_dict(d: dict, depth: int = 0) -> str:
    """在字典中递归搜索flavor相关字段"""
    if depth > 5 or not isinstance(d, dict):
        return ""
    # 直接查找
    for key in ('flavor', 'nodeFlavor', 'instance_type', 'instanceType'):
        val = d.get(key)
        if val and isinstance(val, str) and val.strip() and val.strip() != "unknown":
            return val.strip()
    # 在annotations/labels中查找
    for key in ('annotations', 'labels'):
        sub = d.get(key)
        if isinstance(sub, dict):
            for fk in ('cce.cloud.com/flavor', 'kubernetes.io/flavor',
                       'node.kubernetes.io/instance-type', 'flavor',
                       'cce.cloud.com/node-flavor'):
                val = sub.get(fk)
                if val and isinstance(val, str) and val.strip() and val.strip() != "unknown":
                    return val.strip()
    # 递归子字典
    for v in d.values():
        if isinstance(v, dict):
            result = _search_flavor_in_dict(v, depth + 1)
            if result:
                return result
    return ""


def _safe_get(obj, *attrs, default=""):
    """安全获取嵌套属性"""
    current = obj
    for attr in attrs:
        if current is None:
            return default
        current = getattr(current, attr, None)
    return current if current is not None else default


def sync_region_resources(db: Session, region_id: str, region_db_id: int) -> dict:
    """同步单个Region下的CCE资源

    Args:
        db: 数据库会话
        region_id: 华为云Region ID（如 cn-north-4）
        region_db_id: 本地数据库中Region记录的ID

    Returns:
        同步结果统计
    """
    logger.info("sync_region_resources: region_id=%s, region_db_id=%s", region_id, region_db_id)
    client = _build_cce_client(region_id)

    stats = {"clusters": 0, "node_pools": 0, "nodes": 0}

    clusters = _list_clusters(client)
    remote_cluster_ids = set()

    for cluster_obj in clusters:
        cluster_uid = _safe_get(cluster_obj, "metadata", "uid")
        if not cluster_uid:
            continue
        remote_cluster_ids.add(cluster_uid)

        cluster_name = _safe_get(cluster_obj, "metadata", "alias") or _safe_get(cluster_obj, "metadata", "name")
        cluster_status = _safe_get(cluster_obj, "status", "phase", default="Unknown")
        cluster_created = None
        creation_ts = _safe_get(cluster_obj, "metadata", "creation_timestamp")
        if creation_ts:
            try:
                cluster_created = datetime.fromisoformat(
                    creation_ts.replace("Z", "+00:00")
                )
            except Exception:
                cluster_created = None

        existing_cluster = db.query(Cluster).filter(
            Cluster.cluster_id == cluster_uid, Cluster.region_id == region_db_id
        ).first()

        if existing_cluster:
            existing_cluster.name = cluster_name
            existing_cluster.status = cluster_status
            if cluster_created:
                existing_cluster.created_at = cluster_created
            # 若之前被标记为删除，重新激活
            if existing_cluster.is_deleted:
                existing_cluster.is_deleted = False
                existing_cluster.deleted_at = None
            cluster_db_id = existing_cluster.id
        else:
            new_cluster = Cluster(
                name=cluster_name,
                cluster_id=cluster_uid,
                status=cluster_status,
                created_at=cluster_created,
                region_id=region_db_id,
            )
            db.add(new_cluster)
            db.flush()
            cluster_db_id = new_cluster.id

        stats["clusters"] += 1

        node_pools = _list_node_pools(client, cluster_uid)
        remote_pool_ids = set()

        for pool_obj in node_pools:
            pool_uid = _safe_get(pool_obj, "metadata", "uid")
            if not pool_uid:
                continue
            remote_pool_ids.add(pool_uid)

            pool_name = _safe_get(pool_obj, "metadata", "name")

            specs_list = _compute_specs_from_pool(pool_obj)

            default_spec = _determine_default_spec(specs_list)
            spec_name = default_spec or _extract_flavor_from_obj(pool_obj)
            if not spec_name:
                spec_name = "unknown"

            _ensure_spec(db, spec_name)
            for s in specs_list:
                _ensure_spec(db, s["spec"])

            current_count = _safe_get(pool_obj, "status", "current_node", default=0)
            desired_count = _safe_get(pool_obj, "spec", "initial_node_count", default=0)

            existing_pool = db.query(NodePool).filter(
                NodePool.node_pool_id == pool_uid, NodePool.cluster_id == cluster_db_id
            ).first()

            if existing_pool:
                existing_pool.name = pool_name
                existing_pool.spec = spec_name
                existing_pool.current_count = int(current_count) if current_count else 0
                existing_pool.desired_count = int(desired_count) if desired_count else 0
                existing_pool.set_specs(specs_list)
                existing_pool.default_spec = default_spec
                # 若之前被标记为删除，重新激活
                if existing_pool.is_deleted:
                    existing_pool.is_deleted = False
                    existing_pool.deleted_at = None
                pool_db_id = existing_pool.id
            else:
                new_pool = NodePool(
                    name=pool_name,
                    node_pool_id=pool_uid,
                    spec=spec_name,
                    current_count=int(current_count) if current_count else 0,
                    desired_count=int(desired_count) if desired_count else 0,
                    cluster_id=cluster_db_id,
                    default_spec=default_spec,
                    custom_default_spec="",
                )
                new_pool.set_specs(specs_list)
                db.add(new_pool)
                db.flush()
                pool_db_id = new_pool.id

            stats["node_pools"] += 1

        if remote_pool_ids:
            pools_to_remove = db.query(NodePool).filter(
                NodePool.cluster_id == cluster_db_id,
                ~NodePool.node_pool_id.in_(remote_pool_ids),
                NodePool.is_deleted == False,
            ).all()
            now = datetime.now()
            for p in pools_to_remove:
                p.is_deleted = True
                p.deleted_at = now

    if remote_cluster_ids:
        clusters_to_remove = db.query(Cluster).filter(
            Cluster.region_id == region_db_id,
            ~Cluster.cluster_id.in_(remote_cluster_ids),
            Cluster.is_deleted == False,
        ).all()
        now = datetime.now()
        for c in clusters_to_remove:
            c.is_deleted = True
            c.deleted_at = now

    db.flush()
    return stats


def sync_all_regions(db: Session) -> dict:
    """同步所有已配置Region的CCE资源

    Returns:
        总同步结果统计
    """
    logger.info("sync_all_regions: starting sync for all regions")
    if not HUAWEI_AK or not HUAWEI_SK:
        raise ValueError("华为云AK/SK未配置，请在config.py或环境变量HUAWEI_AK/HUAWEI_SK中设置")

    # 获取需要同步的Region列表
    if SYNC_REGIONS:
        regions = db.query(Region).filter(Region.region_id.in_(SYNC_REGIONS)).all()
    else:
        regions = db.query(Region).all()

    if not regions:
        raise ValueError("没有可同步的Region，请先在区域管理中添加Region")

    total_stats = {"regions": 0, "clusters": 0, "node_pools": 0, "nodes": 0, "details": []}

    for region in regions:
        try:
            stats = sync_region_resources(db, region.region_id, region.id)
            total_stats["regions"] += 1
            total_stats["clusters"] += stats["clusters"]
            total_stats["node_pools"] += stats["node_pools"]
            total_stats["nodes"] += stats["nodes"]
            total_stats["details"].append({
                "region_id": region.region_id,
                "region_name": region.name,
                "status": "success",
                **stats,
            })
            log_operation(db, "sync", "region", region.id,
                          f"同步Region {region.region_id}: {stats['clusters']}集群, {stats['node_pools']}节点池, {stats['nodes']}节点")
        except Exception as e:
            logger.error("sync_all_regions: failed to sync region %s: %s", region.region_id, str(e), exc_info=True)
            total_stats["details"].append({
                "region_id": region.region_id,
                "region_name": region.name,
                "status": "error",
                "error": str(e),
            })
            log_operation(db, "sync", "region", region.id,
                          f"同步Region {region.region_id}失败: {str(e)}")

    db.commit()
    return total_stats

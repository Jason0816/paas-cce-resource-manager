"""定时同步调度服务

使用 APScheduler BackgroundScheduler 管理各 Region 的定时同步任务。
同步完成后自动生成 SyncSnapshot 和 SyncSnapshotNodePool 记录。
"""

import logging
from datetime import datetime
from zoneinfo import ZoneInfo
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.jobstores.base import JobLookupError

from database import SessionLocal, transaction
from models.sync_schedule import SyncSchedule
from models.sync_snapshot import SyncSnapshot, SyncSnapshotNodePool
from models.region import Region
from models.cluster import Cluster
from models.node_pool import NodePool, NodePoolTag
from services.hw_cloud_sync import sync_region_resources
from services.audit_service import log_operation

logger = logging.getLogger(__name__)

CST = ZoneInfo("Asia/Shanghai")
scheduler = BackgroundScheduler(timezone="Asia/Shanghai")
_scheduler_initialized = False


def _generate_node_pool_snapshots(db, snapshot: SyncSnapshot, region_db_id: int, node_pools: list | None = None):
    """为指定 Region 下所有 NodePool 生成 SyncSnapshotNodePool 明细记录。

    若调用方已查询过 node_pools，可通过参数传入以避免重复查询并确保数据一致性。
    """
    if node_pools is None:
        cluster_ids = [
            c.id for c in db.query(Cluster).filter(Cluster.region_id == region_db_id, Cluster.is_deleted == False).all()
        ]
        if not cluster_ids:
            logger.warning(f"[Snapshot] Region {region_db_id}: 无活跃集群，跳过节点池快照明细")
            return
        node_pools = db.query(NodePool).filter(NodePool.cluster_id.in_(cluster_ids), NodePool.is_deleted == False).all()

    count = 0
    for pool in node_pools:
        # 获取该节点池关联的 business_ids
        tags = db.query(NodePoolTag).filter(NodePoolTag.node_pool_id == pool.id).all()
        biz_ids = list({t.business_id for t in tags})

        # 确定 spec: custom_default_spec > default_spec > spec
        effective_spec = (
            (pool.custom_default_spec and pool.custom_default_spec.strip())
            or (pool.default_spec and pool.default_spec.strip())
            or pool.spec
            or ""
        )

        # 节点数: current_count or desired_count
        node_cnt = pool.current_count if pool.current_count else (pool.desired_count or 0)

        cluster_name = ""
        if pool.cluster:
            cluster_name = pool.cluster.name or ""

        detail = SyncSnapshotNodePool(
            snapshot_id=snapshot.id,
            node_pool_id=pool.id,
            node_pool_name=pool.name or "",
            cluster_name=cluster_name,
            node_count=node_cnt,
            spec=effective_spec,
        )
        detail.set_business_ids(biz_ids)
        db.add(detail)
        count += 1

    logger.info(f"[Snapshot] Region {region_db_id}: 已生成 {count} 个节点池快照明细 (snapshot_id={snapshot.id})")


def _generate_snapshot(db, region_db_id: int, raw_stats: dict | None = None) -> SyncSnapshot:
    """为指定 Region 生成一条同步快照（区域级 + 节点池级明细）

    统计该 Region 当前的 cluster / node_pool / node 数量以及规格分布,
    并为每个节点池生成 SyncSnapshotNodePool 记录。
    """
    region = db.query(Region).filter(Region.id == region_db_id).first()
    if not region:
        return None

    cluster_count = db.query(Cluster).filter(Cluster.region_id == region_db_id, Cluster.is_deleted == False).count()

    cluster_ids = [
        c.id for c in db.query(Cluster).filter(Cluster.region_id == region_db_id, Cluster.is_deleted == False).all()
    ]
    node_pools = (
        db.query(NodePool).filter(NodePool.cluster_id.in_(cluster_ids), NodePool.is_deleted == False).all()
        if cluster_ids
        else []
    )
    node_pool_count = len(node_pools)

    total_nodes = 0
    spec_dist: dict[str, int] = {}
    for pool in node_pools:
        total_nodes += pool.current_count or 0
        specs_list = pool.get_specs()
        for item in specs_list:
            spec_name = item.get("spec", "")
            count = item.get("count", 0)
            if spec_name:
                spec_dist[spec_name] = spec_dist.get(spec_name, 0) + count

    snapshot = SyncSnapshot(
        region_id=region_db_id,
        sync_time=datetime.now(CST),
        cluster_count=cluster_count,
        node_pool_count=node_pool_count,
        node_count=total_nodes,
    )
    snapshot.set_spec_distribution(spec_dist)
    if raw_stats:
        snapshot.set_raw_summary(raw_stats)
    db.add(snapshot)
    db.flush()  # 获取 snapshot.id

    logger.info(f"[Snapshot] Region {region_db_id}: 快照已创建 (id={snapshot.id}), "
                f"clusters={cluster_count}, node_pools={node_pool_count}, nodes={total_nodes}, "
                f"spec_types={len(spec_dist)}")

    # 为每个节点池生成明细快照（传入已查询的 node_pools 确保数据一致）
    _generate_node_pool_snapshots(db, snapshot, region_db_id, node_pools=node_pools)
    db.flush()

    return snapshot


def _sync_job(region_db_id: int, region_id_str: str):
    """定时同步任务函数 — 在 APScheduler 线程中执行"""
    db = SessionLocal()
    try:
        with transaction(db):
            logger.info(f"[SyncScheduler] 开始同步 Region id={region_db_id} ({region_id_str})")
            stats = sync_region_resources(db, region_id_str, region_db_id)
            _generate_snapshot(db, region_db_id, raw_stats={
                "clusters": stats.get("clusters", 0),
                "node_pools": stats.get("node_pools", 0),
                "nodes": stats.get("nodes", 0),
            })
            log_operation(db, "sync", "region", region_db_id,
                          f"定时同步 Region {region_id_str}: {stats.get('clusters', 0)}集群, "
                          f"{stats.get('node_pools', 0)}节点池, {stats.get('nodes', 0)}节点")
        logger.info(f"[SyncScheduler] 同步完成 Region id={region_db_id}")
    except Exception as e:
        logger.error(f"[SyncScheduler] 同步失败 Region id={region_db_id}: {e}")
    finally:
        db.close()


def init_scheduler():
    """应用启动时初始化调度器：从 DB 加载所有 enabled 的 SyncSchedule 并添加 cron 任务"""
    global _scheduler_initialized
    if _scheduler_initialized:
        return

    if not scheduler.running:
        scheduler.start()
        logger.info("[SyncScheduler] 后台调度器已启动")

    # 添加每日快照清理任务（凌晨 3 点）
    cleanup_job_id = "snapshot_cleanup"
    if not scheduler.get_job(cleanup_job_id):
        from services.snapshot_cleanup import cleanup_old_snapshots
        from apscheduler.triggers.cron import CronTrigger
        scheduler.add_job(
            cleanup_old_snapshots,
            trigger=CronTrigger.from_crontab("0 3 * * *", timezone="Asia/Shanghai"),
            id=cleanup_job_id,
            replace_existing=True,
            max_instances=1,
        )
        logger.info("[SyncScheduler] 已添加每日快照清理任务 (每天 03:00)")

    db = SessionLocal()
    try:
        schedules = db.query(SyncSchedule).filter(SyncSchedule.enabled == True).all()
        for sched in schedules:
            region = db.query(Region).filter(Region.id == sched.region_id).first()
            if not region:
                logger.warning(f"[SyncScheduler] SyncSchedule id={sched.id} 关联的 Region 不存在，跳过")
                continue
            _add_job_internal(sched.region_id, region.region_id, sched.cron_expression)
        logger.info(f"[SyncScheduler] 已加载 {len(schedules)} 个定时同步任务")
    finally:
        db.close()

    _scheduler_initialized = True


def shutdown_scheduler():
    """应用关闭时停止调度器"""
    if scheduler.running:
        scheduler.shutdown(wait=False)
        logger.info("[SyncScheduler] 调度器已关闭")


def _job_id(region_db_id: int) -> str:
    return f"sync_region_{region_db_id}"


def _add_job_internal(region_db_id: int, region_id_str: str, cron_expression: str):
    """内部：向 APScheduler 添加一个 cron 任务"""
    job_id = _job_id(region_db_id)
    trigger = CronTrigger.from_crontab(cron_expression, timezone="Asia/Shanghai")
    job = scheduler.add_job(
        _sync_job,
        trigger=trigger,
        args=[region_db_id, region_id_str],
        id=job_id,
        replace_existing=True,
        max_instances=1,
    )
    logger.info(f"[SyncScheduler] 已添加任务 {job_id}, cron={cron_expression}")

    # 将 APScheduler 计算的 next_run_time 回写到 DB
    if job.next_run_time:
        db = SessionLocal()
        try:
            sched = db.query(SyncSchedule).filter(SyncSchedule.region_id == region_db_id).first()
            if sched:
                sched.next_run_time = job.next_run_time
                sched.updated_at = datetime.now(CST)
                db.commit()
        finally:
            db.close()


def add_job(region_db_id: int, region_id_str: str, cron_expression: str):
    """添加一个定时同步任务"""
    _add_job_internal(region_db_id, region_id_str, cron_expression)


def remove_job(region_db_id: int):
    """移除一个定时同步任务"""
    job_id = _job_id(region_db_id)
    try:
        scheduler.remove_job(job_id)
        logger.info(f"[SyncScheduler] 已移除任务 {job_id}")
    except JobLookupError:
        logger.warning(f"[SyncScheduler] 任务 {job_id} 不存在，无需移除")


def reschedule_job(region_db_id: int, region_id_str: str, new_cron: str):
    """重新调度一个定时同步任务"""
    remove_job(region_db_id)
    add_job(region_db_id, region_id_str, new_cron)


def trigger_sync_now(region_db_id: int, region_id_str: str):
    """立即触发一次同步（在调用线程中同步执行），完成后生成快照"""
    db = SessionLocal()
    try:
        with transaction(db):
            stats = sync_region_resources(db, region_id_str, region_db_id)
            _generate_snapshot(db, region_db_id, raw_stats={
                "clusters": stats.get("clusters", 0),
                "node_pools": stats.get("node_pools", 0),
                "nodes": stats.get("nodes", 0),
            })
            log_operation(db, "sync", "region", region_db_id,
                          f"手动触发同步 Region {region_id_str}: {stats.get('clusters', 0)}集群, "
                          f"{stats.get('node_pools', 0)}节点池, {stats.get('nodes', 0)}节点")
        return stats
    except Exception as e:
        raise e
    finally:
        db.close()

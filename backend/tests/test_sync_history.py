"""同步历史 & 趋势 API 单元测试

覆盖场景：
- 节点池汇总趋势（/api/sync-history/node-pools）
- 业务汇总趋势（/api/sync-history/businesses）
- 规格汇总趋势（/api/sync-history/specs）
- 单节点池趋势（/api/sync-history/node-pool）
- 单业务趋势（/api/sync-history/business）
- 规格分布明细（/api/sync-history/spec-distribution）
- 空数据 / 无快照 / 时间过滤 / 参数校验
"""

import sys
import os
import inspect
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
import unittest
from datetime import datetime, timedelta

_test_engine = create_engine("sqlite://", echo=False, connect_args={"check_same_thread": False})

import database
database.engine = _test_engine
database.SessionLocal = sessionmaker(bind=_test_engine, autocommit=False, autoflush=False)

from database import Base
from models.region import Region
from models.cluster import Cluster
from models.node_pool import NodePool, node_pool_tags
from models.node import Node
from models.business import Business
from models.spec import Spec
from models.sync_snapshot import SyncSnapshot, SyncSnapshotNodePool
from routers.sync_history import (
    get_region_trend,
    get_node_pool_trend,
    get_business_trend,
    get_node_pools_trend,
    get_businesses_trend,
    get_specs_trend,
    get_spec_distribution,
)

Base.metadata.create_all(bind=_test_engine)


class SyncHistoryTestBase(unittest.TestCase):
    """共享测试数据构建工具"""

    def setUp(self):
        self.db = database.SessionLocal()
        for table in reversed(Base.metadata.sorted_tables):
            self.db.execute(table.delete())
        self.db.commit()

    def tearDown(self):
        self.db.rollback()
        self.db.close()

    def _call(self, fn, **kwargs):
        """调用端点函数，自动补全可选参数默认值（绕过 FastAPI Query 默认值问题）"""
        defaults = {"db": self.db}
        # 获取函数接受的参数名，只传入函数接受的参数
        sig_params = set(inspect.signature(fn).parameters.keys())
        for key in ["start_time", "end_time", "node_pool_id", "business_id"]:
            if key in sig_params:
                defaults.setdefault(key, None)
        defaults.update(kwargs)
        # 过滤掉函数不接受的参数
        valid = {k: v for k, v in defaults.items() if k in sig_params}
        return fn(**valid)

    # ── 工厂方法 ──

    def _create_region(self, name="R1", region_id="cn-test"):
        region = Region(name=name, region_id=region_id)
        self.db.add(region)
        self.db.flush()
        return region

    def _create_cluster(self, region_id, name="C1"):
        cluster = Cluster(name=name, cluster_id=f"uid-{name}", status="Available", region_id=region_id)
        self.db.add(cluster)
        self.db.flush()
        return cluster

    def _create_node_pool(self, cluster_id, name="NP1", spec="S1"):
        pool = NodePool(
            name=name,
            node_pool_id=f"np-uid-{name}",
            spec=spec,
            default_spec=spec,
            current_count=0,
            desired_count=0,
            cluster_id=cluster_id,
        )
        self.db.add(pool)
        self.db.flush()
        return pool

    def _create_business(self, name="Biz1"):
        biz = Business(name=name)
        self.db.add(biz)
        self.db.flush()
        return biz

    def _create_spec(self, name="S1", type="CPU", card_model=None, card_count=None):
        spec = Spec(name=name, cpu_cores=4, memory_gb=8, type=type,
                    card_model=card_model, card_count=card_count)
        self.db.add(spec)
        self.db.flush()
        return spec

    def _create_snapshot(self, region_id, sync_time=None, cluster_count=1, node_pool_count=2, node_count=10):
        snap = SyncSnapshot(
            region_id=region_id,
            sync_time=sync_time or datetime(2025, 6, 15, 8, 0, 0),
            cluster_count=cluster_count,
            node_pool_count=node_pool_count,
            node_count=node_count,
            spec_distribution='{"S1": 5, "S2": 5}',
        )
        self.db.add(snap)
        self.db.flush()
        return snap

    def _create_snapshot_detail(self, snapshot_id, node_pool_id, node_pool_name="NP1",
                                  cluster_name="C1", node_count=5, spec="S1", business_ids=None):
        detail = SyncSnapshotNodePool(
            snapshot_id=snapshot_id,
            node_pool_id=node_pool_id,
            node_pool_name=node_pool_name,
            cluster_name=cluster_name,
            node_count=node_count,
            spec=spec,
            business_ids=str(business_ids or []),
        )
        self.db.add(detail)
        self.db.flush()
        return detail

    # ── 完整场景构建：区域 → 集群 → 节点池 → 快照 → 明细 ──

    def _setup_full_scene(self):
        """构建 1 个区域、2 个集群、3 个节点池、2 个快照时间点的完整数据"""
        region = self._create_region()
        cluster1 = self._create_cluster(region.id, "C1")
        cluster2 = self._create_cluster(region.id, "C2")
        pool1 = self._create_node_pool(cluster1.id, "NP1", "CPU-S1")
        pool2 = self._create_node_pool(cluster1.id, "NP2", "GPU-T4")
        pool3 = self._create_node_pool(cluster2.id, "NP3", "CPU-S2")
        biz1 = self._create_business("Biz-A")
        biz2 = self._create_business("Biz-B")
        spec1 = self._create_spec("CPU-S1", "CPU")
        # GPU 规格填了卡型号/单台卡数，用于验证趋势接口是否带出卡信息
        spec2 = self._create_spec("GPU-T4", "GPU", card_model="T4", card_count=4)
        spec3 = self._create_spec("CPU-S2", "CPU")

        # 快照 T1
        snap1 = self._create_snapshot(region.id, datetime(2025, 6, 15, 8, 0, 0), node_count=18)
        self._create_snapshot_detail(snap1.id, pool1.id, "NP1", "C1", 10, "CPU-S1", [biz1.id])
        self._create_snapshot_detail(snap1.id, pool2.id, "NP2", "C1", 5, "GPU-T4", [biz1.id, biz2.id])
        self._create_snapshot_detail(snap1.id, pool3.id, "NP3", "C2", 3, "CPU-S2", [biz2.id])

        # 快照 T2（24h 后，部分数量变化）
        snap2 = self._create_snapshot(region.id, datetime(2025, 6, 16, 8, 0, 0), node_count=22)
        self._create_snapshot_detail(snap2.id, pool1.id, "NP1", "C1", 12, "CPU-S1", [biz1.id])
        self._create_snapshot_detail(snap2.id, pool2.id, "NP2", "C1", 7, "GPU-T4", [biz1.id, biz2.id])
        self._create_snapshot_detail(snap2.id, pool3.id, "NP3", "C2", 3, "CPU-S2", [biz2.id])

        self.db.commit()
        return {
            "region": region, "cluster1": cluster1, "cluster2": cluster2,
            "pool1": pool1, "pool2": pool2, "pool3": pool3,
            "biz1": biz1, "biz2": biz2,
            "snap1": snap1, "snap2": snap2,
        }


# ════════════════════════════════════════════════════════════
# 节点池汇总趋势 /api/sync-history/node-pools
# ════════════════════════════════════════════════════════════

class TestNodePoolsTrend(SyncHistoryTestBase):

    def test_returns_time_points_and_node_pools(self):
        """返回完整 time_points 和按集群+节点池分组的历史数据"""
        self._setup_full_scene()
        region = self.db.query(Region).first()

        result = self._call(get_node_pools_trend, region_id=region.id)

        data = result["data"]
        self.assertIn("time_points", data)
        self.assertIn("node_pools", data)
        self.assertEqual(len(data["time_points"]), 2)
        self.assertEqual(len(data["node_pools"]), 3)

    def test_node_pool_history_structure(self):
        """每个 node_pool 包含 history 数组，长度等于 time_points"""
        self._setup_full_scene()
        region = self.db.query(Region).first()

        result = self._call(get_node_pools_trend, region_id=region.id)
        data = result["data"]
        pool = data["node_pools"][0]

        self.assertIn("node_pool_id", pool)
        self.assertIn("node_pool_name", pool)
        self.assertIn("cluster_name", pool)
        self.assertIn("spec", pool)
        self.assertIn("history", pool)
        self.assertEqual(len(pool["history"]), 2)
        for h in pool["history"]:
            self.assertIn("time", h)
            self.assertIn("node_count", h)

    def test_history_values_match_details(self):
        """history 中的 node_count 与快照明细一致"""
        self._setup_full_scene()
        region = self.db.query(Region).first()

        result = self._call(get_node_pools_trend, region_id=region.id)
        data = result["data"]
        np1 = [p for p in data["node_pools"] if p["node_pool_name"] == "NP1"][0]
        counts = [h["node_count"] for h in np1["history"]]
        self.assertEqual(counts, [10, 12])  # T1=10, T2=12

    def test_same_cluster_pools_adjacent(self):
        """同一集群的节点池在结果中相邻（按 cluster_name 排序）"""
        self._setup_full_scene()
        region = self.db.query(Region).first()

        result = self._call(get_node_pools_trend, region_id=region.id)
        pools = result["data"]["node_pools"]
        clusters = [p["cluster_name"] for p in pools]
        # C1 的应该在 C2 之前
        c1_indices = [i for i, c in enumerate(clusters) if c == "C1"]
        self.assertEqual(len(c1_indices), 2)
        self.assertEqual(c1_indices, [0, 1])

    def test_empty_region_no_snapshots(self):
        """无快照时返回空列表"""
        region = self._create_region()
        self.db.commit()

        result = self._call(get_node_pools_trend, region_id=region.id)
        data = result["data"]
        self.assertEqual(data["time_points"], [])
        self.assertEqual(data["node_pools"], [])

    def test_time_filter(self):
        """按时间范围过滤只返回指定区间内的快照"""
        self._setup_full_scene()
        region = self.db.query(Region).first()

        # 只查 T1
        result = self._call(get_node_pools_trend, 
            region_id=region.id,
            start_time="2025-06-15T00:00:00",
            end_time="2025-06-15T23:59:59",
            db=self.db,
        )
        self.assertEqual(len(result["data"]["time_points"]), 1)

    def test_non_existent_region(self):
        """不存在的区域返回空数据"""
        result = self._call(get_node_pools_trend, region_id=99999)
        self.assertEqual(result["code"], 0)
        self.assertEqual(result["data"]["time_points"], [])


# ════════════════════════════════════════════════════════════
# 业务汇总趋势 /api/sync-history/businesses
# ════════════════════════════════════════════════════════════

class TestBusinessesTrend(SyncHistoryTestBase):

    def test_aggregates_by_business(self):
        """按 business_id 聚合所有节点池的 node_count"""
        self._setup_full_scene()
        region = self.db.query(Region).first()

        result = self._call(get_businesses_trend, region_id=region.id)
        data = result["data"]

        self.assertIn("time_points", data)
        self.assertIn("businesses", data)
        self.assertEqual(len(data["time_points"]), 2)
        # Biz-A 关联 NP1 + NP2 → T1: 10+5=15, T2: 12+7=19
        # Biz-B 关联 NP2 + NP3 → T1: 5+3=8, T2: 7+3=10

    def test_business_node_count_correct(self):
        """业务聚合的节点数正确"""
        self._setup_full_scene()
        region = self.db.query(Region).first()

        result = self._call(get_businesses_trend, region_id=region.id)
        biz_a = [b for b in result["data"]["businesses"]
                 if b["business_name"] == "Biz-A"][0]
        counts = [h["node_count"] for h in biz_a["history"]]
        self.assertEqual(counts, [15, 19])  # NP1+NP2: T1=10+5, T2=12+7

    def test_empty_region(self):
        """无快照时返回空"""
        region = self._create_region()
        self.db.commit()
        result = self._call(get_businesses_trend, region_id=region.id)
        self.assertEqual(result["data"]["businesses"], [])

    def test_business_with_no_tagged_pools(self):
        """未标记的业务不出现在结果中"""
        self._setup_full_scene()
        region = self.db.query(Region).first()
        self._create_business("Empty-Biz")  # 未标记任何节点池
        self.db.commit()

        result = self._call(get_businesses_trend, region_id=region.id)
        names = [b["business_name"] for b in result["data"]["businesses"]]
        self.assertNotIn("Empty-Biz", names)


# ════════════════════════════════════════════════════════════
# 规格汇总趋势 /api/sync-history/specs
# ════════════════════════════════════════════════════════════

class TestSpecsTrend(SyncHistoryTestBase):

    def test_aggregates_by_spec(self):
        """按 spec 名称聚合所有节点池的 node_count"""
        self._setup_full_scene()
        region = self.db.query(Region).first()

        result = self._call(get_specs_trend, region_id=region.id)
        data = result["data"]

        self.assertIn("time_points", data)
        self.assertIn("specs", data)
        self.assertEqual(len(data["time_points"]), 2)
        self.assertEqual(len(data["specs"]), 3)  # CPU-S1, CPU-S2, GPU-T4

    def test_spec_node_count_correct(self):
        """规格聚合的节点数正确"""
        self._setup_full_scene()
        region = self.db.query(Region).first()

        result = self._call(get_specs_trend, region_id=region.id)
        gpu_t4 = [s for s in result["data"]["specs"] if s["spec"] == "GPU-T4"][0]
        counts = [h["node_count"] for h in gpu_t4["history"]]
        self.assertEqual(counts, [5, 7])  # NP2 only

    def test_spec_type_from_spec_table(self):
        """规格类型从 Spec 表获取"""
        self._setup_full_scene()
        region = self.db.query(Region).first()

        result = self._call(get_specs_trend, region_id=region.id)
        gpu_t4 = [s for s in result["data"]["specs"] if s["spec"] == "GPU-T4"][0]
        self.assertEqual(gpu_t4["type"], "GPU")

    def test_spec_card_info_from_spec_table(self):
        """GPU/NPU 规格带出卡型号与单台卡数（前端据此展示总卡数）"""
        self._setup_full_scene()
        region = self.db.query(Region).first()

        result = self._call(get_specs_trend, region_id=region.id)
        gpu_t4 = [s for s in result["data"]["specs"] if s["spec"] == "GPU-T4"][0]
        self.assertEqual(gpu_t4["card_model"], "T4")
        self.assertEqual(gpu_t4["card_count"], 4)

    def test_cpu_spec_has_no_card_info(self):
        """CPU 规格没有卡信息，字段为 None"""
        self._setup_full_scene()
        region = self.db.query(Region).first()

        result = self._call(get_specs_trend, region_id=region.id)
        cpu_s1 = [s for s in result["data"]["specs"] if s["spec"] == "CPU-S1"][0]
        self.assertIsNone(cpu_s1["card_model"])
        self.assertIsNone(cpu_s1["card_count"])

    def test_unknown_spec_has_no_card_info(self):
        """快照里出现但规格库没登记的规格，卡信息为 None 而不是报错"""
        region = self._create_region()
        cluster = self._create_cluster(region.id, "C1")
        pool = self._create_node_pool(cluster.id, "NP1", "Ghost-Spec")
        snap = self._create_snapshot(region.id, datetime(2025, 6, 15, 8, 0, 0))
        self._create_snapshot_detail(snap.id, pool.id, "NP1", "C1", 3, "Ghost-Spec")
        self.db.commit()

        result = self._call(get_specs_trend, region_id=region.id)
        ghost = [s for s in result["data"]["specs"] if s["spec"] == "Ghost-Spec"][0]
        self.assertIsNone(ghost["card_count"])
        self.assertIsNone(ghost["card_model"])

    def test_specs_sorted_by_type(self):
        """规格按类型排序（NPU → GPU → CPU）"""
        self._setup_full_scene()
        region = self.db.query(Region).first()

        result = self._call(get_specs_trend, region_id=region.id)
        types = [s["type"] for s in result["data"]["specs"]]
        # GPU 应在 CPU 之前
        gpu_idx = types.index("GPU")
        cpu_idx = types.index("CPU")
        self.assertLess(gpu_idx, cpu_idx)

    def test_empty_region(self):
        region = self._create_region()
        self.db.commit()
        result = self._call(get_specs_trend, region_id=region.id)
        self.assertEqual(result["data"]["specs"], [])


# ════════════════════════════════════════════════════════════
# 单业务趋势 /api/sync-history/business
# ════════════════════════════════════════════════════════════

class TestSingleBusinessTrend(SyncHistoryTestBase):

    def test_aggregates_single_business(self):
        self._setup_full_scene()
        region = self.db.query(Region).first()
        biz1 = self.db.query(Business).filter(Business.name == "Biz-A").first()

        result = self._call(get_business_trend, region_id=region.id, business_id=biz1.id, db=self.db)
        data = result["data"]

        self.assertEqual(len(data), 2)  # 2 个时间点
        self.assertEqual(data[0]["total_node_count"], 15)  # NP1(10) + NP2(5)
        self.assertEqual(data[1]["total_node_count"], 19)  # NP1(12) + NP2(7)

    def test_business_without_pools(self):
        self._setup_full_scene()
        region = self.db.query(Region).first()
        empty_biz = self._create_business("Empty")
        self.db.commit()

        result = self._call(get_business_trend, region_id=region.id, business_id=empty_biz.id, db=self.db)
        for item in result["data"]:
            self.assertEqual(item["total_node_count"], 0)


# ════════════════════════════════════════════════════════════
# 单节点池趋势 /api/sync-history/node-pool
# ════════════════════════════════════════════════════════════

class TestSingleNodePoolTrend(SyncHistoryTestBase):

    def test_returns_node_pool_history(self):
        self._setup_full_scene()
        region = self.db.query(Region).first()
        pool1 = self.db.query(NodePool).filter(NodePool.name == "NP1").first()

        result = self._call(get_node_pool_trend, region_id=region.id, node_pool_id=pool1.id, db=self.db)
        data = result["data"]

        self.assertEqual(len(data), 2)
        counts = [d["node_count"] for d in data]
        self.assertEqual(counts, [10, 12])

    def test_filter_by_region_only_returns_all_pools(self):
        self._setup_full_scene()
        region = self.db.query(Region).first()

        result = self._call(get_node_pool_trend, region_id=region.id)
        data = result["data"]
        self.assertGreaterEqual(len(data), 3 * 2)  # 3 pools × 2 snapshots


# ════════════════════════════════════════════════════════════
# 规格分布明细 /api/sync-history/spec-distribution
# ════════════════════════════════════════════════════════════

class TestSpecDistribution(SyncHistoryTestBase):

    def test_returns_times_and_series(self):
        self._setup_full_scene()
        region = self.db.query(Region).first()

        result = self._call(get_spec_distribution, region_id=region.id)
        data = result["data"]

        self.assertIn("times", data)
        self.assertIn("series", data)
        self.assertEqual(len(data["times"]), 2)

    def test_empty_region(self):
        region = self._create_region()
        self.db.commit()
        result = self._call(get_spec_distribution, region_id=region.id)
        self.assertEqual(result["data"]["times"], [])
        self.assertEqual(result["data"]["series"], {})


# ════════════════════════════════════════════════════════════
# 区域维度趋势 /api/sync-history/region
# ════════════════════════════════════════════════════════════

class TestRegionTrend(SyncHistoryTestBase):

    def test_returns_snapshot_list(self):
        self._setup_full_scene()
        region = self.db.query(Region).first()

        result = self._call(get_region_trend, region_id=region.id)
        data = result["data"]

        self.assertEqual(len(data), 2)
        self.assertIn("cluster_count", data[0])
        self.assertIn("node_pool_count", data[0])
        self.assertIn("node_count", data[0])

    def test_time_filter(self):
        """按时间范围过滤"""
        self._setup_full_scene()
        region = self.db.query(Region).first()

        result = self._call(get_region_trend, 
            region_id=region.id,
            start_time="2025-06-16T00:00:00",
            end_time="2025-06-16T23:59:59",
            db=self.db,
        )
        self.assertEqual(len(result["data"]), 1)

    def test_non_existent_region_error(self):
        result = self._call(get_region_trend, region_id=99999)
        self.assertEqual(result["code"], 1001)
        self.assertIn("区域不存在", result["message"])


# ════════════════════════════════════════════════════════════
# 边界与异常场景
# ════════════════════════════════════════════════════════════

class TestEdgeCases(SyncHistoryTestBase):

    def test_pool_with_zero_count_all_period(self):
        """全周期 node_count=0 的节点池（对应前端闲置池逻辑）"""
        region = self._create_region()
        self.db.commit()
        cluster = self._create_cluster(region.id, "C1")
        pool = self._create_node_pool(cluster.id, "IdlePool", "S1")

        snap = self._create_snapshot(region.id, datetime(2025, 6, 15, 8, 0, 0), node_count=0)
        self._create_snapshot_detail(snap.id, pool.id, "IdlePool", "C1", 0, "S1")
        snap2 = self._create_snapshot(region.id, datetime(2025, 6, 16, 8, 0, 0), node_count=0)
        self._create_snapshot_detail(snap2.id, pool.id, "IdlePool", "C1", 0, "S1")
        self.db.commit()

        result = self._call(get_node_pools_trend, region_id=region.id)
        pools = result["data"]["node_pools"]
        self.assertEqual(len(pools), 1)
        idle_pool = pools[0]
        counts = [h["node_count"] for h in idle_pool["history"]]
        self.assertEqual(counts, [0, 0])

    def test_missing_spec_in_spec_table(self):
        """规格未在 Spec 表中注册时默认 type=CPU"""
        region = self._create_region()
        cluster = self._create_cluster(region.id)
        pool = self._create_node_pool(cluster.id, "NP", "UnknownSpec")
        snap = self._create_snapshot(region.id, datetime(2025, 6, 15, 8, 0, 0))
        self._create_snapshot_detail(snap.id, pool.id, "NP", "C1", 5, "UnknownSpec")
        self.db.commit()

        result = self._call(get_specs_trend, region_id=region.id)
        spec = [s for s in result["data"]["specs"] if s["spec"] == "UnknownSpec"][0]
        self.assertEqual(spec["type"], "CPU")  # 默认值

    def test_empty_spec_ignored(self):
        """spec="" 的记录被跳过"""
        region = self._create_region()
        cluster = self._create_cluster(region.id)
        pool = self._create_node_pool(cluster.id, "NP", " ")
        snap = self._create_snapshot(region.id, datetime(2025, 6, 15, 8, 0, 0))
        self._create_snapshot_detail(snap.id, pool.id, "NP", "C1", 5, "")
        self.db.commit()

        result = self._call(get_specs_trend, region_id=region.id)
        self.assertEqual(len(result["data"]["specs"]), 0)

    def test_invalid_time_params_graceful(self):
        """无效时间参数不影响查询"""
        self._setup_full_scene()
        region = self.db.query(Region).first()

        result = self._call(get_node_pools_trend, 
            region_id=region.id,
            start_time="not-a-date",
            end_time="also-invalid",
            db=self.db,
        )
        # 时间参数无效时忽略过滤，返回全部数据
        self.assertEqual(len(result["data"]["time_points"]), 2)

    def test_single_snapshot_delta_is_zero(self):
        """只有一个快照时首末差值始终为 0（前端趋势列逻辑）"""
        region = self._create_region()
        cluster = self._create_cluster(region.id)
        pool = self._create_node_pool(cluster.id, "NP", "S1")
        snap = self._create_snapshot(region.id, datetime(2025, 6, 15, 8, 0, 0))
        self._create_snapshot_detail(snap.id, pool.id, "NP", "C1", 10, "S1")
        self.db.commit()

        result = self._call(get_node_pools_trend, region_id=region.id)
        pool_data = result["data"]["node_pools"][0]
        history = pool_data["history"]
        self.assertEqual(len(history), 1)
        self.assertEqual(history[0]["node_count"], 10)


if __name__ == "__main__":
    unittest.main(verbosity=2)

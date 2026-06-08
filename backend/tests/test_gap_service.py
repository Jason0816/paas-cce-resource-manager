"""Gap计算引擎单元测试

覆盖场景：
- 基本Gap计算（需求 > 已分配）
- 满足率100%（已分配 >= 需求）
- 共享节点池均分（节点池被N个业务tag，每个业务分得1/N节点）
- 多规格节点池（同一节点池内节点有不同规格）
- 无需求/无节点池/无节点
- 替换规则应用
- Region过滤
"""

import sys
import os
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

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
from models.business_requirement import BusinessRequirement
from models.spec_replace_rule import SpecReplaceRule
from models.spec import Spec
from models.audit_log import AuditLog
from services.gap_service import calculate_business_gap, calculate_all_gaps, _get_pool_sharing_counts

Base.metadata.create_all(bind=_test_engine)


class _GapTestBase(unittest.TestCase):
    def setUp(self):
        self.db = database.SessionLocal()
        for table in reversed(Base.metadata.sorted_tables):
            self.db.execute(table.delete())
        self.db.commit()

    def tearDown(self):
        self.db.rollback()
        self.db.close()

    def _create_region_cluster(self, region_name="R1", region_id="cn-test", cluster_name="C1"):
        region = Region(name=region_name, region_id=region_id)
        self.db.add(region)
        self.db.flush()
        cluster = Cluster(name=cluster_name, cluster_id=f"uid-{cluster_name}", status="Available", region_id=region.id)
        self.db.add(cluster)
        self.db.flush()
        return region, cluster

    def _create_pool(self, cluster, name, spec, current=0, desired=0):
        pool = NodePool(name=name, node_pool_id=f"uid-{name}", spec=spec, current_count=current, desired_count=desired, cluster_id=cluster.id)
        self.db.add(pool)
        self.db.flush()
        return pool

    def _create_nodes(self, pool, specs):
        for i, spec in enumerate(specs):
            node = Node(name=f"node-{pool.name}-{i}", node_id=f"uid-{pool.name}-{i}", spec=spec, status="Running", node_pool_id=pool.id)
            self.db.add(node)
        self.db.flush()

    def _create_business(self, name, requirements=None, pools=None):
        biz = Business(name=name)
        self.db.add(biz)
        self.db.flush()
        if requirements:
            for spec, qty in requirements.items():
                req = BusinessRequirement(business_id=biz.id, spec=spec, quantity=qty)
                self.db.add(req)
        if pools:
            for pool in pools:
                pool.businesses.append(biz)
        self.db.flush()
        return biz


class TestBasicGap(_GapTestBase):
    def test_demand_exceeds_allocated(self):
        region, cluster = self._create_region_cluster()
        pool = self._create_pool(cluster, "P1", "c6.large.2")
        self._create_nodes(pool, ["c6.large.2", "c6.large.2"])
        biz = self._create_business("Biz1", {"c6.large.2": 5}, [pool])

        result = calculate_business_gap(self.db, biz.id)
        self.assertIsNotNone(result)
        self.assertEqual(result.total_demand, 5)
        self.assertEqual(result.spec_gaps[0].allocated, 2)
        self.assertEqual(result.spec_gaps[0].gap, 3)

    def test_fully_satisfied(self):
        region, cluster = self._create_region_cluster()
        pool = self._create_pool(cluster, "P1", "c6.large.2")
        self._create_nodes(pool, ["c6.large.2"] * 3)
        biz = self._create_business("Biz1", {"c6.large.2": 3}, [pool])

        result = calculate_business_gap(self.db, biz.id)
        self.assertEqual(result.satisfaction_rate, 1.0)
        self.assertEqual(result.spec_gaps[0].gap, 0)

    def test_over_allocated(self):
        region, cluster = self._create_region_cluster()
        pool = self._create_pool(cluster, "P1", "c6.large.2")
        self._create_nodes(pool, ["c6.large.2"] * 5)
        biz = self._create_business("Biz1", {"c6.large.2": 3}, [pool])

        result = calculate_business_gap(self.db, biz.id)
        self.assertEqual(result.spec_gaps[0].allocated, 5)
        self.assertEqual(result.spec_gaps[0].gap, 0)


class TestSharedPoolProRata(_GapTestBase):
    def test_shared_pool_split_evenly(self):
        region, cluster = self._create_region_cluster()
        pool = self._create_pool(cluster, "P1", "c6.large.2")
        self._create_nodes(pool, ["c6.large.2"] * 6)

        biz1 = self._create_business("Biz1", {"c6.large.2": 5}, [pool])
        biz2 = self._create_business("Biz2", {"c6.large.2": 5}, [pool])

        r1 = calculate_business_gap(self.db, biz1.id)
        r2 = calculate_business_gap(self.db, biz2.id)

        self.assertEqual(r1.spec_gaps[0].allocated, 3)
        self.assertEqual(r2.spec_gaps[0].allocated, 3)

    def test_shared_pool_three_businesses(self):
        region, cluster = self._create_region_cluster()
        pool = self._create_pool(cluster, "P1", "c6.large.2")
        self._create_nodes(pool, ["c6.large.2"] * 9)

        biz1 = self._create_business("Biz1", {"c6.large.2": 5}, [pool])
        biz2 = self._create_business("Biz2", {"c6.large.2": 5}, [pool])
        biz3 = self._create_business("Biz3", {"c6.large.2": 5}, [pool])

        r1 = calculate_business_gap(self.db, biz1.id)
        self.assertEqual(r1.spec_gaps[0].allocated, 3)

    def test_exclusive_pool_full_allocation(self):
        region, cluster = self._create_region_cluster()
        pool = self._create_pool(cluster, "P1", "c6.large.2")
        self._create_nodes(pool, ["c6.large.2"] * 4)
        biz = self._create_business("Biz1", {"c6.large.2": 5}, [pool])

        result = calculate_business_gap(self.db, biz.id)
        self.assertEqual(result.spec_gaps[0].allocated, 4)


class TestMultiSpecPool(_GapTestBase):
    def test_mixed_specs_in_pool(self):
        region, cluster = self._create_region_cluster()
        pool = self._create_pool(cluster, "P1", "c6.large.2")
        self._create_nodes(pool, ["c6.large.2", "c6.large.2", "s6.large.4", "s6.large.4", "s6.large.4"])
        biz = self._create_business("Biz1", {"c6.large.2": 3, "s6.large.4": 2}, [pool])

        result = calculate_business_gap(self.db, biz.id)
        c6_gap = next(g for g in result.spec_gaps if g.spec == "c6.large.2")
        s6_gap = next(g for g in result.spec_gaps if g.spec == "s6.large.4")
        self.assertEqual(c6_gap.allocated, 2)
        self.assertEqual(c6_gap.gap, 1)
        self.assertEqual(s6_gap.allocated, 3)
        self.assertEqual(s6_gap.gap, 0)


class TestEdgeCases(_GapTestBase):
    def test_no_requirements(self):
        region, cluster = self._create_region_cluster()
        pool = self._create_pool(cluster, "P1", "c6.large.2")
        biz = self._create_business("Biz1", {}, [pool])

        result = calculate_business_gap(self.db, biz.id)
        self.assertEqual(result.total_demand, 0)
        self.assertEqual(result.satisfaction_rate, 1.0)

    def test_no_tagged_pools(self):
        biz = self._create_business("Biz1", {"c6.large.2": 5})

        result = calculate_business_gap(self.db, biz.id)
        self.assertEqual(result.spec_gaps[0].allocated, 0)
        self.assertEqual(result.spec_gaps[0].gap, 5)

    def test_business_not_found(self):
        result = calculate_business_gap(self.db, 99999)
        self.assertIsNone(result)


class TestPoolSharingCounts(_GapTestBase):
    def test_counts_correct(self):
        region, cluster = self._create_region_cluster()
        p1 = self._create_pool(cluster, "P1", "c6.large.2")
        p2 = self._create_pool(cluster, "P2", "s6.large.4")
        biz1 = self._create_business("Biz1", {}, [p1, p2])
        biz2 = self._create_business("Biz2", {}, [p1])
        biz3 = self._create_business("Biz3", {}, [p1, p2])

        counts = _get_pool_sharing_counts(self.db, [p1.id, p2.id])
        self.assertEqual(counts[p1.id], 3)
        self.assertEqual(counts[p2.id], 2)

    def test_empty_pool_ids(self):
        counts = _get_pool_sharing_counts(self.db, [])
        self.assertEqual(counts, {})


class TestReplacementRules(_GapTestBase):
    def test_replacement_covers_gap(self):
        region, cluster = self._create_region_cluster()
        pool = self._create_pool(cluster, "P1", "s6.large.4")
        self._create_nodes(pool, ["s6.large.4"] * 4)
        biz = self._create_business("Biz1", {"c6.large.2": 5}, [pool])

        rule = SpecReplaceRule(original_spec="c6.large.2", replacement_spec="s6.large.4", ratio=0.5, business_id=biz.id)
        self.db.add(rule)
        self.db.flush()

        result = calculate_business_gap(self.db, biz.id)
        self.assertEqual(result.spec_gaps[0].allocated, 2)
        self.assertEqual(result.spec_gaps[0].gap, 3)
        self.assertEqual(len(result.spec_gaps[0].replacement_available), 1)


class TestReplacementAllocated(_GapTestBase):
    def test_replacement_spec_counts_in_allocated(self):
        region, cluster = self._create_region_cluster()
        pool = self._create_pool(cluster, "P1", "s6.large.4")
        self._create_nodes(pool, ["s6.large.4"] * 4)
        biz = self._create_business("Biz1", {"c6.large.2": 5}, [pool])

        rule = SpecReplaceRule(original_spec="c6.large.2", replacement_spec="s6.large.4", ratio=0.5, business_id=biz.id)
        self.db.add(rule)
        self.db.flush()

        result = calculate_business_gap(self.db, biz.id)
        self.assertEqual(result.spec_gaps[0].allocated, 2)
        self.assertEqual(result.spec_gaps[0].gap, 3)

    def test_replacement_with_full_ratio(self):
        region, cluster = self._create_region_cluster()
        pool = self._create_pool(cluster, "P1", "s6.large.4")
        self._create_nodes(pool, ["s6.large.4"] * 10)
        biz = self._create_business("Biz1", {"c6.large.2": 5}, [pool])

        rule = SpecReplaceRule(original_spec="c6.large.2", replacement_spec="s6.large.4", ratio=1.0, business_id=biz.id)
        self.db.add(rule)
        self.db.flush()

        result = calculate_business_gap(self.db, biz.id)
        self.assertEqual(result.spec_gaps[0].allocated, 10)
        self.assertEqual(result.spec_gaps[0].gap, 0)

    def test_direct_plus_replacement_allocated(self):
        region, cluster = self._create_region_cluster()
        pool1 = self._create_pool(cluster, "P1", "c6.large.2")
        pool2 = self._create_pool(cluster, "P2", "s6.large.4")
        self._create_nodes(pool1, ["c6.large.2"] * 2)
        self._create_nodes(pool2, ["s6.large.4"] * 4)
        biz = self._create_business("Biz1", {"c6.large.2": 5}, [pool1, pool2])

        rule = SpecReplaceRule(original_spec="c6.large.2", replacement_spec="s6.large.4", ratio=0.5, business_id=biz.id)
        self.db.add(rule)
        self.db.flush()

        result = calculate_business_gap(self.db, biz.id)
        self.assertEqual(result.spec_gaps[0].allocated, 4)
        self.assertEqual(result.spec_gaps[0].gap, 1)


class TestAllGaps(_GapTestBase):
    def test_calculate_all(self):
        region, cluster = self._create_region_cluster()
        pool = self._create_pool(cluster, "P1", "c6.large.2")
        self._create_nodes(pool, ["c6.large.2"] * 3)
        biz1 = self._create_business("Biz1", {"c6.large.2": 5}, [pool])
        biz2 = self._create_business("Biz2", {"c6.large.2": 2}, [pool])

        results = calculate_all_gaps(self.db)
        self.assertEqual(len(results), 2)


class TestRegionFilter(_GapTestBase):
    def test_filter_by_region(self):
        r1, c1 = self._create_region_cluster("R1", "cn-test-1", "C1")
        r2, c2 = self._create_region_cluster("R2", "cn-test-2", "C2")
        p1 = self._create_pool(c1, "P1", "c6.large.2")
        p2 = self._create_pool(c2, "P2", "s6.large.4")
        self._create_nodes(p1, ["c6.large.2"] * 3)
        self._create_nodes(p2, ["s6.large.4"] * 2)
        biz = self._create_business("Biz1", {"c6.large.2": 5, "s6.large.4": 3}, [p1, p2])

        result = calculate_business_gap(self.db, biz.id, region_id=r1.id)
        self.assertIsNotNone(result)
        c6 = next((g for g in result.spec_gaps if g.spec == "c6.large.2"), None)
        s6 = next((g for g in result.spec_gaps if g.spec == "s6.large.4"), None)
        self.assertEqual(c6.allocated, 3)
        self.assertEqual(s6.allocated, 0)


class TestRegionDetails(_GapTestBase):
    def test_region_details_populated(self):
        r1, c1 = self._create_region_cluster("华东", "cn-east-3", "ClusterA")
        pool = self._create_pool(c1, "P1", "c6.large.2")
        self._create_nodes(pool, ["c6.large.2"] * 2)
        biz = self._create_business("Biz1", {"c6.large.2": 3}, [pool])

        result = calculate_business_gap(self.db, biz.id)
        self.assertEqual(len(result.region_details), 1)
        self.assertEqual(result.region_details[0].region_name, "华东")
        self.assertEqual(result.region_details[0].allocations.get("c6.large.2"), 2)


class TestFallbackToPoolSpec(_GapTestBase):
    def test_no_nodes_uses_pool_spec_and_count(self):
        region, cluster = self._create_region_cluster()
        pool = self._create_pool(cluster, "P1", "c6.large.2", current=5, desired=5)
        biz = self._create_business("Biz1", {"c6.large.2": 10}, [pool])

        result = calculate_business_gap(self.db, biz.id)
        self.assertEqual(result.spec_gaps[0].allocated, 5)
        self.assertEqual(result.spec_gaps[0].gap, 5)

    def test_no_nodes_uses_default_spec(self):
        region, cluster = self._create_region_cluster()
        pool = self._create_pool(cluster, "P1", "c6.large.2", current=3, desired=3)
        pool.default_spec = "s6.large.4"
        self.db.flush()
        biz = self._create_business("Biz1", {"s6.large.4": 5}, [pool])

        result = calculate_business_gap(self.db, biz.id)
        self.assertEqual(result.spec_gaps[0].allocated, 3)
        self.assertEqual(result.spec_gaps[0].gap, 2)

    def test_nodes_present_ignores_pool_count(self):
        region, cluster = self._create_region_cluster()
        pool = self._create_pool(cluster, "P1", "c6.large.2", current=10, desired=10)
        self._create_nodes(pool, ["c6.large.2", "c6.large.2"])
        biz = self._create_business("Biz1", {"c6.large.2": 5}, [pool])

        result = calculate_business_gap(self.db, biz.id)
        self.assertEqual(result.spec_gaps[0].allocated, 2)

    def test_zero_current_count_no_fallback(self):
        region, cluster = self._create_region_cluster()
        pool = self._create_pool(cluster, "P1", "c6.large.2", current=0, desired=0)
        biz = self._create_business("Biz1", {"c6.large.2": 5}, [pool])

        result = calculate_business_gap(self.db, biz.id)
        self.assertEqual(result.spec_gaps[0].allocated, 0)
        self.assertEqual(result.spec_gaps[0].gap, 5)


if __name__ == "__main__":
    unittest.main(verbosity=2)

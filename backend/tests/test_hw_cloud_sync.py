"""华为云CCE同步服务单元测试

使用unittest.mock模拟华为云SDK响应，覆盖所有CCE API接口：
- _build_cce_client: 客户端构建（含SSL禁用、Region映射）
- _list_clusters: 集群列表获取（resp.items）
- _list_node_pools: 节点池列表获取（resp.items, show_default_node_pool, advance_status）
- _compute_specs_from_pool: 从节点池对象计算各规格节点数量
- _determine_default_spec: 确定默认规格
- sync_region_resources: 单Region资源同步（Upsert + 删除已不存在的资源）
- sync_all_regions: 全量同步（多Region、错误处理）
- _safe_get: 嵌套属性安全获取
- _ensure_spec: 规格自动创建
- SDK属性验证: 确保代码使用的SDK属性名与实际SDK一致
"""

import sys
import os
import unittest
from unittest.mock import MagicMock, patch, PropertyMock
from datetime import datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import database
from database import Base
from models.region import Region
from models.cluster import Cluster
from models.node_pool import NodePool
from models.spec import Spec
from models.audit_log import AuditLog


class TestSafeGet(unittest.TestCase):
    def test_nested_attr(self):
        from services.hw_cloud_sync import _safe_get
        obj = MagicMock()
        obj.metadata.uid = "test-uid"
        self.assertEqual(_safe_get(obj, "metadata", "uid"), "test-uid")

    def test_missing_attr_returns_default(self):
        from services.hw_cloud_sync import _safe_get
        obj = MagicMock(spec=[])
        self.assertEqual(_safe_get(obj, "metadata", "uid", default="N/A"), "N/A")

    def test_none_intermediate(self):
        from services.hw_cloud_sync import _safe_get
        obj = MagicMock()
        obj.metadata = None
        self.assertEqual(_safe_get(obj, "metadata", "uid"), "")

    def test_dict_labels(self):
        from services.hw_cloud_sync import _safe_get
        obj = MagicMock()
        obj.metadata.labels = {"cce.cloud.com/nodepool-id": "pool-123"}
        result = _safe_get(obj, "metadata", "labels", default={})
        self.assertEqual(result.get("cce.cloud.com/nodepool-id"), "pool-123")


class TestBuildCceClient(unittest.TestCase):
    def test_region_map_covers_cn_north_4_and_cn_east_4(self):
        from huaweicloudsdkcce.v3.region.cce_region import CceRegion
        region_map = {
            "cn-north-4": CceRegion.CN_NORTH_4,
        }
        for attr_name in ["CN_EAST_4"]:
            if hasattr(CceRegion, attr_name):
                key = attr_name.lower().replace("_", "-")
                region_map[key] = getattr(CceRegion, attr_name)
        self.assertIn("cn-north-4", region_map)
        self.assertIn("cn-east-4", region_map)

    def test_ssl_verification_uses_http_config_ignore(self):
        from huaweicloudsdkcore.http.http_config import HttpConfig
        import inspect
        sig = inspect.signature(HttpConfig.__init__)
        self.assertIn("ignore_ssl_verification", sig.parameters)
        config = HttpConfig(ignore_ssl_verification=True)
        self.assertTrue(config.ignore_ssl_verification)


class TestListClusters(unittest.TestCase):
    def test_returns_items(self):
        from services.hw_cloud_sync import _list_clusters
        mock_client = MagicMock()
        mock_resp = MagicMock()
        mock_resp.items = [MagicMock(), MagicMock()]
        mock_client.list_clusters.return_value = mock_resp
        self.assertEqual(len(_list_clusters(mock_client)), 2)

    def test_empty(self):
        from services.hw_cloud_sync import _list_clusters
        mock_client = MagicMock()
        mock_resp = MagicMock()
        mock_resp.items = None
        mock_client.list_clusters.return_value = mock_resp
        self.assertEqual(_list_clusters(mock_client), [])

    def test_uses_items_not_clusters(self):
        from services.hw_cloud_sync import _list_clusters
        mock_client = MagicMock()
        c1 = MagicMock()
        mock_resp = MagicMock()
        mock_resp.items = [c1]
        mock_client.list_clusters.return_value = mock_resp
        self.assertIs(_list_clusters(mock_client)[0], c1)


class TestListNodePools(unittest.TestCase):
    def test_returns_items(self):
        from services.hw_cloud_sync import _list_node_pools
        mock_client = MagicMock()
        mock_resp = MagicMock()
        mock_resp.items = [MagicMock()]
        mock_client.list_node_pools.return_value = mock_resp
        self.assertEqual(len(_list_node_pools(mock_client, "c1")), 1)

    def test_empty(self):
        from services.hw_cloud_sync import _list_node_pools
        mock_client = MagicMock()
        mock_resp = MagicMock()
        mock_resp.items = None
        mock_client.list_node_pools.return_value = mock_resp
        self.assertEqual(_list_node_pools(mock_client, "c1"), [])


class TestComputeSpecsFromPool(unittest.TestCase):
    def _make_ext_group(self, uid, flavor, az="cn-north-4a"):
        g = MagicMock()
        g.metadata.uid = uid
        g.spec.flavor = flavor
        g.spec.az = az
        return g

    def _make_sg_status(self, uid, active_count, existing_total=0):
        sg = MagicMock()
        sg.uid = uid
        sg.active_node_count = active_count
        sg.existing_node_count.total = existing_total
        return sg

    def _make_pool(self, ext_groups=None, sg_statuses=None, template_flavor=None, current_node=0):
        p = MagicMock()
        if ext_groups is not None:
            p.spec.extension_scale_groups = ext_groups
        else:
            p.spec.extension_scale_groups = []
        if sg_statuses is not None:
            p.status.scale_group_statuses = sg_statuses
        else:
            p.status.scale_group_statuses = []
        if template_flavor:
            p.spec.node_template.flavor = template_flavor
        else:
            p.spec.node_template.flavor = None
        p.status.current_node = current_node
        return p

    def test_normal_cpu_pool(self):
        from services.hw_cloud_sync import _compute_specs_from_pool
        pool = self._make_pool(
            ext_groups=[
                self._make_ext_group("uid1", "c9.8xlarge.2", "cn-north-4a"),
                self._make_ext_group("uid2", "c7t.8xlarge.2", "cn-north-4a"),
            ],
            sg_statuses=[
                self._make_sg_status("uid1", 3),
                self._make_sg_status("uid2", 1),
            ],
        )
        result = _compute_specs_from_pool(pool)
        self.assertEqual(result, [{"spec": "c9.8xlarge.2", "count": 3}, {"spec": "c7t.8xlarge.2", "count": 1}])

    def test_cross_az_same_flavor_merged(self):
        from services.hw_cloud_sync import _compute_specs_from_pool
        pool = self._make_pool(
            ext_groups=[
                self._make_ext_group("uid-a", "c7t.8xlarge.2", "cn-north-4a"),
                self._make_ext_group("uid-g", "c7t.8xlarge.2", "cn-north-4g"),
            ],
            sg_statuses=[
                self._make_sg_status("uid-a", 2),
                self._make_sg_status("uid-g", 1),
            ],
        )
        result = _compute_specs_from_pool(pool)
        self.assertEqual(result, [{"spec": "c7t.8xlarge.2", "count": 3}])

    def test_active_node_count_zero_fallback_existing(self):
        from services.hw_cloud_sync import _compute_specs_from_pool
        pool = self._make_pool(
            ext_groups=[self._make_ext_group("uid1", "c9.8xlarge.2")],
            sg_statuses=[self._make_sg_status("uid1", 0, existing_total=2)],
        )
        result = _compute_specs_from_pool(pool)
        self.assertEqual(result, [{"spec": "c9.8xlarge.2", "count": 2}])

    def test_uid_not_matched_skipped(self):
        from services.hw_cloud_sync import _compute_specs_from_pool
        pool = self._make_pool(
            ext_groups=[self._make_ext_group("uid1", "c9.8xlarge.2")],
            sg_statuses=[
                self._make_sg_status("uid1", 2),
                self._make_sg_status("uid-unknown", 5),
            ],
        )
        result = _compute_specs_from_pool(pool)
        self.assertEqual(result, [{"spec": "c9.8xlarge.2", "count": 2}])

    def test_empty_ext_groups_fallback_template_flavor(self):
        from services.hw_cloud_sync import _compute_specs_from_pool
        pool = self._make_pool(ext_groups=[], template_flavor="s6.large.2", current_node=4)
        result = _compute_specs_from_pool(pool)
        self.assertEqual(result, [{"spec": "s6.large.2", "count": 4}])

    def test_gpu_pool_template_flavor_included(self):
        from services.hw_cloud_sync import _compute_specs_from_pool
        pool = self._make_pool(
            ext_groups=[self._make_ext_group("uid1", "c9.8xlarge.2")],
            sg_statuses=[self._make_sg_status("uid1", 2)],
            template_flavor="pi5.4xlarge.4",
        )
        result = _compute_specs_from_pool(pool)
        specs = {s["spec"]: s["count"] for s in result}
        self.assertIn("pi5.4xlarge.4", specs)
        self.assertEqual(specs["c9.8xlarge.2"], 2)

    def test_all_count_zero(self):
        from services.hw_cloud_sync import _compute_specs_from_pool
        pool = self._make_pool(
            ext_groups=[
                self._make_ext_group("uid1", "c9.8xlarge.2"),
                self._make_ext_group("uid2", "c7t.8xlarge.2"),
            ],
            sg_statuses=[
                self._make_sg_status("uid1", 0),
                self._make_sg_status("uid2", 0),
            ],
        )
        result = _compute_specs_from_pool(pool)
        self.assertTrue(all(s["count"] == 0 for s in result))
        self.assertEqual(len(result), 2)

    def test_dedup_and_sort_by_count_desc(self):
        from services.hw_cloud_sync import _compute_specs_from_pool
        pool = self._make_pool(
            ext_groups=[
                self._make_ext_group("uid1", "c9.8xlarge.2"),
                self._make_ext_group("uid2", "c7t.8xlarge.2"),
            ],
            sg_statuses=[
                self._make_sg_status("uid1", 1),
                self._make_sg_status("uid2", 5),
            ],
        )
        result = _compute_specs_from_pool(pool)
        self.assertEqual(result[0]["spec"], "c7t.8xlarge.2")
        self.assertEqual(result[0]["count"], 5)
        self.assertEqual(result[1]["spec"], "c9.8xlarge.2")
        self.assertEqual(result[1]["count"], 1)

    def test_camel_case_compatibility(self):
        from services.hw_cloud_sync import _compute_specs_from_pool
        g1 = MagicMock()
        g1.metadata.uid = "uid1"
        g1.spec.flavor = "c9.8xlarge.2"
        sg1 = MagicMock()
        sg1.uid = "uid1"
        sg1.activeNodeCount = 3
        sg1.existingNodeCount.total = 0

        p = MagicMock()
        p.spec.extensionScaleGroups = [g1]
        p.status.scaleGroupStatuses = [sg1]
        p.spec.nodeTemplate.flavor = None

        result = _compute_specs_from_pool(p)
        self.assertEqual(result, [{"spec": "c9.8xlarge.2", "count": 3}])


class TestDetermineDefaultSpec(unittest.TestCase):
    def test_count_gt0_returns_max(self):
        from services.hw_cloud_sync import _determine_default_spec
        specs = [{"spec": "a", "count": 1}, {"spec": "b", "count": 5}, {"spec": "c", "count": 3}]
        self.assertEqual(_determine_default_spec(specs), "b")

    def test_all_zero_returns_first(self):
        from services.hw_cloud_sync import _determine_default_spec
        specs = [{"spec": "a", "count": 0}, {"spec": "b", "count": 0}]
        self.assertEqual(_determine_default_spec(specs), "a")

    def test_empty_returns_empty_str(self):
        from services.hw_cloud_sync import _determine_default_spec
        self.assertEqual(_determine_default_spec([]), "")

    def test_filters_unknown(self):
        from services.hw_cloud_sync import _determine_default_spec
        specs = [{"spec": "unknown", "count": 10}, {"spec": "a", "count": 2}]
        self.assertEqual(_determine_default_spec(specs), "a")


class _DBTestBase(unittest.TestCase):
    def setUp(self):
        self.db = database.SessionLocal()
        for table in reversed(Base.metadata.sorted_tables):
            self.db.execute(table.delete())
        self.db.commit()

    def tearDown(self):
        self.db.rollback()
        self.db.close()


class TestSyncRegionResources(_DBTestBase):
    def _make_cluster(self, uid, name, phase="Available", alias=None):
        c = MagicMock()
        c.metadata.uid = uid
        c.metadata.name = name
        c.metadata.alias = alias
        c.metadata.creation_timestamp = "2025-01-01T00:00:00Z"
        c.status.phase = phase
        return c

    def _make_ext_group(self, uid, flavor, az="cn-north-4a"):
        g = MagicMock()
        g.metadata.uid = uid
        g.spec.flavor = flavor
        g.spec.az = az
        return g

    def _make_sg_status(self, uid, active_count, existing_total=0):
        sg = MagicMock()
        sg.uid = uid
        sg.active_node_count = active_count
        sg.existing_node_count.total = existing_total
        return sg

    def _make_pool(self, uid, name, flavor="c6.large.2", current=3, desired=3,
                   ext_groups=None, sg_statuses=None):
        p = MagicMock()
        p.metadata.uid = uid
        p.metadata.name = name
        p.spec.node_template.flavor = flavor
        p.spec.initial_node_count = desired
        p.status.current_node = current
        if ext_groups is not None:
            p.spec.extension_scale_groups = ext_groups
        else:
            p.spec.extension_scale_groups = []
        if sg_statuses is not None:
            p.status.scale_group_statuses = sg_statuses
        else:
            p.status.scale_group_statuses = []
        return p

    @patch("services.hw_cloud_sync._build_cce_client")
    @patch("services.hw_cloud_sync._list_clusters")
    @patch("services.hw_cloud_sync._list_node_pools")
    def test_full_flow(self, mock_pools, mock_clusters, _):
        from services.hw_cloud_sync import sync_region_resources
        region = Region(name="TR1", region_id="test-full-1")
        self.db.add(region)
        self.db.commit()

        mock_clusters.return_value = [self._make_cluster("c1", "cluster1")]
        mock_pools.return_value = [self._make_pool("p1", "pool1", "c6.large.2", 2, 2)]

        stats = sync_region_resources(self.db, "test-full-1", region.id)
        self.assertEqual(stats, {"clusters": 1, "node_pools": 1, "nodes": 0})

        c = self.db.query(Cluster).first()
        self.assertEqual(c.name, "cluster1")
        p = self.db.query(NodePool).first()
        self.assertEqual(p.spec, "c6.large.2")
        self.assertEqual(p.current_count, 2)
        self.assertEqual(p.desired_count, 2)
        self.assertIsNotNone(self.db.query(Spec).filter(Spec.name == "c6.large.2").first())

    @patch("services.hw_cloud_sync._build_cce_client")
    @patch("services.hw_cloud_sync._list_clusters")
    @patch("services.hw_cloud_sync._list_node_pools")
    def test_multi_spec_pool_specs_correct(self, mock_pools, mock_clusters, _):
        from services.hw_cloud_sync import sync_region_resources
        region = Region(name="TR_MS", region_id="test-multi-spec")
        self.db.add(region)
        self.db.commit()

        mock_clusters.return_value = [self._make_cluster("c1", "cluster1")]
        mock_pools.return_value = [self._make_pool(
            "p1", "pool1", "c9.8xlarge.2", 4, 4,
            ext_groups=[
                self._make_ext_group("uid1", "c9.8xlarge.2", "cn-north-4a"),
                self._make_ext_group("uid2", "c7t.8xlarge.2", "cn-north-4a"),
                self._make_ext_group("uid3", "c7t.8xlarge.2", "cn-north-4g"),
            ],
            sg_statuses=[
                self._make_sg_status("uid1", 3),
                self._make_sg_status("uid2", 1),
                self._make_sg_status("uid3", 2),
            ],
        )]

        stats = sync_region_resources(self.db, "test-multi-spec", region.id)
        p = self.db.query(NodePool).first()
        specs = p.get_specs()
        specs_dict = {s["spec"]: s["count"] for s in specs}
        self.assertEqual(specs_dict["c9.8xlarge.2"], 3)
        self.assertEqual(specs_dict["c7t.8xlarge.2"], 3)
        self.assertEqual(p.default_spec, "c9.8xlarge.2")

    @patch("services.hw_cloud_sync._build_cce_client")
    @patch("services.hw_cloud_sync._list_clusters")
    @patch("services.hw_cloud_sync._list_node_pools")
    def test_nodes_always_zero(self, mock_pools, mock_clusters, _):
        from services.hw_cloud_sync import sync_region_resources
        region = Region(name="TR_NZ", region_id="test-nodes-zero")
        self.db.add(region)
        self.db.commit()

        mock_clusters.return_value = [self._make_cluster("c1", "cluster1")]
        mock_pools.return_value = [self._make_pool("p1", "pool1", "c6.large.2", 5, 5)]

        stats = sync_region_resources(self.db, "test-nodes-zero", region.id)
        self.assertEqual(stats["nodes"], 0)

    @patch("services.hw_cloud_sync._build_cce_client")
    @patch("services.hw_cloud_sync._list_clusters")
    @patch("services.hw_cloud_sync._list_node_pools")
    def test_upsert_existing(self, mock_pools, mock_clusters, _):
        from services.hw_cloud_sync import sync_region_resources
        region = Region(name="TR3", region_id="test-upsert-3")
        self.db.add(region)
        self.db.commit()

        mock_clusters.return_value = [self._make_cluster("c3", "old", "Creating")]
        mock_pools.return_value = []
        sync_region_resources(self.db, "test-upsert-3", region.id)
        self.assertEqual(self.db.query(Cluster).first().status, "Creating")

        mock_clusters.return_value = [self._make_cluster("c3", "new", "Available")]
        sync_region_resources(self.db, "test-upsert-3", region.id)
        c = self.db.query(Cluster).first()
        self.assertEqual(c.name, "new")
        self.assertEqual(c.status, "Available")

    @patch("services.hw_cloud_sync._build_cce_client")
    @patch("services.hw_cloud_sync._list_clusters")
    @patch("services.hw_cloud_sync._list_node_pools")
    def test_cluster_alias_preferred_over_name(self, mock_pools, mock_clusters, _):
        from services.hw_cloud_sync import sync_region_resources
        region = Region(name="TR_Alias", region_id="test-alias")
        self.db.add(region)
        self.db.commit()

        mock_clusters.return_value = [self._make_cluster("ca", "original-name", alias="用户改的名")]
        mock_pools.return_value = []
        sync_region_resources(self.db, "test-alias", region.id)
        c = self.db.query(Cluster).first()
        self.assertEqual(c.name, "用户改的名")

    @patch("services.hw_cloud_sync._build_cce_client")
    @patch("services.hw_cloud_sync._list_clusters")
    @patch("services.hw_cloud_sync._list_node_pools")
    def test_cluster_fallback_to_name_when_no_alias(self, mock_pools, mock_clusters, _):
        from services.hw_cloud_sync import sync_region_resources
        region = Region(name="TR_NoAlias", region_id="test-no-alias")
        self.db.add(region)
        self.db.commit()

        mock_clusters.return_value = [self._make_cluster("cn", "only-name", alias=None)]
        mock_pools.return_value = []
        sync_region_resources(self.db, "test-no-alias", region.id)
        c = self.db.query(Cluster).first()
        self.assertEqual(c.name, "only-name")

    @patch("services.hw_cloud_sync._build_cce_client")
    @patch("services.hw_cloud_sync._list_clusters")
    @patch("services.hw_cloud_sync._list_node_pools")
    def test_removes_deleted_clusters(self, mock_pools, mock_clusters, _):
        from services.hw_cloud_sync import sync_region_resources
        region = Region(name="TR4", region_id="test-del-4")
        self.db.add(region)
        self.db.commit()

        mock_clusters.return_value = [self._make_cluster("c-keep", "keep")]
        mock_pools.return_value = []
        sync_region_resources(self.db, "test-del-4", region.id)

        self.db.add(Cluster(name="old", cluster_id="c-gone", status="Available", region_id=region.id))
        self.db.commit()

        sync_region_resources(self.db, "test-del-4", region.id)
        remaining = self.db.query(Cluster).filter(Cluster.region_id == region.id).all()
        self.assertEqual(len(remaining), 1)
        self.assertEqual(remaining[0].cluster_id, "c-keep")

    @patch("services.hw_cloud_sync._build_cce_client")
    @patch("services.hw_cloud_sync._list_clusters")
    @patch("services.hw_cloud_sync._list_node_pools")
    def test_empty_region(self, mock_pools, mock_clusters, _):
        from services.hw_cloud_sync import sync_region_resources
        region = Region(name="TRE", region_id="test-empty")
        self.db.add(region)
        self.db.commit()
        mock_clusters.return_value = []
        self.assertEqual(sync_region_resources(self.db, "test-empty", region.id), {"clusters": 0, "node_pools": 0, "nodes": 0})


class TestSyncAllRegions(_DBTestBase):
    @patch("services.hw_cloud_sync.HUAWEI_AK", "ak")
    @patch("services.hw_cloud_sync.HUAWEI_SK", "sk")
    @patch("services.hw_cloud_sync.sync_region_resources")
    def test_all_success(self, mock_sync):
        from services.hw_cloud_sync import sync_all_regions
        r1 = Region(name="SA1", region_id="sa-1")
        r2 = Region(name="SA2", region_id="sa-2")
        self.db.add_all([r1, r2])
        self.db.commit()
        mock_sync.side_effect = [{"clusters": 2, "node_pools": 3, "nodes": 0}, {"clusters": 1, "node_pools": 1, "nodes": 0}]
        with patch("services.hw_cloud_sync.log_operation"):
            r = sync_all_regions(self.db)
        self.assertEqual(r["regions"], 2)
        self.assertEqual(r["clusters"], 3)
        self.assertTrue(all(d["status"] == "success" for d in r["details"]))

    @patch("services.hw_cloud_sync.HUAWEI_AK", "ak")
    @patch("services.hw_cloud_sync.HUAWEI_SK", "sk")
    @patch("services.hw_cloud_sync.sync_region_resources")
    def test_with_error(self, mock_sync):
        from services.hw_cloud_sync import sync_all_regions
        r1 = Region(name="SE1", region_id="se-1")
        r2 = Region(name="SE2", region_id="se-2")
        self.db.add_all([r1, r2])
        self.db.commit()
        mock_sync.side_effect = [{"clusters": 1, "node_pools": 1, "nodes": 0}, Exception("SslHandShakeException")]
        with patch("services.hw_cloud_sync.log_operation"):
            r = sync_all_regions(self.db)
        self.assertEqual(r["regions"], 1)
        self.assertEqual(r["details"][0]["status"], "success")
        self.assertEqual(r["details"][1]["status"], "error")
        self.assertIn("SslHandShakeException", r["details"][1]["error"])

    @patch("services.hw_cloud_sync.HUAWEI_AK", "")
    @patch("services.hw_cloud_sync.HUAWEI_SK", "")
    def test_no_ak_sk(self):
        from services.hw_cloud_sync import sync_all_regions
        with self.assertRaises(ValueError) as ctx:
            sync_all_regions(self.db)
        self.assertIn("AK/SK", str(ctx.exception))


class TestEnsureSpec(_DBTestBase):
    def test_creates_new(self):
        from services.hw_cloud_sync import _ensure_spec
        name = f"spec-new-{id(self)}"
        self.assertEqual(_ensure_spec(self.db, name), name)
        self.db.flush()
        self.assertIsNotNone(self.db.query(Spec).filter(Spec.name == name).first())

    def test_existing(self):
        from services.hw_cloud_sync import _ensure_spec
        name = f"spec-exist-{id(self)}"
        self.db.add(Spec(name=name, cpu_cores=4, memory_gb=8, type="CPU"))
        self.db.commit()
        self.assertEqual(_ensure_spec(self.db, name), name)
        self.db.flush()
        self.assertEqual(self.db.query(Spec).filter(Spec.name == name).first().cpu_cores, 4)


class TestSDKResponseAttributeValidation(unittest.TestCase):
    """验证华为云SDK响应对象属性名与代码使用一致"""

    def test_list_clusters_response_has_items(self):
        from huaweicloudsdkcce.v3 import ListClustersResponse
        self.assertTrue(hasattr(ListClustersResponse(), "items"))

    def test_list_node_pools_response_has_items(self):
        from huaweicloudsdkcce.v3 import ListNodePoolsResponse
        self.assertTrue(hasattr(ListNodePoolsResponse(), "items"))

    def test_cluster_has_metadata_spec_status(self):
        from huaweicloudsdkcce.v3.model.cluster import Cluster
        c = Cluster()
        for attr in ["metadata", "spec", "status"]:
            self.assertTrue(hasattr(c, attr), f"Cluster缺少{attr}")

    def test_cluster_metadata_has_alias(self):
        from huaweicloudsdkcce.v3.model.cluster_metadata import ClusterMetadata
        m = ClusterMetadata()
        self.assertTrue(hasattr(m, "alias"), "ClusterMetadata必须有alias字段（集群显示名称）")
        self.assertTrue(hasattr(m, "name"), "ClusterMetadata必须有name字段（集群原始名称）")

    def test_cluster_status_has_phase(self):
        from huaweicloudsdkcce.v3.model.cluster_status import ClusterStatus
        self.assertTrue(hasattr(ClusterStatus(), "phase"))

    def test_node_pool_spec_initial_node_count_not_node_count(self):
        from huaweicloudsdkcce.v3.model.node_pool_spec import NodePoolSpec
        s = NodePoolSpec()
        self.assertTrue(hasattr(s, "initial_node_count"))
        self.assertFalse(hasattr(s, "node_count"))

    def test_node_pool_status_current_node_not_current_node_count(self):
        from huaweicloudsdkcce.v3.model.node_pool_status import NodePoolStatus
        s = NodePoolStatus()
        self.assertTrue(hasattr(s, "current_node"))
        self.assertFalse(hasattr(s, "current_node_count"))

    def test_node_pool_spec_has_node_template(self):
        from huaweicloudsdkcce.v3.model.node_pool_spec import NodePoolSpec
        self.assertTrue(hasattr(NodePoolSpec(), "node_template"))

    def test_node_template_has_flavor(self):
        from huaweicloudsdkcce.v3.model.node_template import NodeTemplate
        self.assertTrue(hasattr(NodeTemplate(), "flavor"))

    def test_metadata_has_uid_name_creation_timestamp(self):
        from huaweicloudsdkcce.v3.model.metadata import Metadata
        m = Metadata()
        for attr in ["uid", "name", "creation_timestamp"]:
            self.assertTrue(hasattr(m, attr), f"Metadata缺少{attr}")

    def test_list_node_pools_request_has_show_default(self):
        import inspect
        from huaweicloudsdkcce.v3 import ListNodePoolsRequest
        sig = inspect.signature(ListNodePoolsRequest.__init__)
        self.assertIn("show_default_node_pool", sig.parameters)

    def test_list_node_pools_request_has_advance_status(self):
        import inspect
        from huaweicloudsdkcce.v3 import ListNodePoolsRequest
        sig = inspect.signature(ListNodePoolsRequest.__init__)
        self.assertIn("advance_status", sig.parameters)

    def test_node_pool_spec_has_extension_scale_groups(self):
        from huaweicloudsdkcce.v3.model.node_pool_spec import NodePoolSpec
        self.assertTrue(hasattr(NodePoolSpec(), "extension_scale_groups"))

    def test_node_pool_status_has_scale_group_statuses(self):
        from huaweicloudsdkcce.v3.model.node_pool_status import NodePoolStatus
        self.assertTrue(hasattr(NodePoolStatus(), "scale_group_statuses"))

    def test_http_config_has_ignore_ssl_verification(self):
        import inspect
        from huaweicloudsdkcore.http.http_config import HttpConfig
        sig = inspect.signature(HttpConfig.__init__)
        self.assertIn("ignore_ssl_verification", sig.parameters)


if __name__ == "__main__":
    unittest.main(verbosity=2)

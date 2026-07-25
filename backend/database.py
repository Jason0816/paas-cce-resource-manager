"""数据库连接与会话管理"""

import random
from contextlib import contextmanager
from sqlalchemy import create_engine, text, inspect
from sqlalchemy.orm import sessionmaker, DeclarativeBase, Session

from config import DATABASE_URL

engine = create_engine(DATABASE_URL, echo=False, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)


class Base(DeclarativeBase):
    pass


def get_db():
    """FastAPI依赖注入：获取数据库会话"""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@contextmanager
def transaction(db: Session):
    """事务上下文管理器 — 自动 commit/rollback。

    用法:
        with transaction(db) as tx:
            tx.add(some_model)
            # 正常退出 → commit
            # 异常退出 → rollback + re-raise
    """
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise


def _run_migrations():
    """对已有表执行增量迁移（添加新列）"""
    insp = inspect(engine)
    if "node_pools" in insp.get_table_names():
        existing_cols = {c["name"] for c in insp.get_columns("node_pools")}
        with engine.begin() as conn:
            if "specs" not in existing_cols:
                conn.execute(text("ALTER TABLE node_pools ADD COLUMN specs TEXT NOT NULL DEFAULT '[]'"))
            if "default_spec" not in existing_cols:
                conn.execute(text("ALTER TABLE node_pools ADD COLUMN default_spec VARCHAR(50) NOT NULL DEFAULT ''"))
            if "custom_default_spec" not in existing_cols:
                conn.execute(text("ALTER TABLE node_pools ADD COLUMN custom_default_spec VARCHAR(50) NOT NULL DEFAULT ''"))
            else:
                conn.execute(text("UPDATE node_pools SET custom_default_spec = '' WHERE custom_default_spec IS NULL"))
    if "specs" in insp.get_table_names():
        existing_cols = {c["name"] for c in insp.get_columns("specs")}
        with engine.begin() as conn:
            if "type" not in existing_cols:
                conn.execute(text("ALTER TABLE specs ADD COLUMN type VARCHAR(10) NOT NULL DEFAULT 'CPU'"))
            if "remark" not in existing_cols:
                conn.execute(text("ALTER TABLE specs ADD COLUMN remark TEXT"))
            if "card_model" not in existing_cols:
                conn.execute(text("ALTER TABLE specs ADD COLUMN card_model VARCHAR(100) DEFAULT NULL"))
            if "card_count" not in existing_cols:
                conn.execute(text("ALTER TABLE specs ADD COLUMN card_count INTEGER DEFAULT NULL"))

    if "supply_allocations" in insp.get_table_names():
        existing_cols = {c["name"] for c in insp.get_columns("supply_allocations")}
        if "sub_process_id" not in existing_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE supply_allocations ADD COLUMN sub_process_id INTEGER REFERENCES sub_processes(id)"))

    if "node_pool_tags" in insp.get_table_names():
        existing_cols = {c["name"] for c in insp.get_columns("node_pool_tags")}
        if "id" not in existing_cols:
            with engine.begin() as conn:
                conn.execute(text("CREATE TABLE IF NOT EXISTS node_pool_tags_v2 (id INTEGER PRIMARY KEY AUTOINCREMENT, node_pool_id INTEGER NOT NULL REFERENCES node_pools(id), business_id INTEGER NOT NULL REFERENCES businesses(id), sub_process_id INTEGER REFERENCES sub_processes(id))"))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_npt2_pool ON node_pool_tags_v2(node_pool_id)"))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_npt2_biz ON node_pool_tags_v2(business_id)"))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_npt2_sp ON node_pool_tags_v2(sub_process_id)"))
                conn.execute(text("INSERT INTO node_pool_tags_v2 (node_pool_id, business_id) SELECT node_pool_id, business_id FROM node_pool_tags"))
                conn.execute(text("DROP TABLE node_pool_tags"))
                conn.execute(text("ALTER TABLE node_pool_tags_v2 RENAME TO node_pool_tags"))

    if "businesses" in insp.get_table_names():
        existing_cols = {c["name"] for c in insp.get_columns("businesses")}
        with engine.begin() as conn:
            if "sort_order" not in existing_cols:
                conn.execute(text("ALTER TABLE businesses ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0"))
            if "is_deleted" not in existing_cols:
                conn.execute(text("ALTER TABLE businesses ADD COLUMN is_deleted BOOLEAN NOT NULL DEFAULT 0"))
            if "deleted_at" not in existing_cols:
                conn.execute(text("ALTER TABLE businesses ADD COLUMN deleted_at DATETIME"))

    if "sub_processes" in insp.get_table_names():
        existing_cols = {c["name"] for c in insp.get_columns("sub_processes")}
        with engine.begin() as conn:
            if "sort_order" not in existing_cols:
                conn.execute(text("ALTER TABLE sub_processes ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0"))
            if "is_deleted" not in existing_cols:
                conn.execute(text("ALTER TABLE sub_processes ADD COLUMN is_deleted BOOLEAN NOT NULL DEFAULT 0"))
            if "deleted_at" not in existing_cols:
                conn.execute(text("ALTER TABLE sub_processes ADD COLUMN deleted_at DATETIME"))

    if "business_requirements" in insp.get_table_names():
        existing_cols = {c["name"] for c in insp.get_columns("business_requirements")}
        with engine.begin() as conn:
            if "sub_process_id" not in existing_cols:
                conn.execute(text("ALTER TABLE business_requirements ADD COLUMN sub_process_id INTEGER REFERENCES sub_processes(id)"))
            if "is_deleted" not in existing_cols:
                conn.execute(text("ALTER TABLE business_requirements ADD COLUMN is_deleted BOOLEAN NOT NULL DEFAULT 0"))
            if "deleted_at" not in existing_cols:
                conn.execute(text("ALTER TABLE business_requirements ADD COLUMN deleted_at DATETIME"))
            if "target_date" not in existing_cols:
                conn.execute(text("ALTER TABLE business_requirements ADD COLUMN target_date DATE NOT NULL DEFAULT '2026-05-30'"))
            if "source" not in existing_cols:
                conn.execute(text("ALTER TABLE business_requirements ADD COLUMN source VARCHAR(10) NOT NULL DEFAULT 'manual'"))

    if "node_pools" in insp.get_table_names():
        existing_cols = {c["name"] for c in insp.get_columns("node_pools")}
        with engine.begin() as conn:
            if "custom_default_spec" not in existing_cols:
                conn.execute(text("ALTER TABLE node_pools ADD COLUMN custom_default_spec VARCHAR(50) DEFAULT NULL"))
            if "is_deleted" not in existing_cols:
                conn.execute(text("ALTER TABLE node_pools ADD COLUMN is_deleted BOOLEAN NOT NULL DEFAULT 0"))
            if "deleted_at" not in existing_cols:
                conn.execute(text("ALTER TABLE node_pools ADD COLUMN deleted_at DATETIME"))

    if "clusters" in insp.get_table_names():
        existing_cols = {c["name"] for c in insp.get_columns("clusters")}
        with engine.begin() as conn:
            if "created_at" not in existing_cols:
                conn.execute(text("ALTER TABLE clusters ADD COLUMN created_at DATETIME"))
            if "is_deleted" not in existing_cols:
                conn.execute(text("ALTER TABLE clusters ADD COLUMN is_deleted BOOLEAN NOT NULL DEFAULT 0"))
            if "deleted_at" not in existing_cols:
                conn.execute(text("ALTER TABLE clusters ADD COLUMN deleted_at DATETIME"))

    if "supplies" in insp.get_table_names():
        existing_cols = {c["name"] for c in insp.get_columns("supplies")}
        with engine.begin() as conn:
            if "supply_date" not in existing_cols:
                conn.execute(text("ALTER TABLE supplies ADD COLUMN supply_date DATE NOT NULL DEFAULT '2026-05-30'"))

    if "supply_allocations" in insp.get_table_names():
        existing_cols = {c["name"] for c in insp.get_columns("supply_allocations")}
        with engine.begin() as conn:
            if "requirement_source" not in existing_cols:
                conn.execute(text("ALTER TABLE supply_allocations ADD COLUMN requirement_source VARCHAR(10) DEFAULT NULL"))

    with engine.begin() as conn:
        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS production_resource_rates (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                business_id INTEGER REFERENCES businesses(id),
                spec VARCHAR(50) NOT NULL,
                output_per_unit_per_day REAL NOT NULL,
                unit_type VARCHAR(20) NOT NULL DEFAULT 'pieces',
                remark TEXT,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
        """))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_prr_business_id ON production_resource_rates(business_id)"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_prr_spec ON production_resource_rates(spec)"))

    with engine.begin() as conn:
        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS sync_schedules (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                region_id INTEGER NOT NULL UNIQUE REFERENCES regions(id),
                enabled BOOLEAN NOT NULL DEFAULT 1,
                cron_expression VARCHAR(50) NOT NULL DEFAULT '0 */6 * * *',
                next_run_time DATETIME,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
        """))
        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS sync_snapshots (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                region_id INTEGER NOT NULL REFERENCES regions(id),
                sync_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                cluster_count INTEGER NOT NULL DEFAULT 0,
                node_pool_count INTEGER NOT NULL DEFAULT 0,
                node_count INTEGER NOT NULL DEFAULT 0,
                spec_distribution TEXT NOT NULL DEFAULT '{}',
                raw_summary TEXT
            )
        """))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_sync_snapshots_region_id ON sync_snapshots(region_id)"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_sync_snapshots_sync_time ON sync_snapshots(sync_time)"))

    # sync_snapshot_node_pools — 节点池级快照明细
    with engine.begin() as conn:
        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS sync_snapshot_node_pools (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                snapshot_id INTEGER NOT NULL REFERENCES sync_snapshots(id) ON DELETE CASCADE,
                node_pool_id INTEGER NOT NULL REFERENCES node_pools(id),
                node_pool_name VARCHAR(100) NOT NULL DEFAULT '',
                cluster_name VARCHAR(100) NOT NULL DEFAULT '',
                node_count INTEGER NOT NULL DEFAULT 0,
                spec VARCHAR(50) NOT NULL DEFAULT '',
                business_ids TEXT NOT NULL DEFAULT '[]',
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
        """))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_ssnp_snapshot_id ON sync_snapshot_node_pools(snapshot_id)"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_ssnp_node_pool_id ON sync_snapshot_node_pools(node_pool_id)"))

    # 为已有 sync_snapshots 补充 created_at 列
    # SQLite ALTER TABLE 不支持非恒定默认值，需分两步处理
    if "sync_snapshots" in insp.get_table_names():
        existing_cols = {c["name"] for c in insp.get_columns("sync_snapshots")}
        if "created_at" not in existing_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE sync_snapshots ADD COLUMN created_at DATETIME"))
                conn.execute(text("UPDATE sync_snapshots SET created_at = sync_time WHERE created_at IS NULL"))

    # ── 补充缺失的 FK 索引（SQLite 不会自动为 FK 创建索引）──
    # 使用 CREATE INDEX IF NOT EXISTS 确保幂等
    fk_indexes = [
        ("ix_br_business_id", "business_requirements", "business_id"),
        ("ix_br_sub_process_id", "business_requirements", "sub_process_id"),
        ("ix_cluster_region_id", "clusters", "region_id"),
        ("ix_node_node_pool_id", "nodes", "node_pool_id"),
        ("ix_srr_business_id", "spec_replace_rules", "business_id"),
        ("ix_ss_region_id", "sync_schedules", "region_id"),
        ("ix_supply_region_id", "supplies", "region_id"),
        ("ix_sa_supply_id", "supply_allocations", "supply_id"),
        ("ix_prr_business_id", "production_resource_rates", "business_id"),
        ("ix_prr_spec", "production_resource_rates", "spec"),
    ]
    with engine.begin() as conn:
        for idx_name, table, column in fk_indexes:
            conn.execute(text(
                f"CREATE INDEX IF NOT EXISTS {idx_name} ON {table}({column})"
            ))


def _init_supply_data():
    """初始化供应模拟数据：为每个Region生成3个时间点的供应记录"""
    from datetime import date as date_type

    insp = inspect(engine)
    if "supplies" not in insp.get_table_names():
        return
    if "regions" not in insp.get_table_names():
        return

    db = SessionLocal()
    try:
        from models.supply import Supply
        from models.region import Region
        from models.spec import Spec
        from models.business_requirement import BusinessRequirement

        if db.query(Supply).count() > 0:
            return

        regions = db.query(Region).all()
        if not regions:
            return

        specs = db.query(Spec).all()
        spec_names = [s.name for s in specs] if specs else []

        supply_dates = [
            date_type(2026, 5, 30),
            date_type(2026, 6, 30),
            date_type(2026, 7, 31),
        ]

        total_demand = sum(r.quantity for r in db.query(BusinessRequirement).all())

        for region in regions:
            for sd in supply_dates:
                count = random.randint(2, 3)
                for _ in range(count):
                    if spec_names:
                        spec = random.choice(spec_names)
                    else:
                        spec = f"spec-{random.randint(1, 100)}"
                    qty = random.randint(5, 30)
                    supply = Supply(region_id=region.id, spec=spec, available_quantity=qty, supply_date=sd)
                    db.add(supply)

        db.commit()

        total_supply = sum(s.available_quantity for s in db.query(Supply).all())
        if total_demand > 0 and total_supply < int(total_demand * 1.1):
            deficit = int(total_demand * 1.1) - total_supply
            if regions and spec_names:
                extra = Supply(
                    region_id=regions[0].id,
                    spec=spec_names[0],
                    available_quantity=deficit,
                    supply_date=supply_dates[0],
                )
                db.add(extra)
                db.commit()
    finally:
        db.close()


def _init_spec_data():
    """为已有规格补充type和remark，若规格库为空则初始化示例数据"""
    insp = inspect(engine)
    if "specs" not in insp.get_table_names():
        return

    db = SessionLocal()
    try:
        from models.spec import Spec

        specs = db.query(Spec).all()
        if not specs:
            initial_specs = [
                Spec(name="c7.4xlarge.4", cpu_cores=4, memory_gb=32, type="CPU", remark="通用计算型 4核32G"),
                Spec(name="c7.8xlarge.4", cpu_cores=8, memory_gb=64, type="CPU", remark="通用计算型 8核64G"),
                Spec(name="g6.4xlarge.4", cpu_cores=4, memory_gb=32, type="GPU", card_model="NVIDIA A10", card_count=1, remark="GPU计算型 4核32G"),
                Spec(name="g6.8xlarge.4", cpu_cores=8, memory_gb=64, type="GPU", card_model="NVIDIA A100", card_count=4, remark="GPU计算型 8核64G"),
                Spec(name="npu.1xlarge", cpu_cores=4, memory_gb=32, type="NPU", card_model="Ascend 310P", card_count=1, remark="NPU推理型 4核32G"),
                Spec(name="npu.2xlarge", cpu_cores=8, memory_gb=64, type="NPU", card_model="Ascend 910B", card_count=4, remark="NPU训练型 8核64G"),
            ]
            for s in initial_specs:
                db.add(s)
            db.commit()
        else:
            updated = False
            for s in specs:
                if not s.type or s.type == "":
                    s.type = "CPU"
                    updated = True
                if s.type in {"GPU", "NPU"} and not s.card_model:
                    s.card_model = "Unknown"
                    s.card_count = 1
                    updated = True
            if updated:
                db.commit()
    finally:
        db.close()


def _init_sub_process_data():
    """初始化子流程模拟数据：为示例业务生成多个target_date的需求记录"""
    from datetime import date as date_type

    insp = inspect(engine)
    if "sub_processes" not in insp.get_table_names():
        return

    db = SessionLocal()
    try:
        from models.sub_process import SubProcess
        from models.business import Business
        from models.business_requirement import BusinessRequirement
        from models.node_pool import NodePoolTag
        from models.spec import Spec

        if db.query(SubProcess).count() > 0:
            return

        businesses = db.query(Business).order_by(Business.id).all()
        if len(businesses) < 2:
            return

        biz_a = businesses[0]
        biz_b = businesses[1]

        sp_deploy = SubProcess(business_id=biz_a.id, name="部署", description="业务A部署子流程")
        sp_test = SubProcess(business_id=biz_a.id, name="测试", description="业务A测试子流程")
        db.add_all([sp_deploy, sp_test])
        db.flush()

        specs = db.query(Spec).all()
        spec_names = [s.name for s in specs] if specs else []

        target_dates = [
            date_type(2026, 5, 30),
            date_type(2026, 6, 30),
        ]

        if spec_names:
            for td in target_dates:
                req1 = BusinessRequirement(
                    business_id=biz_a.id, spec=spec_names[0], quantity=3,
                    sub_process_id=sp_deploy.id, target_date=td, source="manual",
                )
                req2 = BusinessRequirement(
                    business_id=biz_a.id, spec=spec_names[min(1, len(spec_names) - 1)], quantity=2,
                    sub_process_id=sp_test.id, target_date=td, source="manual",
                )
                db.add_all([req1, req2])

            pool_tags = db.query(NodePoolTag).filter(NodePoolTag.business_id == biz_a.id).all()
            if pool_tags:
                pool_tags[0].sub_process_id = sp_deploy.id

        db.commit()
    finally:
        db.close()


def _init_sort_order():
    """为存量数据设置初始sort_order值"""
    insp = inspect(engine)
    if "businesses" not in insp.get_table_names():
        return
    db = SessionLocal()
    try:
        from models.business import Business
        from models.sub_process import SubProcess

        businesses = db.query(Business).order_by(Business.id).all()
        all_zero = all(b.sort_order == 0 for b in businesses)
        if len(businesses) > 1 and all_zero:
            for i, b in enumerate(businesses):
                b.sort_order = i
            db.commit()

        for biz in businesses:
            sps = db.query(SubProcess).filter(SubProcess.business_id == biz.id).order_by(SubProcess.id).all()
            all_sp_zero = all(sp.sort_order == 0 for sp in sps)
            if len(sps) > 1 and all_sp_zero:
                for j, sp in enumerate(sps):
                    sp.sort_order = j
                db.commit()
    finally:
        db.close()


def _init_production_rate_data():
    """为第一个业务生成ProductionResourceRate记录和source='calculated'的需求条目"""
    from datetime import date as date_type

    insp = inspect(engine)
    if "production_resource_rates" not in insp.get_table_names():
        return

    db = SessionLocal()
    try:
        from models.production_resource_rate import ProductionResourceRate
        from models.business import Business
        from models.business_requirement import BusinessRequirement
        from models.sub_process import SubProcess

        if db.query(ProductionResourceRate).count() > 0:
            return

        businesses = db.query(Business).order_by(Business.id).all()
        if not businesses:
            return

        biz = businesses[0]

        rate = ProductionResourceRate(
            business_id=biz.id,
            spec="c7.4xlarge.4",
            output_per_unit_per_day=1000.0,
            unit_type="pieces",
            remark="c7.4xlarge.4 日产量1000台",
        )
        db.add(rate)
        db.flush()

        sps = db.query(SubProcess).filter(SubProcess.business_id == biz.id).all()

        target_dates = [
            date_type(2026, 5, 30),
            date_type(2026, 6, 30),
        ]

        for td in target_dates:
            calc_req = BusinessRequirement(
                business_id=biz.id,
                spec="c7.4xlarge.4",
                quantity=5,
                sub_process_id=sps[0].id if sps else None,
                target_date=td,
                source="calculated",
            )
            db.add(calc_req)

        db.commit()
    finally:
        db.close()


def _init_custom_default_spec_data():
    """为部分节点池设置custom_default_spec值"""
    insp = inspect(engine)
    if "node_pools" not in insp.get_table_names():
        return

    db = SessionLocal()
    try:
        from models.node_pool import NodePool

        pools = db.query(NodePool).limit(3).all()
        updated = False
        for pool in pools:
            if pool.custom_default_spec is None and pool.specs and pool.specs != "[]":
                import json
                try:
                    specs_list = json.loads(pool.specs)
                    if specs_list and isinstance(specs_list, list) and len(specs_list) > 0:
                        first_spec_name = specs_list[0].get("name", specs_list[0]) if isinstance(specs_list[0], dict) else specs_list[0]
                        pool.custom_default_spec = str(first_spec_name)
                        updated = True
                except (json.JSONDecodeError, TypeError):
                    pass
        if updated:
            db.commit()
    finally:
        db.close()


def init_db():
    """创建所有数据库表，并执行增量迁移"""
    Base.metadata.create_all(bind=engine)
    _run_migrations()
    _init_sort_order()
    _init_spec_data()
    _init_supply_data()
    _init_sub_process_data()
    _init_production_rate_data()
    _init_custom_default_spec_data()

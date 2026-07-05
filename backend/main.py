"""CCE Resource Manager - FastAPI应用入口"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import APP_TITLE, APP_VERSION, CORS_ORIGINS
from database import init_db

app = FastAPI(title=APP_TITLE, version=APP_VERSION)

# CORS配置
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup():
    """应用启动时初始化数据库，并启动定时同步调度器"""
    init_db()
    from services.sync_scheduler import init_scheduler
    init_scheduler()


@app.on_event("shutdown")
def shutdown():
    """应用关闭时停止定时同步调度器"""
    from services.sync_scheduler import shutdown_scheduler
    shutdown_scheduler()


# 注册路由
from routers import regions, clusters, node_pools, nodes, businesses, specs, replace_rules, gap, dashboard, audit_logs, import_export, sync, supplies, search, trash, production_rates, resources, sync_schedules, sync_history

app.include_router(regions.router)
app.include_router(clusters.router)
app.include_router(node_pools.router)
app.include_router(nodes.router)
app.include_router(businesses.router)
app.include_router(businesses.sub_process_router)
app.include_router(specs.router)
app.include_router(replace_rules.router)
app.include_router(gap.router)
app.include_router(dashboard.router)
app.include_router(audit_logs.router)
app.include_router(import_export.router)
app.include_router(sync.router)
app.include_router(supplies.router)
app.include_router(search.router)
app.include_router(trash.router)
app.include_router(resources.router)
app.include_router(production_rates.router)
app.include_router(sync_schedules.router)
app.include_router(sync_history.router)

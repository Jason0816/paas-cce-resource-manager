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
    """应用启动时初始化数据库（不自动填充mock数据，通过同步按钮从华为云获取真实数据）"""
    init_db()


# 注册路由
from routers import regions, clusters, node_pools, nodes, businesses, specs, replace_rules, gap, dashboard, audit_logs, import_export, sync, supplies, search, trash, production_rates, resources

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

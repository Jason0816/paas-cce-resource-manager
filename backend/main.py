"""CCE Resource Manager - FastAPI应用入口"""

import logging
import traceback

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException

from config import APP_TITLE, APP_VERSION, CORS_ORIGINS
from database import init_db
from utils.error_codes import (
    ERR_VALIDATION, ERR_INTERNAL, ERR_NOT_FOUND,
)

# 配置日志
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("dprm")

app = FastAPI(title=APP_TITLE, version=APP_VERSION)

# CORS配置
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ════════════════════════════════════════════════════════════
# 全局异常处理
# ════════════════════════════════════════════════════════════

@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    """Pydantic / FastAPI 参数校验失败"""
    errors = []
    for err in exc.errors():
        field = " -> ".join(str(loc) for loc in err["loc"])
        errors.append(f"{field}: {err['msg']}")
    detail = "; ".join(errors) if errors else "请求参数校验失败"
    logger.warning(f"[ValidationError] {request.method} {request.url.path} — {detail}")
    return JSONResponse(
        status_code=422,
        content={"code": ERR_VALIDATION.code, "data": None, "message": detail},
    )


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    """HTTP 标准异常（404 等）"""
    if exc.status_code == 404:
        return JSONResponse(
            status_code=404,
            content={"code": ERR_NOT_FOUND.code, "data": None, "message": f"接口不存在: {request.url.path}"},
        )
    return JSONResponse(
        status_code=exc.status_code,
        content={"code": 9000 + exc.status_code, "data": None, "message": exc.detail},
    )


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """全局未捕获异常 — 记录完整堆栈，返回统一错误结构"""
    logger.error(
        f"[UnhandledError] {request.method} {request.url.path}\n"
        f"{traceback.format_exc()}"
    )
    return JSONResponse(
        status_code=500,
        content={"code": ERR_INTERNAL.code, "data": None, "message": "服务器内部错误，请查看日志"},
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

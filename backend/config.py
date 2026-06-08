"""应用配置"""

import os

DATABASE_URL: str = "sqlite:///./cce_manager.db"
APP_TITLE: str = "CCE Resource Manager"
APP_VERSION: str = "1.0.0"
CORS_ORIGINS: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:5175", "http://127.0.0.1:5175"]

# 华为云AK/SK鉴权配置（从环境变量读取，也可在此处填写默认值）
HUAWEI_AK: str = os.getenv("HUAWEI_AK", "")
HUAWEI_SK: str = os.getenv("HUAWEI_SK", "")
# 项目ID（企业项目场景下需要，可选）
HUAWEI_PROJECT_ID: str = os.getenv("HUAWEI_PROJECT_ID", "")

# 需要同步的Region列表（region_id，如 cn-north-4）
# 留空则从数据库regions表读取所有已配置的Region
SYNC_REGIONS: list[str] = []

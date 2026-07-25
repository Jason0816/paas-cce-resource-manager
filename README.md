# CCE Resource Manager (DPRM)

> 数据生产资源管理 — 华为云 CCE 多 Region 集群资源与业务资源需求管理平台

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![Python](https://img.shields.io/badge/Python-3.10+-3776AB?logo=python)
![FastAPI](https://img.shields.io/badge/FastAPI-0.100+-009688?logo=fastapi)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript)
![Docker](https://img.shields.io/badge/Docker-✓-2496ED?logo=docker)

---

## 方案简介

CCE Resource Manager（数据生产资源管理）是一个面向**华为云 CCE（Cloud Container Engine）**多 Region 集群资源的全栈管理平台。它帮助运维和业务团队统一掌握跨区域的计算资源供给与业务需求，自动计算资源缺口、提供替换方案建议，并通过可视化仪表盘直观展示全局资源状况。**该项目由华为云码道 CodeArts 规范驱动开发完成**。

### 解决的核心问题

在多 Region、多集群、多业务的复杂场景下，运维团队通常面临以下挑战：

- **资源分散**：各 Region 的集群和节点池信息分散在不同控制台，缺乏统一视图。
- **需求匹配困难**：业务团队提出的资源需求（需要什么规格、多少台）与已开通资源之间的匹配完全靠人工梳理。
- **规格替换复杂**：当目标规格资源不足时，是否有可替代规格？替代比例是多少？人工计算容易出错。
- **供给能力不清**：未来可交付的供应资源何时到位？能否覆盖业务缺口？
- **趋势不可见**：资源随时间如何变化？各业务占用的资源量如何演变？缺乏历史追踪能力。

本系统通过**自动化的 Gap 计算引擎**、**贪心分配算法**和**定时快照机制**，精准解决以上问题。

### 核心功能

| 模块 | 功能 |
|------|------|
| **Dashboard 总览** | ECharts 可视化仪表盘：关键指标卡片、业务满足率柱状图、缺口趋势折线、业务排名条形图 |
| **区域管理** | Region CRUD、全局 Region 切换过滤、华为云 CCE 数据一键同步、**定时同步配置** |
| **资源列表** | 集群 → 节点池 → 节点三级层级展示，默认规格管理，业务标签批量配置 |
| **业务管理** | 业务 CRUD、多时间点多规格需求维护、产量计算自动生成需求、子流程管理 |
| **规格管理** | 全局规格基础库（CPU/GPU/NPU）、规格替换规则（支持双向匹配）、引用校验 |
| **供应管理** | 按 Region + 规格 + 时间的可供应资源录入与管理、供应影响预览 |
| **Gap 分析** | 双视角（已开通资源 / 引入供应后）、需求来源隔离、自动分配 + 人工调整 |
| **资源趋势** | 区域/节点池/业务/规格四维度资源变化趋势；图表导出 PNG，表格导出 CSV；集群单元格合并、相邻变化量（↑+N / ↓-N）与趋势汇总列 |
| **导入导出** | 多模块 JSON/CSV 导入导出、预览、覆盖/追加模式、事务保护 |
| **操作审计** | 关键操作自动记录、日志查看与过滤 |
| **回收站** | 软删除的集群、节点池、业务和需求支持恢复 |

---
## 页面展示

| 页面 | 截图 |
|------|------|
| 总览仪表盘 | ![](docs/images/总览仪表盘.png) |
| 区域管理 | ![](docs/images/区域管理.png) |
| 资源列表 | ![](docs/images/资源列表-01.png) ![](docs/images/资源列表-02.png) |
| 业务管理 | ![](docs/images/业务管理.png) |
| 规格管理 | ![](docs/images/规格管理-01.png) ![](docs/images/规格管理-02.png) ![](docs/images/规格管理-03.png) |
| 供应管理 | ![](docs/images/供应管理.png) |
| Gap分析 | ![](docs/images/Gap分析.png) |
| 操作日志 | ![](docs/images/操作日志.png) |
| 导入导出 | ![](docs/images/导入导出.png) |


## 架构图

### 系统架构

```
┌─────────────────────────────────────────────────────────────────────┐
│                         用户浏览器 (Browser)                          │
│                    React 18 + TypeScript + Ant Design 5               │
│               ECharts 可视化  |  Axios HTTP 请求                      │
└──────────────────────────────┬──────────────────────────────────────┘
                               │  HTTP (/:80 或 :5173)
                               ▼
┌──────────────────────────────────────────────────────────────────────┐
│                         Nginx (前端静态资源 + 反向代理)                 │
│                                                                       │
│   location /          → /usr/share/nginx/html (React SPA 静态文件)    │
│   location /api/      → proxy_pass http://backend:8000                │
└──────────────────────────────┬──────────────────────────────────────┘
                               │  /api/* (RESTful JSON)
                               ▼
┌──────────────────────────────────────────────────────────────────────┐
│                      FastAPI 后端 (Python 3.10+)                      │
│                                                                       │
│   ┌──────────┐  ┌──────────────┐  ┌──────────────┐  ┌─────────────┐  │
│   │ Routers  │  │   Services   │  │   Schemas    │  │   Models    │  │
│   │ (20 个)  │  │  (业务逻辑)   │  │  (Pydantic)  │  │ (SQLAlchemy)│  │
│   └──────────┘  └──────────────┘  └──────────────┘  └──────┬──────┘  │
│                                                            │          │
│   ┌────────────────────┐          Huawei Cloud SDK ────────┤          │
│   │ APScheduler 定时器 │          (CCE 数据同步)            │          │
│   │ (cron 定时同步)     │                                    │          │
│   └────────────────────┘                                                 │
└────────────────────────────┬─────────────────────────────────────────┘
                             │  SQLAlchemy ORM
                             ▼
┌──────────────────────────────────────────────────────────────────────┐
│                        SQLite 数据库                                   │
│         (可替换为 PostgreSQL — 修改 config.py 中 DATABASE_URL)         │
│                                                                       │
│   regions │ clusters │ node_pools │ nodes │ businesses │ specs │ ... │
│   sync_schedules │ sync_snapshots │ sync_snapshot_node_pools │ ...   │
│   (共 18+ 张表，含关联表、审计日志、快照历史)                            │
└──────────────────────────────────────────────────────────────────────┘
```

### 前端组件架构

```
src/
├── api/                # Axios API 调用层 (19 个模块)
│   ├── syncSchedules.ts   # 定时同步配置
│   └── syncHistory.ts     # 趋势历史查询
├── components/         # 共享组件 (12 个)
│   ├── RegionSelector.tsx       # 全局区域选择器
│   ├── ResizableTitle.tsx       # 可拖拽列宽表头
│   └── ...
├── contexts/           # React Context (RegionContext)
├── hooks/              # 自定义 Hooks (useResizableColumns, useTreeWidth)
├── layouts/            # MainLayout (Sider + Header + Content)
├── pages/              # 页面组件 (11 个)
│   ├── Dashboard/      #   总览仪表盘
│   ├── Regions/        #   区域管理（含定时同步设置）
│   ├── Resources/      #   资源列表
│   ├── ResourceTrend/  #   资源趋势（区域/节点池/业务/规格四维度，集群合并单元格）
│   ├── Businesses/     #   业务管理
│   ├── Specs/          #   规格管理
│   ├── Supplies/       #   供应管理
│   ├── Gap/            #   Gap 分析
│   ├── Audit/          #   操作日志
│   ├── ImportExport/   #   导入导出中心
│   └── Trash/          #   回收站
├── types/              # TypeScript 类型定义
│   ├── index.ts        #   主类型 (~730 行)
│   └── sync.ts         #   同步 & 趋势类型
└── utils/              # 客户端工具
```

### 数据流

```
用户操作 → React Component → API 模块 (Axios) → Nginx 代理 → FastAPI Router
    → Service 业务逻辑 → SQLAlchemy Model → SQLite
    → JSON Response → Component State → Ant Design / ECharts 渲染
```

### 定时同步 & 趋势数据流

```
APScheduler (cron 触发) → sync_region_resources() → 华为云 CCE SDK
    → 写入 clusters/node_pools/nodes 表
    → 生成 SyncSnapshot (区域级快照)
    → 生成 SyncSnapshotNodePool (节点池级快照，含 business_ids)
    → 前端 ResourceTrend 页面查询 /api/sync-history/* 接口
    → ECharts 折线图 / Ant Design 动态列表格展示
```

---

## 前置条件

### 本地开发

| 依赖 | 最低版本 | 说明 |
|------|---------|------|
| **Python** | 3.10+ | 后端运行环境，推荐使用 `venv` 虚拟环境 |
| **Node.js** | 18+ | 前端构建工具链 |
| **npm** | 9+ | 随 Node.js 附带 |
| **pip** | 22+ | Python 包管理 |

### Docker 部署

| 依赖 | 最低版本 |
|------|---------|
| **Docker** | 20.10+ |
| **Docker Compose** | V2+ |

### Kubernetes 部署

| 依赖 | 最低版本 |
|------|---------|
| **Kubernetes** | 1.20+ |
| **kubectl** | 已配置集群访问 |
| **Ingress Controller** | nginx-ingress 或其他 |

### 华为云凭证（可选）

仅在使用 **CCE 数据同步功能** 时需要。不配置时系统所有其他功能正常运行。

| 环境变量 | 说明 |
|----------|------|
| `HUAWEI_AK` | 华为云 Access Key ID |
| `HUAWEI_SK` | 华为云 Secret Access Key |
| `HUAWEI_PROJECT_ID` | 华为云项目 ID（可选） |

---

## 部署

### 方式一：本地开发部署

**1. 克隆项目**

```bash
git clone <repository-url>
cd cce-resource-manager
```

**2. 启动后端**

```bash
cd backend
python -m venv venv

# Windows
.\venv\Scripts\activate
# Linux / macOS
source venv/bin/activate

pip install -r requirements.txt
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

**3. 启动前端**（新开终端）

```bash
cd frontend
npm install
npm run dev
```

**4. 访问服务**

| 服务 | 地址 |
|------|------|
| 前端界面 | http://localhost:5173 |
| 后端 API | http://localhost:8000 |
| API 文档 (Swagger) | http://localhost:8000/docs |

> 前端通过 Vite proxy 将 `/api` 请求代理到 `http://localhost:8000`。

---

### 方式二：Docker Compose 部署

**1. 配置环境变量**（可选）

在项目根目录创建 `.env` 文件：

```env
HUAWEI_AK=你的华为云AK
HUAWEI_SK=你的华为云SK
HUAWEI_PROJECT_ID=你的华为云项目ID
```

**2. 构建并启动**

```bash
docker compose up -d --build
```

**3. 访问服务**

| 服务 | 地址 |
|------|------|
| 前端界面 | http://localhost |
| 后端 API | http://localhost:8000 |
| API 文档 | http://localhost:8000/docs |

**4. 常用命令**

```bash
docker compose logs -f        # 查看日志
docker compose restart        # 重启服务
docker compose down           # 停止服务
docker compose down -v        # 停止并删除数据卷
```

---

### 方式三：Kubernetes 部署

**1. 构建并推送镜像**

```bash
docker build -t <registry>/dprm-backend:latest ./backend
docker push <registry>/dprm-backend:latest

docker build -t <registry>/dprm-frontend:latest ./frontend
docker push <registry>/dprm-frontend:latest
```

**2. 更新镜像地址** — 编辑 `k8s/backend.yaml` 和 `k8s/frontend.yaml` 中的 `image` 字段。

**3. 配置密钥** — 编辑 `k8s/infra.yaml` 中的 Secret 填入华为云凭证。

**4. 部署**

```bash
kubectl apply -f k8s/infra.yaml
kubectl apply -f k8s/backend.yaml
kubectl apply -f k8s/frontend.yaml
```

> 详细说明请参阅 [DEPLOY.md](DEPLOY.md)。

---

## 技术栈

| 层级 | 技术 | 版本 |
|------|------|------|
| **前端框架** | React + TypeScript | 18.2 / 5.3 |
| **UI 组件库** | Ant Design | 5.12 |
| **图表** | ECharts (echarts-for-react) | 5.4 |
| **构建工具** | Vite | 5.0 |
| **路由** | react-router-dom | 6.20 |
| **HTTP 客户端** | Axios | 1.6 |
| **后端框架** | FastAPI | 0.100+ |
| **ORM** | SQLAlchemy | 2.0 |
| **数据校验** | Pydantic | 2.x |
| **定时任务** | APScheduler | 3.10 |
| **数据库** | SQLite（可替换 PostgreSQL） | — |
| **云 SDK** | huaweicloudsdkcce | 3.x |
| **容器化** | Docker + Docker Compose | — |
| **编排** | Kubernetes | 1.20+ |

---

## 项目结构

```
├── backend/                     # 后端代码
│   ├── main.py                  # FastAPI 应用入口（CORS、路由注册、定时器生命周期）
│   ├── config.py                # 配置文件（数据库 URL、华为云凭证）
│   ├── database.py              # 数据库连接、自动建表、增量迁移、模拟数据初始化
│   ├── requirements.txt         # Python 依赖
│   ├── Dockerfile               # 后端 Docker 镜像
│   ├── models/                  # SQLAlchemy ORM 模型 (18 张表)
│   │   ├── region.py            #   区域
│   │   ├── cluster.py           #   CCE 集群
│   │   ├── node_pool.py         #   节点池 + NodePoolTag
│   │   ├── node.py              #   节点
│   │   ├── business.py          #   业务
│   │   ├── sub_process.py       #   子流程
│   │   ├── business_requirement.py  # 业务需求
│   │   ├── spec.py              #   规格基础库
│   │   ├── spec_replace_rule.py #   规格替换规则
│   │   ├── supply.py            #   供应
│   │   ├── supply_allocation.py #   供应分配
│   │   ├── production_resource_rate.py  # 产量关系
│   │   ├── audit_log.py         #   审计日志
│   │   ├── sync_schedule.py     #   定时同步配置
│   │   └── sync_snapshot.py     #   同步快照 + 节点池级明细
│   ├── schemas/                 # Pydantic 请求/响应模型 (19 个)
│   ├── routers/                 # API 路由 (20 个模块, 75 个端点)
│   │   ├── sync.py              #   华为云 CCE 手动同步
│   │   ├── sync_schedules.py    #   定时同步配置 CRUD
│   │   └── sync_history.py      #   趋势历史查询
│   ├── services/                # 业务逻辑层 (14 个)
│   │   ├── hw_cloud_sync.py     #   华为云 CCE SDK 数据同步
│   │   ├── sync_scheduler.py    #   APScheduler 定时调度 + 快照生成
│   │   ├── gap_service.py       #   Gap 分析引擎
│   │   └── ...
│   ├── utils/                   # 工具函数
│   └── tests/                   # 单元测试
├── frontend/                    # 前端代码
│   ├── package.json
│   ├── vite.config.ts           # Vite 配置 (含 API 代理)
│   ├── tsconfig.json            # TypeScript 配置
│   ├── index.html
│   ├── nginx.conf               # 生产环境 Nginx 配置
│   ├── Dockerfile               # 前端多阶段构建 Dockerfile
│   └── src/
│       ├── main.tsx             # React 入口
│       ├── App.tsx              # 路由定义 + ErrorBoundary
│       ├── api/                 # Axios API 模块 (19 个)
│       ├── components/          # 共享组件 (12 个)
│       ├── contexts/            # React Context
│       ├── hooks/               # 自定义 Hooks
│       ├── layouts/             # 布局组件
│       ├── pages/               # 页面组件 (11 个)
│       ├── types/               # TypeScript 类型定义
│       └── utils/               # 客户端工具
├── k8s/                         # Kubernetes 部署清单
│   ├── infra.yaml               # 基础设施 (PVC + Secret + Ingress)
│   ├── backend.yaml             # 后端 Deployment + Service
│   └── frontend.yaml            # 前端 Deployment + Service
├── docker-compose.yml           # Docker Compose 编排
├── docs/                        # 文档 & 截图
├── DEPLOY.md                    # 详细部署文档
├── CONTRIBUTING.md              # 贡献指引
├── CODE_OF_CONDUCT.md           # 行为准则
├── LICENSE                      # MIT 许可证
└── README.md                    # 本文件
```

---

## 数据模型

### 核心关系图

```
Region (1) ──── (N) Cluster (1) ──── (N) NodePool (1) ──── (N) Node
   │                    │
   │                    │ node_pool_tags (M:N)
   │                    │         │
   │               Business (1) ──┴── (N) BusinessRequirement
   │                    │                    ├─ target_date
   │                    │                    └─ source (manual/calculated)
   │               Supply (N) ──── (1) Region
   │                    │
   │                    └── SupplyAllocation (N)
   │
   ├── SyncSchedule (1:1)                    # 定时同步配置
   ├── SyncSnapshot (1:N)                    # 区域级快照历史
   │       └── SyncSnapshotNodePool (N:1)    # 节点池级快照明细
   │
   └── ProductionResourceRate (N) ──── (1) Business
```

### 核心表

| 表名 | 说明 | 关键字段 |
|------|------|----------|
| `regions` | 云区域 | `name`, `region_id` |
| `clusters` | CCE 集群 | `cluster_id`, `region_id` (FK) |
| `node_pools` | 节点池 | `custom_default_spec`, `default_spec`, `current_count`, `desired_count` |
| `nodes` | 节点 | `spec`, `private_ip`, `status` |
| `businesses` | 业务 | `name`, `owner`, `description` |
| `sub_processes` | 子流程 | `business_id` (FK), `name`, `sort_order` |
| `business_requirements` | 业务需求 | `target_date`, `source`, `spec`, `quantity` |
| `specs` | 规格基础库 | `name`, `cpu_cores`, `memory_gb`, `type` |
| `spec_replace_rules` | 替换规则 | `original_spec`, `replacement_spec`, `ratio` |
| `supplies` | 供应管理 | `supply_date`, `region_id`, `spec`, `available_quantity` |
| `supply_allocations` | 供应分配 | `requirement_source`, `allocated_quantity` |
| `production_resource_rates` | 产量关系 | `business_id`, `spec`, `output_per_unit_per_day` |
| `audit_logs` | 审计日志 | `operation`, `target_type`, `target_id` |
| `node_pool_tags` | 标签关联 | `node_pool_id`, `business_id` (M:N) |
| `sync_schedules` | 定时同步配置 | `region_id` (unique), `enabled`, `cron_expression` |
| `sync_snapshots` | 区域级快照 | `region_id`, `sync_time`, `cluster_count`, `node_pool_count`, `node_count`, `spec_distribution` |
| `sync_snapshot_node_pools` | 节点池级快照 | `snapshot_id` (FK CASCADE), `node_pool_id`, `node_count`, `spec`, `business_ids` |

---

## API 端点

所有接口返回标准 JSON 结构：`{ "code": 0, "data": ..., "message": "" }`

### 区域与资源

| 方法 | 路径 | 说明 |
|------|------|------|
| GET/POST | `/api/regions` | 区域列表 / 创建 |
| PUT/DELETE | `/api/regions/{id}` | 区域更新 / 删除 |
| GET | `/api/regions/{id}/clusters` | 区域下集群列表 |
| GET | `/api/regions/{id}/resources` | 区域下集群+节点池资源 |
| GET | `/api/clusters/{id}/node-pools` | 集群下节点池列表 |
| GET | `/api/node-pools/{id}/nodes` | 节点池下节点列表 |
| PUT | `/api/node-pools/{id}/tags` | 设置节点池标签 |
| PUT | `/api/node-pools/{id}/default-spec` | 修改节点池默认规格 |
| POST | `/api/node-pools/batch-tags` | 批量设置标签 |
| GET | `/api/resources/business-view` | 资源业务视图 |

### 业务与需求

| 方法 | 路径 | 说明 |
|------|------|------|
| GET/POST | `/api/businesses` | 业务列表 / 创建 |
| PUT/DELETE | `/api/businesses/{id}` | 业务更新 / 删除 |
| GET | `/api/businesses/with-requirements` | 业务列表（含需求） |
| GET/POST | `/api/businesses/{id}/requirements` | 业务需求列表 / 创建 |
| PUT/DELETE | `/api/businesses/{id}/requirements/{req_id}` | 需求更新 / 删除 |
| POST | `/api/businesses/{id}/requirements/batch` | 批量创建需求 |
| POST | `/api/businesses/{id}/requirements/import` | CSV 导入需求 |
| POST | `/api/businesses/{id}/calculate-requirement` | 产量计算生成需求 |
| GET/POST | `/api/businesses/{id}/sub-processes` | 子流程列表 / 创建 |
| GET | `/api/businesses/{id}/linked-resources` | 已关联资源 |
| POST | `/api/sub-processes/{id}/promote` | 子流程升级为业务 |
| POST | `/api/businesses/{id}/demote` | 业务降级为子流程 |

### 规格与替换规则

| 方法 | 路径 | 说明 |
|------|------|------|
| GET/POST | `/api/specs` | 规格列表 / 创建 |
| PUT/DELETE | `/api/specs/{id}` | 规格更新 / 删除 |
| GET | `/api/specs/{id}/usage` | 规格引用查询 |
| GET | `/api/specs/{id}/ref-check` | 规格删除前引用检查 |
| GET/POST | `/api/spec-replace-rules` | 替换规则列表 / 创建 |
| PUT/DELETE | `/api/spec-replace-rules/{id}` | 替换规则更新 / 删除 |

### 供应、Gap 与 Dashboard

| 方法 | 路径 | 说明 |
|------|------|------|
| GET/POST | `/api/supplies` | 供应列表 / 创建 |
| PUT/DELETE | `/api/supplies/{id}` | 供应更新 / 删除 |
| POST | `/api/supplies/preview-impact` | 供应影响预览 |
| GET | `/api/gap/all` | 全局 Gap 分析 |
| GET | `/api/gap/overview` | Gap 概览 |
| POST | `/api/gap/auto-allocate` | 触发全局自动分配 |
| GET | `/api/businesses/{id}/gap` | 业务级 Gap 分析 |
| GET/POST | `/api/businesses/{id}/allocations` | 查询 / 保存供应分配方案 |
| GET | `/api/dashboard/summary` | 仪表盘汇总数据 |
| GET | `/api/dashboard/pending-tasks` | 待处理任务列表 |

### 同步 & 趋势

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/sync` | 手动触发全量 CCE 同步（生成快照） |
| POST | `/api/sync/region/{id}` | 手动触发单 Region 同步（生成快照） |
| GET | `/api/sync/status` | 华为云 AK/SK 配置状态 |
| GET | `/api/sync-schedules` | 所有区域定时配置列表 |
| GET/POST | `/api/sync-schedules/{region_id}` | 获取 / 创建或更新定时配置 |
| DELETE | `/api/sync-schedules/{region_id}` | 删除配置并停止定时任务 |
| POST | `/api/sync-schedules/{region_id}/trigger` | 手动触发定时同步（立即执行） |
| GET | `/api/sync-history/region` | 区域维度趋势数据 |
| GET | `/api/sync-history/node-pool` | 节点池维度趋势（单节点池或 Region 全部节点池） |
| GET | `/api/sync-history/node-pools` | 节点池汇总趋势（按集群排序 `{time_points, node_pools}`） |
| GET | `/api/sync-history/business` | 业务维度趋势（单业务聚合节点数） |
| GET | `/api/sync-history/businesses` | 业务汇总趋势（全量 `{time_points, businesses}`） |
| GET | `/api/sync-history/specs` | 规格汇总趋势（按 NPU→GPU→CPU 排序 `{time_points, specs}`） |
| GET | `/api/sync-history/spec-distribution` | 规格分布明细（堆叠图数据） |

### 导入导出、审计与回收站

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/import` | 数据导入 |
| POST | `/api/import/preview` | 导入预览 |
| POST | `/api/import/diff` | 导入差异对比 |
| GET | `/api/export` | 数据导出 |
| GET | `/api/export/resource-demand-summary` | 资源需求汇总导出 |
| GET | `/api/search?q=` | 全局搜索 |
| GET | `/api/audit-logs` | 审计日志列表 |
| GET | `/api/audit-logs/stats` | 审计日志统计 |
| GET | `/api/trash` | 回收站列表 |
| POST | `/api/trash/{type}/{id}/restore` | 恢复已删除项目 |
| DELETE | `/api/trash/{type}/{id}` | 永久删除 |
| GET/POST | `/api/production-resource-rates` | 产量关系列表 / 创建 |
| PUT/DELETE | `/api/production-resource-rates/{id}` | 产量关系更新 / 删除 |

---

## 定时同步 & 快照机制

### 工作流程

```
APScheduler (后台线程)
    │
    ├── 启动时从 sync_schedules 表加载所有 enabled 配置
    ├── 按 cron_expression 注册定时任务 (max_instances=1 防并发)
    │
    ▼
定时任务触发
    │
    ├── sync_region_resources(region_id)     # 调用华为云 CCE SDK 同步
    │   ├── ListClusters → 写入 clusters 表
    │   ├── ListNodePools → 写入 node_pools 表（含 specs 明细）
    │   └── 清理远端已删除的资源
    │
    ├── 生成 SyncSnapshot（区域级）:
    │   ├── cluster_count / node_pool_count / node_count
    │   └── spec_distribution (各规格节点数 JSON)
    │
    └── 生成 SyncSnapshotNodePool（节点池级）:
        ├── node_pool_id / node_pool_name / cluster_name
        ├── spec (custom_default_spec > default_spec > spec)
        ├── node_count (current_count or desired_count)
        └── business_ids (从 node_pool_tags 实时查询)
```

### 手动同步同样生成快照

- `POST /api/sync` → 全量同步 + 快照
- `POST /api/sync/region/{id}` → 单 Region 同步 + 快照
- `POST /api/sync-schedules/{id}/trigger` → 定时系统中的手动触发 + 快照

---

## Gap 分析算法说明

### 资源聚合规则

节点池视为整体资源单元：
- **规格**：取 `custom_default_spec` → `default_spec` → `spec`
- **数量**：取 `current_count`，为 0 时取 `desired_count`

### 替换比例

替换规则中 `ratio` 表示：**1 台 original_spec = ratio 台 replacement_spec**。支持双向匹配。

### 需求来源隔离

手动需求（`source=manual`）和计算需求（`source=calculated`）严格分开，API 支持 `source` 参数。

### 自动分配（贪心算法）

优先级：同 Region 同规格 → 同 Region 替换折算 → 跨 Region 同规格 → 跨 Region 替换折算

---

## Changelog

### 2026-07 — 资源趋势增强

- 新增**规格维度**资源趋势：后端 `/api/sync-history/specs` 接口 + 前端图表/表格，按 NPU→GPU→CPU 排序
- 节点池趋势表格按**集群名称排序**并**合并单元格**显示，同一集群节点池聚合展示
- 合并单元格支持**分页**（按当前页独立计算 rowSpan）和**列过滤**（过滤后数据重新计算）
- 趋势表格新增**相邻变化量**显示（↑+N 绿色 / ↓-N 红色）与**趋势汇总列**（首尾时间点总变化量）
- 有变化的节点池行**加粗高亮**

### 2026-07 — P0/P1 全面优化

- **软删除支持**：Cluster / NodePool 增加 `is_deleted` / `deleted_at` 字段，查询过滤已删除记录，支持回收站恢复
- **前端色值**统一为华为云 Tiny3 控制台设计规范
- 统一**页面头部组件**（PageHeader）与全局样式，重构所有页面布局
- 事务安全加固、FK 索引优化、全局异常处理、全服务日志
- 同步快照 TTL 清理、图表导出 PNG、空状态统一、Docker 持久化修复
- 资源趋势功能**首次引入**（区域/节点池/业务三维度）

---

## 许可证

本项目基于 [MIT License](LICENSE) 开源。

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

---

## 参与贡献

欢迎贡献！请参阅 [CONTRIBUTING.md](CONTRIBUTING.md) 了解 DCO 签名、Fork 流程、代码规范和评审指引。参与本项目即表示您同意遵守 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) 中的行为准则。

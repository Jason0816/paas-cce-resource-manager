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

CCE Resource Manager（数据生产资源管理）是一个面向**华为云 CCE（Cloud Container Engine）**多 Region 集群资源的全栈管理平台。它帮助运维和业务团队统一掌握跨区域的计算资源供给与业务需求，自动计算资源缺口、提供替换方案建议，并通过可视化仪表盘直观展示全局资源状况。**该项目由华为云码道CodeArts规范驱动开发完成**

### 解决的核心问题

在多 Region、多集群、多业务的复杂场景下，运维团队通常面临以下挑战：

- **资源分散**：各 Region 的集群和节点池信息分散在不同控制台，缺乏统一视图。
- **需求匹配困难**：业务团队提出的资源需求（需要什么规格、多少台）与已开通资源之间的匹配完全靠人工梳理。
- **规格替换复杂**：当目标规格资源不足时，是否有可替代规格？替代比例是多少？人工计算容易出错。
- **供给能力不清**：未来可交付的供应资源何时到位？能否覆盖业务缺口？

本系统通过**自动化的 Gap 计算引擎**和**贪心分配算法**，精准解决以上问题。

### 核心功能

| 模块 | 功能 |
|------|------|
| **Dashboard 总览** | ECharts 可视化仪表盘：关键指标卡片、业务满足率柱状图、缺口趋势折线、业务排名条形图 |
| **区域管理** | Region CRUD、全局 Region 切换过滤、华为云 CCE 数据一键同步 |
| **资源列表** | 集群 → 节点池 → 节点三级层级展示，默认规格管理，业务标签批量配置 |
| **业务管理** | 业务 CRUD、多时间点多规格需求维护、产量计算自动生成需求 |
| **规格管理** | 全局规格基础库（CPU/内存）、规格替换规则（支持双向匹配）、引用校验 |
| **供应管理** | 按 Region + 规格 + 时间的可供应资源录入与管理 |
| **Gap 分析** | 双视角（已开通资源 / 引入供应后）、需求来源隔离、自动分配 + 人工调整 |
| **导入导出** | 多模块 JSON/CSV 导入导出、预览、覆盖/追加模式、事务保护 |
| **操作审计** | 关键操作自动记录、日志查看与过滤 |
| **回收站** | 软删除的业务和需求支持恢复 |

---
## 页面展示
1. 总览仪表盘
![](docs/images/总览仪表盘.png)

2. 区域管理
![](docs/images/区域管理.png)

3. 资源列表
![](docs/images/资源列表-01.png)
![](docs/images/资源列表-02.png)

4. 业务管理
![](docs/images/业务管理.png)

5. 规格管理
![](docs/images/规格管理-01.png)
![](docs/images/规格管理-02.png)
![](docs/images/规格管理-03.png)

6. 供应管理
![](docs/images/供应管理.png)

7. Gap分析
![](docs/images/Gap分析.png)

8. 操作日志
![](docs/images/操作日志.png)

9. 导入导出
![](docs/images/导入导出.png)


## 架构图

### 系统架构

```
┌─────────────────────────────────────────────────────────────────────┐
│                         用户浏览器 (Browser)                          │
│                    React 18 + TypeScript + Ant Design 5               │
│                    ECharts 可视化  |  Axios HTTP 请求                  │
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
│   │ (17 个)  │  │  (业务逻辑)   │  │  (Pydantic)  │  │ (SQLAlchemy)│  │
│   └──────────┘  └──────────────┘  └──────────────┘  └──────┬──────┘  │
│                                                            │          │
│                                        Huawei Cloud SDK ───┤          │
│                                        (CCE 数据同步)       │          │
└────────────────────────────┬─────────────────────────────────────────┘
                             │  SQLAlchemy ORM
                             ▼
┌──────────────────────────────────────────────────────────────────────┐
│                        SQLite 数据库                                   │
│         (可替换为 PostgreSQL — 修改 config.py 中 DATABASE_URL)         │
│                                                                       │
│   regions │ clusters │ node_pools │ nodes │ businesses │ specs │ ... │
│   (共 15+ 张表，含关联表和审计日志)                                     │
└──────────────────────────────────────────────────────────────────────┘
```

### 前端组件架构

```
src/
├── api/                # Axios API 调用层 (17 个模块，对应后端路由)
├── components/         # 共享组件 (RegionSelector, ErrorBoundary, GlobalSearch…)
├── contexts/           # React Context (RegionContext 全局区域状态)
├── hooks/              # 自定义 Hooks (useResizableColumns, useTreeWidth)
├── layouts/            # MainLayout (Sider 导航 + Header + 内容区)
├── pages/              # 页面组件
│   ├── Dashboard/      #   总览仪表盘 (ECharts 图表 + 缺口明细)
│   ├── Regions/        #   区域管理
│   ├── Resources/      #   资源列表 (层级表格，标签管理)
│   ├── Businesses/     #   业务管理 (需求维护 + 产量计算)
│   ├── Specs/          #   规格管理 (基础信息 + 替换规则)
│   ├── Supplies/       #   供应管理
│   ├── Gap/            #   Gap 分析 (双 Tab: Current Gap / Supply Gap)
│   ├── Audit/          #   操作日志
│   ├── ImportExport/   #   导入导出中心
│   └── Trash/          #   回收站
├── types/              # TypeScript 类型定义 (~730 行)
└── utils/              # 客户端工具 (requestCache)
```

### 数据流

```
用户操作 → React Component → API 模块 (Axios) → Nginx 代理 → FastAPI Router
    → Service 业务逻辑 → SQLAlchemy Model → SQLite
    → JSON Response → Component State → Ant Design / ECharts 渲染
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

仅在使用 **CCE 数据同步功能** 时需要。不配置时系统所有其他功能正常运行（使用模拟数据或手动录入）。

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

> 前端通过 Vite proxy 将 `/api` 请求代理到 `http://localhost:8000`，无需额外配置跨域。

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

**5. 访问服务** — 通过 Ingress 暴露的地址访问。

> 详细说明请参阅 [DEPLOY.md](DEPLOY.md)。

---

## 验证

### 后端验证

```bash
# 确认 API 服务正常
curl http://localhost:8000/api/regions

# 预期返回：
# {"code":0,"data":[...],"message":""}

# 查看 API 文档
# 浏览器访问 http://localhost:8000/docs
```

### 前端验证

浏览器访问前端地址，预期：

- **首次加载**：自动创建示例 Region、集群、节点池、业务数据。
- **Dashboard**：展示关键指标卡片和 ECharts 图表。
- **区域切换**：顶部下拉框可切换 Region，全局数据联动过滤。
- **资源列表**：展示集群 → 节点池的层级结构。

### Docker 验证

```bash
# 确认两个容器正常运行
docker compose ps

# 预期输出：dprm-backend 和 dprm-frontend 状态均为 Up
```

### K8s 验证

```bash
kubectl get pods -l app=dprm-backend
kubectl get pods -l app=dprm-frontend

# 预期：所有 Pod 状态为 Running
```

### 运行测试

```bash
cd backend
python -m pytest tests/ -v
```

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
| **数据库** | SQLite（可替换 PostgreSQL） | — |
| **云 SDK** | huaweicloudsdkcce | 3.x |
| **容器化** | Docker + Docker Compose | — |
| **编排** | Kubernetes | 1.20+ |

---

## 项目结构

```
├── backend/                     # 后端代码
│   ├── main.py                  # FastAPI 应用入口（CORS、路由注册）
│   ├── config.py                # 配置文件（数据库 URL、华为云凭证）
│   ├── database.py              # 数据库连接、自动建表、模拟数据初始化
│   ├── requirements.txt         # Python 依赖
│   ├── Dockerfile               # 后端 Docker 镜像
│   ├── models/                  # SQLAlchemy ORM 模型 (15 张表)
│   ├── schemas/                 # Pydantic 请求/响应模型
│   ├── routers/                 # API 路由 (17 个模块)
│   ├── services/                # 业务逻辑层
│   ├── utils/                   # 工具函数
│   └── tests/                   # 单元测试
├── frontend/                    # 前端代码
│   ├── package.json
│   ├── vite.config.ts           # Vite 配置 (含 API 代理)
│   ├── tsconfig.json            # TypeScript 配置
│   ├── index.html               # 入口 HTML
│   ├── nginx.conf               # 生产环境 Nginx 配置
│   ├── Dockerfile               # 前端多阶段构建 Dockerfile
│   └── src/
│       ├── main.tsx             # React 入口
│       ├── App.tsx              # 路由定义 + ErrorBoundary
│       ├── api/                 # Axios API 模块 (17 个)
│       ├── components/          # 共享组件
│       ├── contexts/            # React Context
│       ├── hooks/               # 自定义 Hooks
│       ├── layouts/             # 布局组件
│       ├── pages/               # 页面组件 (10 个)
│       ├── types/               # TypeScript 类型定义
│       └── utils/               # 客户端工具
├── k8s/                         # Kubernetes 部署清单
│   ├── infra.yaml               # 基础设施 (PVC + Secret + Ingress)
│   ├── backend.yaml             # 后端 Deployment + Service
│   └── frontend.yaml            # 前端 Deployment + Service
├── docker-compose.yml           # Docker Compose 编排
├── prompt.md                    # 原始需求 Prompt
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
                    │
                    │ node_pool_tags (M:N)         SpecReplaceRule
                    │                                     │
               Business (1) ──── (N) BusinessRequirement   │
                    │                    ├─ target_date     │
                    │                    └─ source          │
                    │                         (manual/calculated)
               Supply (N) ──── (1) Region
                    │
                    └── SupplyAllocation (N) ──── requirement_source

               ProductionResourceRate (N) ──── (1) Business
```

### 核心表

| 表名 | 说明 | 关键字段 |
|------|------|----------|
| `regions` | 云区域 | `name`, `region_id` (如 `cn-north-4`) |
| `clusters` | CCE 集群 | `cluster_id`, `region_id` (FK) |
| `node_pools` | 节点池 | `custom_default_spec`, `current_count`, `desired_count` |
| `nodes` | 节点 | `instance_spec`, `private_ip`, `status` |
| `businesses` | 业务 | `name`, `owner`, `description` |
| `business_requirements` | 业务需求 | `target_date`, `source` (manual/calculated), `spec`, `quantity` |
| `specs` | 规格基础库 | `name`, `cpu_cores`, `memory_gb` |
| `spec_replace_rules` | 替换规则 | `original_spec`, `replacement_spec`, `ratio`, `business_id` (可空=全局) |
| `supplies` | 供应管理 | `supply_date`, `region_id`, `spec`, `quantity` |
| `supply_allocations` | 供应分配 | `requirement_source`, `allocated_quantity` |
| `production_resource_rates` | 产量关系 | `business_id`, `spec`, `output_per_unit_per_day` |
| `audit_logs` | 审计日志 | `action`, `entity_type`, `entity_id`, `details` |
| `node_pool_tags` | 标签关联 | `node_pool_id`, `business_id` (M:N) |

---

## API 端点

所有接口返回标准 JSON 结构：`{ "code": 0, "data": ..., "message": "" }`

| 方法 | 路径 | 说明 |
|------|------|------|
| GET/POST | `/api/regions` | 区域列表 / 创建 |
| PUT/DELETE | `/api/regions/{id}` | 区域更新 / 删除 |
| POST | `/api/regions/{id}/sync` | 华为云 CCE 数据同步 |
| GET | `/api/regions/{id}/clusters` | 区域下集群列表 |
| GET | `/api/clusters/{id}/node-pools` | 集群下节点池列表 |
| PUT | `/api/node-pools/{id}/tags` | 设置节点池标签 |
| PUT | `/api/node-pools/{id}/default-spec` | 修改节点池默认规格 |
| POST | `/api/node-pools/batch-tags` | 批量设置标签 |
| GET/POST | `/api/businesses` | 业务列表 / 创建 |
| PUT/DELETE | `/api/businesses/{id}` | 业务更新 / 删除 |
| GET/POST | `/api/businesses/{id}/requirements` | 业务需求列表 / 创建 |
| GET | `/api/businesses/{id}/target-dates` | 获取所有需求时间点 |
| POST | `/api/businesses/{id}/calculate-requirement` | 目标产量计算生成需求 |
| GET | `/api/businesses/{id}/gap?mode=&source=&target_date=` | 业务 Gap 分析 |
| GET/POST | `/api/businesses/{id}/allocations` | 查询 / 保存供应分配方案 |
| GET/POST | `/api/specs` | 规格列表 / 创建 |
| GET | `/api/specs/{id}/usage` | 规格引用校验 |
| GET | `/api/specs/{id}/ref-check` | 规格删除前引用检查 |
| GET/POST | `/api/spec-replace-rules` | 替换规则列表 / 创建 |
| GET/POST | `/api/production-resource-rates` | 产量关系 CRUD |
| GET | `/api/supplies?region_id=` | 供应列表 |
| POST | `/api/supplies` | 新增供应 |
| GET | `/api/gap/all?mode=&source=&target_date=` | 全局 Gap 分析 |
| POST | `/api/gap/auto-allocate` | 触发全局自动分配 |
| GET | `/api/dashboard/summary?source=&target_date=` | 仪表盘汇总 |
| GET | `/api/audit-logs` | 审计日志列表 |
| POST | `/api/import` | 数据导入 |
| GET | `/api/export` | 数据导出 |
| GET | `/api/trash` | 回收站列表 |
| POST | `/api/trash/{type}/{id}/restore` | 恢复已删除项目 |
| GET | `/api/search?q=` | 全局搜索 |

---

## Gap 分析算法说明

### 节点池资源聚合规则

节点池视为整体资源单元：
- **规格**：取 `custom_default_spec`（手动设置） → `default_spec`（自动计算） → `spec`（节点池原始规格）
- **数量**：取 `current_count`（当前节点数），为 0 时取 `desired_count`（期望节点数）

### 替换比例

替换规则中的 `ratio` 表示：**1 台 original_spec = ratio 台 replacement_spec**。

示例：规则 `snt9b2 = 8 × g9r.4xlarge.4`，则 1 台 `snt9b2` 等效 8 台 `g9r.4xlarge.4`，87 台 `snt9b2` 可抵 696 台 `g9r.4xlarge.4`。

### 双向匹配

Gap 分析同时匹配正向和反向规则：
- **正向**：需求规格为 `original_spec` 时，查找 `replacement_spec` 的已分配资源
- **反向**：需求规格为 `replacement_spec` 时，查找 `original_spec` 的已分配资源，等价数量 = available × ratio

### 需求来源隔离

- 手动需求（`source=manual`）和计算需求（`source=calculated`）严格分开
- API 支持 `source` 参数（`all` / `manual` / `calculated`）
- `source=all` 时返回两个独立数据集，前端分别渲染

### 已开通资源 Gap（Current Gap）

- 数据源：业务已打标节点池，以默认规格 × 节点数量聚合
- 替换折算：基于该业务实际拥有的替换规格资源，双向匹配
- 输出：每个规格的满足率、缺口明细、所有替换方案

### 引入供应后 Gap（Supply Gap）

- 数据源：已开通资源分配 + 供应分配（仅 `supply_date <= target_date` 的供应）
- **自动分配**（贪心算法）：同 Region 同规格 → 同 Region 替换折算 → 跨 Region 同规格 → 跨 Region 替换折算
- **人工调整**：手动修改各条目分配数量，保存后实时刷新 Gap 结果
- 约束：分配总量不超过供应可用量，同一供应可分配给多个业务

---

## 许可证

本项目基于 [MIT License](LICENSE) 开源。

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

---

## 参与贡献

欢迎贡献！请参阅 [CONTRIBUTING.md](CONTRIBUTING.md) 了解 DCO 签名、Fork 流程、代码规范和评审指引。参与本项目即表示您同意遵守 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) 中的行为准则。

请帮我生成一个完整的前后端分离项目，用于管理华为云CCE多region的集群资源与业务资源需求。项目名称为“CCE Resource Manager”。技术栈要求：

- 前端：React 18 + TypeScript + Ant Design 5 + ECharts，使用 Vite 构建。
- 后端：Python 3.10+ + FastAPI + SQLAlchemy + SQLite（可轻松替换为 PostgreSQL），提供 RESTful API。
- 数据模型使用 SQLAlchemy ORM，Alembic 做数据库迁移（可选），初始可使用 SQLite 自动建表。
- 前后端代码放在同一仓库，`frontend/` 和 `backend/` 目录分隔。

## 核心功能需求

### 1. 区域管理
- 支持添加、编辑、删除 Region（字段：名称、Region ID（如 `cn-north-4`）、描述）。
- 页面顶部提供 Region 切换下拉框，选择后全局过滤展示该 Region 下的资源。
- 首次进入默认选中第一个 Region，若无 Region 则提示先添加。

### 2. 资源列表
- 在选定的 Region 下，展示以下三级资源（树形或层级表格）：
  - **CCE 集群列表**：集群名称、集群 ID、状态、创建时间。
  - **节点池列表**（属于某个集群）：节点池名称、节点池 ID、实例规格、当前节点数、期望节点数。
  - **节点列表**（属于某个节点池）：节点名称、节点 ID、实例规格、状态、私网 IP。
- 支持为每个节点池**添加业务标签**：提供一个可搜索的下拉选择框（标签列表来源于“业务管理”中维护的业务名称）。节点池可以同时有多个标签（多选），表示该节点池被哪些业务使用。
- 标签快速配置：支持批量选择多个节点池，统一设置/追加标签。
- 资源数据来源：后端应设计为可对接华为云 API 的接口层，但现阶段可使用 **模拟数据**（在数据库初始化时插入示例 Region、集群、节点池、节点），前端通过 API 读取。
- 集群、节点池、节点的规格字段需要明确存储，如 `c7.4xlarge.4`。

### 3. 业务管理
- 维护业务列表（名称、负责人、描述）。
- **3.1 资源总需求**：每个业务可以填写多个资源需求条目，每个条目包含：规格（如 `c7.4xlarge.4`）、数量（需要的实例数）。一个业务可有多个不同规格的需求。
- **3.2 可替换规格**：维护全局或按业务维度的**规格替换规则**。规则包含：原规格、替换规格、替换比例（浮点数，如 1.0 表示 1:1）。例如原规格 `c7.4xlarge.4` 可以用 `c9.4xlarge.4` 替换，比例为 1。在后续资源 gap 计算时，需考虑替换关系。
- **3.3 资源 Gap 查看**：
  - 展示每个业务在**所有 Region 的汇总**资源现状 vs 资源需求。
  - 现状 = 该业务标签在各个 Region 节点池中拥有的**实际规格及数量**（按节点池内节点数统计，且可以聚合不同集群中相同规格的节点数）。
  - 需求 = 业务填写的多规格需求数量。
  - 计算 Gap 时，先按规格直接匹配，对于无法直接满足的需求，按替换规则折算（例如某个规格不足时，用可替换规格补足，按比例换算）。最终展示每个业务的**需求满足率**和**缺口明细**（缺什么规格、缺多少、可能的替换方案）。
  - 页面设计：一个表格，行是业务，展开后显示该业务在各 Region 的拥有资源，以及总体 Gap 摘要；或者单独一个 Gap 分析页面，以业务为维度，显示需求清单、当前已分配清单、缺口清单。

### 4. 总览 Dashboard
- 以图表和卡片形式直观展示：
  - 各业务总资源需求（按规格分组的柱状图/饼图）。
  - 各业务当前已分配资源总览。
  - 业务资源满足率排名（缺口大的高亮）。
  - 全局资源缺口汇总：每个规格的总需求、总已分配、缺口。
- 支持按 Region 过滤（默认全部 Region 聚合）。
- 关键指标卡片：总业务数、总集群数、总节点数、总 CPU/内存 总需求量（如果规格对应有 CPU/内存映射的话，可在规格表中维护；简化版可以忽略，只显示实例数）。

### 额外优化建议（请一并实现）
- 规格基础库：维护一份“已知规格列表”，包含规格名称、CPU 核数、内存 GB，供业务需求选择和替换规则选择时引用，同时也用于 Dashboard 的容量计算。规格列表可通过配置或初始化脚本导入。
- 操作审计：记录关键操作（添加/修改 Region、集群、节点池标签、业务需求变更等）到审计表，并在页面上提供简单的操作日志查看。
- 数据导入导出：支持通过 JSON/CSV 导入初始资源清单和业务需求。
- 响应式设计，界面简洁专业。

## 数据模型要点
请根据以上功能设计合理的数据库表，至少包含：
- `regions`
- `clusters` (外键 region)
- `node_pools` (外键 cluster)
- `nodes` (外键 node_pool)
- `businesses`
- `business_requirements` (业务需求条目，外键 business, spec)
- `spec_replace_rules` (规格替换规则，可全局或关联业务)
- `node_pool_tags` (多对多关系，节点池 <-> 业务标签)
- `specs` (规格基础信息，可选)
- `audit_logs`

## API 设计
提供清晰的 RESTful API，例如：
- `GET/POST /api/regions`
- `GET /api/regions/{id}/clusters`
- `GET /api/clusters/{id}/node-pools`
- `GET /api/node-pools/{id}/nodes`
- `POST /api/node-pools/{id}/tags` (批量设置标签)
- `GET/POST /api/businesses`
- `GET/POST /api/businesses/{id}/requirements`
- `GET /api/businesses/{id}/gap` (返回该业务的全局 gap)
- `GET /api/spec-replace-rules`
- `GET /api/dashboard/summary` (总览数据)
- `GET /api/audit-logs`

所有接口返回标准 JSON 结构：`{ "code": 0, "data": ..., "message": "" }`。

## 前端页面路由
- `/regions` - 区域管理
- `/resources` - 资源列表（树形/层级视图）
- `/businesses` - 业务管理（列表、需求、替换规则、Gap 查看）
- `/gap` - 独立 Gap 分析页（业务缺口明细）
- `/dashboard` - 总览仪表盘
- `/audit` - 操作日志

全局布局包含顶部 Region 切换和导航菜单。

## 实现细节
- 前端使用 Ant Design 的 ProTable 或 Table 实现列表，Tree 或嵌套表格展示资源层级。
- Gap 计算逻辑在后端实现，确保性能，通过 SQL 查询和 Python 聚合完成。
- 规格替换计算采用贪心或简单匹配：先尽量使用原规格，不足时按替换规则比例转换。
- 模拟数据：在应用启动时自动插入 2 个 Region、每个 Region 2 个集群、每个集群 2-3 个节点池及若干节点；创建 3-4 个示例业务及其需求；创建若干替换规则；标签随机分配。
- 项目根目录提供 `README.md` 说明启动方式（前端 `npm install && npm run dev`，后端 `pip install -r requirements.txt && uvicorn main:app`）。
- 确保前后端联调无跨域问题（后端配置 CORS）。
- 代码注释清晰，遵循 TypeScript 和 Python 类型提示规范。

请生成完整可运行的项目代码，包含所有文件和目录。
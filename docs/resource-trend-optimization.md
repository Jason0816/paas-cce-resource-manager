# 资源趋势 - 节点池维度表格优化说明文档

## 概述

对 `frontend/src/pages/ResourceTrend/index.tsx` 进行了全面优化，在保留原有业务逻辑和接口请求的基础上，针对表格布局、数据分层、筛选检索、视觉提示和交互性能五大维度进行了增强。

---

## 一、表格滚动布局优化

### 1.1 固定左侧列 + 吸顶表头

**代码位置**: TrendTable 组件内 `nameCols` 定义 + Table 的 `sticky` 属性

**改动说明**:
- 所有名称列（集群、节点池、节点规格、分组标签）添加 `fixed: 'left'` 属性，横向滚动时固定不消失
- Table 组件添加 `sticky={{ offsetHeader: 0 }}` 使表头在页面滚动时永久吸顶
- 设置 `scroll={{ y: 500 }}` 限定表格可视高度，强制触发表头吸顶

### 1.2 时间列文字精简

**代码位置**: `formatTableTime` 函数

**改动说明**:
- 时间格式从原有的 `MM-DD HH:mm` 保持不变（原有已精简）
- 新增 `formatFullTime` 函数用于 Tooltip 中展示完整时间 `YYYY-MM-DD HH:mm:ss`
- 时间列 `width: 110`，自适应压缩列宽

### 1.3 迷你折线图列 + 明细列开关

**代码位置**: `Sparkline` 组件 (SVG) + TrendTable 内 `sparklineCol` + `showDetailColumns` state

**改动说明**:
- 新增 `Sparkline` 纯 SVG 组件，在表格单元格中渲染 80×26px 迷你折线图（无外部依赖，轻量高性能）
- 曲线向上为绿色 `#3AC295`，向下为红色 `#DE504E`；下方有渐变填充区域
- `showDetailColumns` 默认为 `false`（隐藏全部时间戳明细列），右上角 Switch 开关可一键展开/收起
- 折叠模式下自动显示「起始值」和「最终值」摘要列，提供关键信息概览
- 迷你折线图悬浮弹出 Popover 展示全周期关键数据摘要

**样式**:
```
┌──────────┬──────────┬──────────┬──────┬──────┬────────┐
│ 集群(fix)│节点池(fix)│规格(fix) │波动  │起始值│变化趋势 │
├──────────┼──────────┼──────────┼──────┼──────┼────────┤
│ cls-01   │ pool-a   │ S1       │ ╱╲╱  │  10  │ ↑ +5   │
└──────────┴──────────┴──────────┴──────┴──────┴────────┘
```

---

## 二、纵向数据分层与视觉优化

### 2.1 行分组折叠

**代码位置**: TrendTable 内 `groupDimension` state + `getGroupKey` + `groupRowSpans` + `allCollapsed` state

**改动说明**:
- 新增三种分组维度切换（Radio.Group 按钮组）：
  - **按节点规格**: 按 `__spec` 字段分组
  - **按业务前缀**: 提取节点池名称第一个 `-` 前的部分（如 `prod-pool-01` → `prod`）
  - **按资源状态**: 分为「闲置池 (0资源)」和「运行池」
- 分组列通过 `rowSpan` 合并单元格实现视觉分组效果
- `allCollapsed` 状态控制全局展开/折叠：折叠时每组仅显示第一行
- 「展开全部分组」/「折叠全部分组」按钮一键切换
- 切换分组维度时自动重置折叠状态为展开

### 2.2 闲置池视觉置灰

**代码位置**: TrendTable 内 `getRowClassName` + `onRow` inline style + CSS `<style>` 标签

**改动说明**:
- `EnhancedRow.__isIdle` 标记全周期数值恒为 0 的闲置节点池
- Idle 行通过 CSS class `trend-row-idle` 将文字颜色设为 `#bbb`，整体降低透明度至 45%
- 主页面筛选区新增「隐藏0资源闲置池」按钮，一键过滤闲置行，按钮上显示闲置池计数
- 列表悬停行整体高亮（Ant Design 默认行悬停效果）

### 2.3 表头排序

**代码位置**: TrendTable 内 `sortState` + `sortedData` + `handleTableChange`

**改动说明**:
- 集群、节点池、节点规格、起始值、最终值、变化趋势列均添加 `sorter: true`
- 字符串列按字典序排序，数值列按数值排序
- 排序与分组、筛选状态独立维护，切换时互不影响
- 显示排序提示 tooltip `showSorterTooltip={{ title: '点击排序' }}`

---

## 三、筛选、检索、视图联动能力

### 3.1 增强筛选区

**代码位置**: ResourceTrend 主页面 `searchText` / `specFilter` / `changeTypeFilter` / `hideIdle` / `gpuOnly` state + 第二行筛选区 UI

**改动说明**:
- **模糊搜索**: `Input` 输入框，支持实时检索节点池名称，带清除按钮
- **规格筛选**: `Select` 下拉框，选项从数据自动提取（仅 node_pools 维度显示）
- **变更类型筛选**: 下拉选择「全部类型/仅扩容/仅缩容/无变动」
- **快捷操作按钮**:
  - 「隐藏0资源闲置池」: 带闲置计数的 toggle 按钮
  - 「仅展示GPU节点池」: 规格名含 `gpu` 的节点池过滤（node_pools/ specs 维度）
  - 「重置筛选」: 一键清除所有筛选条件
- **筛选统计**: 实时显示原始数据量 → 筛选后数据量
- 筛选条件在切换维度时自动重置
- 无数据时展示 Empty 空状态 + 重置按钮引导

### 3.2 图表↔表格联动

**代码位置**: ResourceTrend 主页面 `highlightedKey` / `highlightedName` state + `handleTableRowHighlight` / `handleChartClick` 回调

**改动说明**:
- 点击表格任意一行 → 设置 `highlightedKey` → 图表自动高亮对应曲线（加粗线宽、放大圆点、其他曲线降透明度）
- 点击图表曲线 → 设置 `highlightedKey` → 表格自动滚动定位并高亮对应行（蓝色背景 `.trend-row-highlighted`）
- 点击已高亮项取消高亮，恢复全部显示
- 图表切换视图时，自动渲染当前筛选后的数据（`chartData`）

**高亮机制**:
- 表格: `getRowClassName` 返回 `trend-row-highlighted` class，背景色 `#e6f7ff`
- 图表: ECharts series 动态调整 `lineStyle.width`（高亮 3px / 普通 1.5px）、`symbolSize`、`opacity`（未高亮 0.15）

### 3.3 CSV 导出优化

**代码位置**: TrendTable 内 `handleExportCSV`

**改动说明**:
- 导出数据为 **当前筛选后 + 当前分页** 的可见数据（`displayData` 的当前页切片），非全量原始数据
- 导出列包含：名称列 + 分组列 + 摘要列（首值/末值/变化量）+ 当前可见的时间列
- 文件名包含维度和时间戳

---

## 四、数据视觉提示与悬浮详情

### 4.1 变化趋势列颜色分级

**代码位置**: `getTrendColor` 函数 + `TREND_GREEN_SCALE` / `TREND_RED_SCALE` 常量 + trendSummaryCol 渲染

**改动说明**:
- 根据 `totalDelta`（首末差值）在全量数据 `maxAbsDelta` 中的占比计算颜色深度
- 扩容（delta > 0）: 绿色渐变 `rgba(58,194,149, 0.08~0.40)`，涨幅越大越深
- 缩容（delta < 0）: 红色渐变 `rgba(222,80,78, 0.08~0.40)`，降幅越大越深
- 无变动（delta = 0）: 浅灰色背景 `rgba(0,0,0,0.02)`
- 带 1px 彩色边框区分变化方向
- 单元格悬浮 Tooltip 展示完整变更记录：每次变更的时间点、起始值→目标值、变化量

### 4.2 时间戳数值 Tooltip

**代码位置**: TrendTable 内 `timeCols` 的 `render` 函数

**改动说明**:
- 每个时间戳数值单元格包裹 `Tooltip`
- 悬浮展示：完整时间（YYYY-MM-DD HH:mm:ss）、当前资源数量、相邻时间点差值对比
- 单元格内显示当前值与相邻差值（绿色 ↑ 增 / 红色 ↓ 减）

---

## 五、性能与基础交互优化

### 5.1 分页功能

**代码位置**: TrendTable 内 `page` / `pageSize` state + Table `pagination` 属性

**改动说明**:
- 保留原有分页（默认 30 行/页），新增 20/50/100 可选页容量
- 分页切换时保持筛选条件不重置
- 数据源变更时自动重置到第一页
- 显示总计行数

### 5.2 列宽自适应

**代码位置**: 移除了原有的 `useResizableColumns` 自定义 hook

**改动说明**:
- 移除原有的 localStorage 持久化列宽 hook，简化列宽管理
- 每列设定固定 `width`，Ant Design 自动处理内容溢出与空白压缩
- `scroll={{ x: 'max-content' | 900 }}` 根据明细列显隐动态切换，扩大可视范围

---

## 六、新增 TypeScript 类型定义

| 类型 | 定义位置 | 说明 |
|------|---------|------|
| `GroupDimension` | 文件顶部类型区 | `'spec' \| 'prefix' \| 'status'` 分组维度 |
| `ChangeFilterType` | 文件顶部类型区 | `'all' \| 'expand' \| 'shrink' \| 'none'` 变更筛选 |
| `ResourceStatus` | 文件顶部类型区 | `'idle' \| 'running'` 资源状态 |
| `GroupDimensionOption` | 文件顶部类型区 | 分组维度选项 `{label, value}` |
| `TableSortState` | 文件顶部类型区 | 排序状态 `{columnKey, order}` |
| `EnhancedRow` | 文件顶部类型区 | 增强型表格行，包含 `__isIdle`/`__trendData`/`__totalDelta` 等计算字段 |
| `ChangeRecord` | 文件顶部类型区 | 变更记录 `{time, from, to, delta}` |
| `SparklineProps` | Sparkline 组件 | `{data, width?, height?}` |
| `TrendTableProps` | TrendTable 组件 | 新增 `onRowHighlight` / `highlightedKey` 联动属性 |
| `TrendChartProps` | TrendChart 组件 | 新增 `highlightedKey` / `onChartClick` 联动属性 |

---

## 七、代码结构变更汇总

| 区域 | 原行数 | 变更 | 功能 |
|------|--------|------|------|
| 导入区 | L1-21 | 扩展 | 新增 Input, Tooltip, Switch, Radio, Popover, 多个 Icon |
| 类型定义 | 无 | 新增 ~60 行 | 全部新增类型 |
| 常量 | L32-43 | 扩展 | 新增分组选项、变更类型选项、颜色分级等 |
| 工具函数 | 无 | 新增 ~50 行 | extractPrefix, isIdlePool, getGroupKey, getTrendColor, computeChangeRecords |
| Sparkline | 无 | 新增 ~40 行 | SVG 迷你折线图组件 |
| TrendTable | L49-299 | 全面重写 ~300 行 | 所有优化功能 |
| TrendChart | L306-438 | 修改 ~20 行 | 联动高亮支持 |
| ResourceTrend | L444-678 | 全面重写 ~250 行 | 新筛选区 + 联动状态 + 增强数据构建 |

---

## 八、注意事项

1. **未引入新依赖**: 迷你折线图使用纯 SVG 实现，无需安装 `@ant-design/plots`，避免增加构建体积
2. **向后兼容**: 区域维度、业务维度、规格维度表格保持原有逻辑不变，仅 node_pools 维度获得全部增强
3. **筛选状态保持**: 分页切换、分组折叠、维度切换时筛选条件不会被重置（切换到不同维度时条件自动重置）
4. **无 any 类型**: 所有新增和修改的代码均使用严格 TypeScript 类型，通过 `tsc --noEmit` 编译检查
5. **ECharts 联动**: 图表利用 `useMemo` 根据 `highlightedKey` 动态重建 option，通过 `notMerge` + `lazyUpdate` 实现高效更新

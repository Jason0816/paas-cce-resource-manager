# 华为云控制台 (Huawei Cloud Console) 设计系统规范

> **提取来源：** 容器镜像服务(SWR)控制台页面 HTML（含完整 Tiny UI v17 + CloudFramework 组件体系）
> **提取日期：** 2026-07-06
> **适用范围：** 所有基于 Tiny UI (ti3) 组件库的华为云控制台页面

---

## 目录

1. [风格总结与核心规则](#1-风格总结与核心规则)
2. [布局系统](#2-布局系统)
3. [配色方案](#3-配色方案)
4. [排版风格](#4-排版风格)
5. [导航栏与菜单栏专项规范](#5-导航栏与菜单栏专项规范)
6. [组件风格](#6-组件风格)
7. [图标与插图风格](#7-图标与插图风格)
8. [动效与交互](#8-动效与交互)
9. [设计令牌 (Design Tokens)](#9-设计令牌)
10. [CSS 变量完整索引](#10-css-变量完整索引)

---

## 1. 风格总结与核心规则

### 1.1 整体视觉风格

**企业级云管平台 — 简洁、克制、高效。** 以冷灰白为主基调、华为品牌蓝 (#5E7CE0) 为功能色，通过大量留白、细线分割和微弱阴影营造轻盈但稳重的专业感。组件圆角统一 (6px)，图标采用线性风格 (1px 描边)，整体遵循"少即是多"的极简原则。

### 1.2 核心设计规则

| # | 规则 | 说明 |
|---|------|------|
| **1** | **导航/菜单字体严格锁定** | 所有导航栏和菜单栏的字体、字号、颜色和交互状态必须严格遵循本规范第5章，不得在新增页面中偏离。导航是用户空间感知的核心，任何不一致都会造成认知断裂。 |
| **2** | CSS 变量优先 | 所有颜色、间距、字号、阴影必须通过 CSS 变量引用，禁止硬编码色值。支持亮/暗双主题切换。 |
| **3** | 12px 基准字号 | 正文基准为 12px（云控制台信息密度要求的行业标准），所有字号从设计令牌中选取，不自行定义。 |
| **4** | 6px / 8px 圆角体系 | 交互组件（按钮、输入框、卡片、下拉面板）统一使用 `--cf-border-radius-normal`(6px) 或 `--cf-border-radius-1`(8px)。 |
| **5** | 标题左对齐 + 无装饰 | 页面标题不加图标、不居中、不使用渐变色，纯文本左对齐；层级通过字号和颜色对比实现。 |
| **6** | 一级主要操作突出，二级弱化 | 主要按钮 filled（品牌蓝），次要按钮 outlined/ghost；删除等危险操作必须使用红色按钮且需要二次确认。 |
| **7** | 侧边栏一级选项可配图标 | 侧边导航一级菜单项使用线性 SVG 图标 (16×16 或 20×20)，颜色随文字状态联动。 |
| **8** | 响应式断点 1280px | 页面默认适配 ≥1280px 视口，低于该宽度时触发紧凑布局和汉堡菜单折叠。 |

### 1.3 独特设计决策

- **`data-cf-theme` 属性驱动主题**：`<html>` 标签上的 `data-cf-theme="default"` 控制亮色模式，框架层通过属性选择器覆写 CSS 变量值实现主题切换（非 class 切换）。
- **安全区域预留机制**：通过 `--cf-safearea-space-*` 系列变量为右侧固定面板预留空间 (36px)，避免内容被遮挡。
- **双导航体系**：顶部全局导航（Header 48px）+ 左侧服务导航（Sidebar 240px），各自独立，侧边栏不随页面滚动而移动 (position:sticky)。

---

## 2. 布局系统

### 2.1 主布局模式

```
┌──────────────────────────────────────────────────────────┐
│  Top Header (48px)                            fixed top  │
├────────┬─────────────────────────────────────┬───────────┤
│        │                                     │           │
│ Left   │  Main Content Area                  │  Right    │
│ Sidebar│  (flex-grow, min-width: 768px)      │  Sidebar  │
│ 240px  │                                     │  36px     │
│ sticky │                                     │  fixed    │
│        │                                     │           │
└────────┴─────────────────────────────────────┴───────────┘
```

| 属性 | 值 |
|------|-----|
| 布局方案 | Flexbox (`display:flex; align-items:flex-start`) |
| 最大内容宽度 | 无固定最大宽度，内容区弹性伸缩 |
| 内容区最小宽度 | 768px (`--ti-app-layout-left-view-default-min-width`) |
| 左侧边栏宽度 | **240px** (`--cf-sidebar-width` / `--ti-leftmenu-width`) |
| 顶部导航高度 | **48px** (`--cf-header-height`) |
| 右侧固定面板宽度 | **36px** (`--ti-fixed-right-space`) |
| 水平滚动预留 | 0px（默认无水平滚动条） |

### 2.2 间距与留白

| 场景 | 间距值 | 来源变量 |
|------|--------|---------|
| 内容区间距 | 16px | `app-layout-mt-16` |
| 卡片内边距 | 推断 16px–24px | Tiny UI 标准 |
| 表格单元格内边距 | 推断 8px–12px (水平) | Tiny UI 标准 |

### 2.3 响应式断点

| 断点 | 行为 |
|------|------|
| `≥1280px` | 完整布局：侧边栏展开 + 顶部导航全宽 |
| `<1280px` | 紧凑布局：内容区根据侧边栏状态调整，Header 宽度绑定到 `--ti-app-layout-left-view-min-width` |
| `<840px` | 最小内容区降为 0（全屏侧边栏模式），触发汉堡菜单 |

### 2.4 对齐方式

- 页面标题、卡片标题：**左对齐**
- 表格表头文字：**左对齐**（数值列可右对齐）
- 按钮组：**左对齐**或**右对齐**（表单底部常用右对齐）
- 空状态占位图：**居中**

---

## 3. 配色方案

> **说明：** 本系统同时支持亮色和暗色两种主题模式。以下标有 🌞 的为亮色模式值，标有 🌙 的为暗色模式值。取值来源为 CSS 变量定义。

### 3.1 品牌色 / 功能色

| 色阶 | 变量名 | 🌞 亮色值 | 用途 |
|------|--------|----------|------|
| Brand | `--ti-base-color-brand` | `#5E7CE0` | 主按钮、链接、激活态、选中态 |
| Brand-1 | `--ti-base-color-brand-1` | `#344899` | 主按钮 hover、链接 hover |
| Brand-2 | `--ti-base-color-brand-2` | `#526ECC` | 信息提示文本、品牌链接 |
| Brand-3 | `--ti-base-color-brand-3` | `#7693F5` | 浅色品牌元素 |
| Brand-4 | `--ti-base-color-brand-4` | `#96ADFA` | 暗背景链接 |
| Brand-5 | `--ti-base-color-brand-5` | `#BECCFA` | 信息提示边框 |
| Brand-6 | `--ti-base-color-brand-6` | `#E9EDFA` | 浅色品牌背景 |
| Brand-7 | `--ti-base-color-brand-7` | `#F2F5FC` | 极浅品牌背景、hover 态 |

### 3.2 语义色

| 语义 | 主色 | 文本色 | 背景色 | 边框色 |
|------|------|--------|--------|--------|
| **Error / 危险** | `#F66F6A` | `#DE504E` | `#FFEEED` | `#FFBCBA` |
| **Success / 成功** | `#50D4AB` | `#3AC295` | `#EDFFF9` | `#ACF2DC` |
| **Warning / 警告** | `#FA9841` | `#E37D29` | `#FFF3E8` | `#FFD0A6` |
| **Info / 信息** | `#5E7CE0` | `#526ECC` | `#EBF6FF` | `#BECCFA` |

### 3.3 背景色

| 场景 | 🌞 亮色值 | 对应变量 |
|------|----------|---------|
| **页面底层** | `#EEF0F5` / `#F5F5F5` | `--ti-base-color-bg` / `--cf-color-bg-page` |
| **卡片/容器白底** | `#FFFFFF` | `--ti-base-color-bg-6` / `--ti-color-bg-container-1` |
| **浅灰容器** | `#FAFAFA` | `--ti-base-color-bg-2` / `--cf-color-bg-container-default` |
| **输入框背景** | `#FFFFFF` | `--ti-base-color-bg-6` |
| **禁用态背景** | `#F5F5F6` | `--ti-base-color-bg-1` |
| **表头背景** | 推断 `#FAFAFA` | `--ti-common-color-bg-table-header` |
| **悬停高亮背景** | `#F2F5FC` | `--ti-color-bg-hover` |

### 3.4 文本颜色

| 层级 | 🌞 亮色值 | 对应变量 |
|------|----------|---------|
| **Primary / 正文** | `#252B3A` | `--ti-color-text-primary` |
| **Secondary / 辅助** | `#575D6C` | `--ti-color-text-secondary` |
| **Placeholder / 弱化** | `#8A8E99` | `--ti-color-text-placeholder` |
| **Disabled / 禁用** | `#ADB0B8` | `--ti-color-text-disabled` |
| **Link / 链接** | `#526ECC` | `--ti-color-text-link` |
| **Link Hover** | `#344899` | `--ti-color-text-link-hover` |
| **Inverse / 反色** | `#FFFFFF` | `--ti-color-text-inverse` |

### 3.5 边框与分割线

| 场景 | 🌞 亮色值 | 对应变量 |
|------|----------|---------|
| **默认边框** | `#ADB0B8` | `--ti-color-border-default` |
| **轻分割线** | `#DFE1E6` | `--ti-color-border-divider-1` |
| **容器边框** | `#F0F0F0` | `--ti-color-border-container-default` |
| **Hover 边框** | `#575D6C` | `--ti-color-border-hover` |
| **激活边框** | `#5E7CE0` | `--ti-color-border-active` |
| **禁用边框** | `#DFE1E6` | `--ti-color-border-disabled` |

### 3.6 阴影

| 层级 | 🌞 亮色值 | 对应变量 |
|------|----------|---------|
| **sm (轻微)** | `0 2px 12px 0 rgba(0,0,0,0.08)` 推断 | `--ti-common-shadow-1-down` |
| **md (中等)** | `0 2px 12px 0 rgba(0,0,0,0.16)` | `--cf-shadow-m-down` |
| **lg (较大)** | `0 4px 16px 0 rgba(0,0,0,0.08)` | `--cf-shadow-l-down` |
| **xl (最大)** | 推断 `0 8px 24px 0 rgba(0,0,0,0.12)` | `--cf-shadow-xl-down` |
| **左侧面板** | 推断 `2px 0 8px 0 rgba(0,0,0,0.08)` | `--ti-common-shadow-1-right` |

### 3.7 导航栏/菜单栏专用颜色

> 详见第5章导航栏专项规范。

---

## 4. 排版风格

### 4.1 字体栈 (font-family)

```
"Helvetica", "Arial", "PingFangSC-Regular", "Hiragino Sans GB",
"Microsoft YaHei", "微软雅黑", "Microsoft JhengHei"
```

> ⚠️ **导航栏和菜单栏使用相同字体栈**，不单独指定。

对应变量：`--cf-font-family` / `--ti-common-font-family`

### 4.2 字号层级

| 层级 | 字号 | 对应变量 | 用途 |
|------|------|---------|------|
| **3XL** | 推断 24px | `--cf-font-size-3xl` | 页面主标题（极少用） |
| **2XL** | 推断 20px | `--cf-font-size-2xl` | 大卡片标题 |
| **XL** | **18px** | `--cf-font-size-xl` | 页面标题、模态框标题 |
| **L** | **16px** | `--cf-font-size-l` | 卡片标题、章节标题 |
| **M** | **14px** | `--cf-font-size-m` | 导航菜单项、按钮文字、表头、标签 |
| **Base** | **12px** | `--cf-font-size-base` | **正文**、表格内容、表单标签、辅助文字 |
| **S** | 推断 10px | — | Badge、小标签（极少） |

### 4.3 导航/菜单专用字号

| 元素 | 字号 | 字重 | 对应变量 |
|------|------|------|---------|
| **顶部导航文字** | 14px | 400 | `--cf-font-size-m` / `--cf-font-weight-regular` |
| **顶部导航"控制台"标识** | 14px | 600 | `--cf-header-console-font-size/weight` |
| **侧边栏一级菜单** | 14px | 400 | `--ti-leftmenu-first-level-font-size` / `--cf-font-size-m` |
| **侧边栏二级菜单** | 14px | 400 | `--ti-leftmenu-second-level-font-size` / `--cf-font-size-m` |
| **侧边栏分组标题** | 12px | 400 | 推断 `--cf-font-size-base` |
| **下拉菜单项** | 14px | 400 | `--cf-menu-item-text-*` / `--cf-font-size-m` |
| **用户面板菜单** | 12px–14px | 400 | 多层混合 |

### 4.4 字重、行高、字间距

| 属性 | 值 | 对应变量 |
|------|-----|---------|
| Regular 字重 | **400** | `--cf-font-weight-regular` / `--ti-common-font-weight-regular` |
| Medium 字重 | **500** | `--ti-common-font-weight-medium` |
| Bold 字重 | **600** | `--cf-font-weight-bold` |
| Thin 字重 | 推断 300 | `--ti-common-font-weight-thin` |
| 正文行高 | 推断 1.5 | 行业标准 `line-height-number` |
| 标题行高 | 推断 1.3–1.4 | 更紧凑 |
| 字间距 | **0** (默认) | 无额外 letter-spacing |

### 4.5 标题与正文对比关系

| 对比维度 | h3/页面标题 | 正文 | 弱化文本 | 链接文本 |
|---------|-----------|------|---------|---------|
| 字号 | 16–18px | 12px | 12px | 12px |
| 字重 | 600 | 400 | 400 | 400 |
| 颜色 | `#252B3A` | `#252B3A` | `#8A8E99` | `#526ECC` |
| 与正文色差比 | — | 1:1 | ≈3:1 | ≈2.5:1 |

---

## 5. 导航栏与菜单栏专项规范

> ⚠️ **本章节为强制性规范。所有新增页面中的导航和菜单必须严格遵循。**

### 5.1 顶部全局导航栏 (Top Header)

#### 5.1.1 结构层级

```
┌──────────────────────────────────────────────────────────────────┐
│ [☰] [Logo 81×48] │ 控制台 [▼区域] │  [🔍全局搜索]    [···更多]  │
│ 服务列表                                     [🔔][？][🌐][👤]  │
│ 图标                                         消息 帮助 语言 账户 │
└──────────────────────────────────────────────────────────────────┘
```

#### 5.1.2 核心属性

| 属性 | 值 | 来源变量 |
|------|-----|---------|
| **高度** | **48px** | `--cf-header-height` |
| **🌞 背景色** | `#FFFFFF` | `--cf-header-bg-color` → `--cf-color-bg-navigation-default` |
| **🌙 背景色** | `#1A1A1A` | 同上暗色覆写 |
| **内边距** | 推断 0 16px | `--cf-header-space` / `--cf-header-layout-padding` |
| **底部分割线** | 推断 1px solid | 在 header-layout-content 上 |
| **底部阴影** | 无（纯分割线） | — |
| **position** | `fixed; top:0; left:0; z-index:850` | Tiny UI Layout |

#### 5.1.3 导航文字样式

| 状态 | 🌞 颜色 | 字号 | 字重 | 说明 |
|------|---------|------|------|------|
| **默认** | `#191919` | 14px | 400 | `--cf-color-text-navigation-default` |
| **悬停** | `#191919` | 14px | 400 | `--cf-color-text-navigation-hover` |
| **激活** | `#1476FF` | 14px | 400 | `--cf-color-text-navigation-active` |
| **禁用** | `#ADB0B8` 推断 | 14px | 400 | `--cf-color-text-navigation-disabled` |

#### 5.1.4 "控制台"文字特殊样式

| 属性 | 值 |
|------|-----|
| 字号 | 14px (`--cf-header-console-font-size`) |
| 字重 | 600 (`--cf-header-console-font-weight`) |
| SVG 图标右边距 | 推断 8px (`--cf-header-console-svg-margin-right`) |

#### 5.1.5 右侧图标按钮

| 元素 | 尺寸 | 默认颜色 | 悬停颜色 | 间距 |
|------|------|---------|---------|------|
| 搜索图标 | 20×20 (SVG) | `#575D6C` | `#5E7CE0` | — |
| 消息图标 | 20×20 (SVG) | `#575D6C` | `#5E7CE0` | — |
| 帮助图标 | 20×20 (SVG) | `#575D6C` | `#5E7CE0` | — |
| 语言切换 | 20×20 (SVG) | `#575D6C` | `#5E7CE0` | — |
| 用户头像 | 推断 28×28 (圆形) | — | — | — |
| 各图标间距 | 推断 12px–16px | — | — | `--cf-menus-margin-right` |

#### 5.1.6 Logo 区域

| 属性 | 值 |
|------|-----|
| SVG 尺寸 | 81×48 (中文) / 152×48 (英文) |
| 容器内边距 | 推断 `0 16px` |
| 与服务列表图标间距 | `--cf-logo-container-icon-menu-wrapper-margin` |

### 5.2 服务列表下拉面板 (Service List Menu)

#### 5.2.1 弹窗面板

| 属性 | 值 | 来源变量 |
|------|-----|---------|
| **🌞 背景色** | `#FFFFFF` | `--cf-menu-drop-bg-color` → `--cf-color-bg-navigation-overlay-default` |
| **🌙 背景色** | `#333333` | 同上暗色覆写 |
| **阴影** | `0 2px 12px 0 rgba(0,0,0,0.16)` | `--cf-menu-drop-shadow` → `--cf-shadow-m-down` |
| **圆角** | 推断 6px–8px | `--cf-menu-drop-radius` |
| **最小宽度** | 推断 240px | `--cf-menu-drop-wrapper-list-width-min` |
| **最大宽度** | 推断 480px | `--cf-menu-drop-wrapper-list-width-max` |
| **内边距** | 推断 8px | `--cf-menu-drop-wrapper-padding` |

### 5.3 顶部"更多"下拉菜单 (Menus Dropdown)

#### 5.3.1 菜单容器

| 属性 | 值 |
|------|-----|
| **🌞 背景** | `#FFFFFF` (`--cf-color-bg-overlay-default`) |
| **🌙 背景** | `#333333` |
| **阴影** | `--cf-shadow-m-down` |
| **圆角** | 6px (`--cf-border-radius-normal`) |
| **出现动效** | 推断淡入 + 向下展开 |

#### 5.3.2 菜单项

| 属性 | 值 | 来源 |
|------|-----|------|
| **高度** | 推断 32–36px | `--cf-menu-item-text-h` |
| **水平内边距** | 推断 12px–16px | `--cf-menu-item-text-padding-horizon` |
| **文字颜色（默认）** | `#191919` | `--cf-menu-item-text-color` → `--cf-color-text-navigation-default` |
| **文字颜色（悬停）** | `#191919` | `--cf-menu-item-text-color-hover` |
| **文字颜色（激活）** | `#1476FF` | `--cf-menu-item-text-color-active` |
| **文字颜色（禁用）** | `#ADB0B8` 推断 | `--cf-menu-item-text-color-disabled` |
| **字号** | 14px | `--cf-font-size-m` |
| **字重** | 400 | `--cf-font-weight-regular` |
| **悬停背景** | `#F5F5F5` 🌞 / 半透明白 🌙 | `--cf-menu-item-bg-color-hover` |
| **激活背景** | 浅蓝色 | `--cf-menu-item-bg-color-active` |

#### 5.3.3 子菜单展开箭头（多级菜单）

| 属性 | 值 |
|------|-----|
| **样式** | 右指三角 SVG (▶)，悬停变品牌蓝 |
| **位置** | 菜单项右侧，距右边缘 8px |
| **尺寸** | 推断 12×12 或 10×10 |
| **默认颜色** | `#575D6C` (`--ti-color-icon-default`) |
| **悬停颜色** | `#5E7CE0` (`--ti-color-icon-hover`) |
| **子菜单出现** | 父项悬停时展开，右对齐 |

#### 5.3.4 菜单分割线

| 属性 | 值 |
|------|-----|
| **颜色** | `#DFE1E6` (`--ti-color-border-divider-1`) |
| **样式** | 1px solid，左右带边距 |
| **上下间距** | 推断 4px |

### 5.4 左侧导航栏 (Left Sidebar / LeftMenu)

#### 5.4.1 侧边栏容器

| 属性 | 值 | 来源变量 |
|------|-----|---------|
| **宽度** | **240px** | `--cf-sidebar-width` / `--ti-leftmenu-width` |
| **🌞 背景** | `#FFFFFF` | `--cf-sidebar-panel-bg-color` / `--ti-leftmenu-container-bg-color` |
| **🌙 背景** | `#1A1A1A` 推断 | |
| **右边框/阴影** | 1px solid 分割线 + `--ti-common-shadow-1-right` | |
| **位置** | `position:sticky; top:48px` | 不随滚动 |
| **z-index** | 850 | |
| **内边距** | 推断 `0 var(--ti-leftmenu-panel-left-padding)` | |

#### 5.4.2 一级菜单项 (Level-1)

| 属性 | 默认态 | 悬停态 | 激活态 | 禁用态 |
|------|--------|--------|--------|--------|
| **背景色** | transparent | `--ti-leftmenu-item-bg-color-hover` (推断 `#F2F5FC`) | `--ti-leftmenu-item-selected-bg-color` (推断 `#E9EDFA`) | transparent |
| **文字颜色** | `--ti-leftmenu-item-text-color` (推断 `#252B3A`) | `--ti-leftmenu-item-text-color-hover` (推断 `#5E7CE0`) | `--ti-leftmenu-item-selected-text-color` (推断 `#5E7CE0`) | `#ADB0B8` |
| **字号** | 14px (`--ti-leftmenu-first-level-font-size`) | 同 | 同 | 同 |
| **字重** | 400 | 400 | **600** (推断) | 400 |
| **左侧激活指示条** | 无 | 无 | **3px 品牌蓝竖条** (`--ti-leftmenu-item-selected-border-left-color`) | 无 |
| **图标颜色** | `--ti-leftmenu-icon-color-nomal` (推断 `#575D6C`) | `--ti-leftmenu-icon-color-hover` (推断 `#5E7CE0`) | `--ti-leftmenu-icon-color-hover` | `#ADB0B8` |
| **高度** | 推断 36–40px | 同 | 同 | 同 |
| **水平内边距** | 推断 16px–20px | 同 | 同 | 同 |
| **项间距** | `--ti-leftmenu-level1-space-margin-bottom` (推断 2–4px) | | | |

#### 5.4.3 二级菜单项 (Level-2)

| 属性 | 默认态 | 悬停态 | 激活态 |
|------|--------|--------|--------|
| **背景色** | transparent | `--ti-leftmenu-second-level-bg-color` (推断 `#F5F5F6`) | 同悬停或稍深 |
| **文字颜色** | `--ti-common-color-text-secondary` (推断 `#575D6C`) | 推断 `#252B3A` | `#5E7CE0` |
| **字号** | 14px (`--ti-leftmenu-second-level-font-size`) | 同 | 同 |
| **左内边距** | 推断 36–44px（比一级多缩进） | 同 | 同 |
| **高度** | 推断 32–36px | 同 | 同 |
| **展开/折叠三角** | ▶ 朝右 / ▼ 朝下，颜色 `#575D6C` | `#5E7CE0` | — |

#### 5.4.4 分组标题 (Section Header)

| 属性 | 值 |
|------|-----|
| **文字颜色** | `#8A8E99` (弱化) |
| **字号** | 12px |
| **字重** | 400 |
| **内边距** | 推断 `12px 16px 4px` |

#### 5.4.5 侧边栏切换按钮

| 属性 | 值 |
|------|-----|
| **位置** | 侧边栏右边缘，垂直居中 |
| **尺寸** | `--ti-leftmenu-toggle-width` (推断 16–20px) × 80px |
| **背景** | 同侧边栏背景 |
| **图标** | ◀ 左指 / ▶ 右指箭头 |
| **展开态阴影** | `2px 0 2px rgba(0,0,0,.08)` |

#### 5.4.6 服务图标区域 (侧边栏顶部)

| 属性 | 值 |
|------|-----|
| **容器背景** | `--cf-sidebar-service-color-bg-default` |
| **图标尺寸** | 推断 24×24 或 32×32 |
| **图标默认色** | `--cf-sidebar-service-icon-color-icon-default` |
| **图标悬停色** | `--cf-sidebar-service-icon-color-icon-hover` (品牌蓝) |
| **图标激活态背景** | `--cf-sidebar-service-row-bg-color-active` |
| **图标圆角** | `--cf-sidebar-service-wrapper-icon-border-radius` |

#### 5.4.7 响应式行为（小屏折叠）

| 断点 | 行为 |
|------|------|
| `<1280px` | 侧边栏可由汉堡菜单触发显隐 |
| 折叠态 | 侧边栏 `width:0!important`，内容溢出隐藏 |
| 遮罩层 | 小屏下侧边栏展开时显示半透明遮罩 (`--cf-sidebar-wrapper-mask-bg-color`) |

### 5.5 右侧固定面板 (Right Sidebar)

| 属性 | 值 |
|------|-----|
| **宽度** | 36px (折叠) / 面板展开时更宽 |
| **背景** | 透明 / 浅色面板背景 |
| **位置** | `position:fixed; right:0; z-index:900` |
| **内含元素** | 云宝助手、帮助中心、配置清单、满意度评价、偏好设置 |
| **显示/隐藏过渡** | `--cf-right-sidebar-show-transition-duration` |

---

## 6. 组件风格

### 6.1 按钮 (Button)

基于 Tiny UI `ti3-btn-*` 体系：

| 类型 | CSS 类 | 背景 | 文字色 | 边框 | 字号 | 高度 |
|------|--------|------|--------|------|------|------|
| **主要** | `ti3-btn-primary` | `#5E7CE0` | `#FFFFFF` | 无 | 14px | 推断 32px |
| **主要 Hover** | — | `#344899` | `#FFFFFF` | 无 | — | — |
| **次要/默认** | `ti3-btn-default` | `#FFFFFF` | `#252B3A` | `#ADB0B8` | 14px | 推断 32px |
| **危险** | `ti3-btn-danger` | `#C7000B` | `#FFFFFF` | 无 | 14px | 推断 32px |
| **危险 Hover** | — | `#D64A52` / `#B12220` | `#FFFFFF` | 无 | — | — |
| **幽灵/无边框** | `ti3-btn-noborder` | transparent | `#526ECC` | 无 | 14px | 推断 32px |
| **大号** | `ti3-btn-large` | — | — | — | 14px | 推断 40px |
| **中号** | `ti3-btn-middle` | — | — | — | 14px | 推断 32px |
| **仅图标** | `ti3-btn-onlyIcon` | transparent | `#575D6C` | 无 | — | 推断 28px |
| **禁用态** | (属性) | `#F5F5F6` | `#ADB0B8` | `#DFE1E6` | — | — |

**按钮圆角：** `--cf-border-radius-normal` (6px)

### 6.2 输入框 / 选择框 / 文本域

| 属性 | 值 |
|------|-----|
| **背景** | `#FFFFFF` |
| **边框（默认）** | 1px solid `#ADB0B8` |
| **边框（悬停）** | 1px solid `#575D6C` |
| **边框（聚焦）** | 1px solid `#5E7CE0` |
| **边框（错误）** | 1px solid `#FFBCBA` |
| **边框（禁用）** | 1px solid `#DFE1E6` |
| **圆角** | 6px |
| **字号** | 12px (base) 或 14px (m) |
| **高度** | 推断 28–32px |
| **Placeholder 颜色** | `#8A8E99` |

### 6.3 卡片 (Card)

| 属性 | 值 |
|------|-----|
| **背景** | `#FFFFFF` |
| **边框** | 1px solid `#F0F0F0` 或无边框 + 阴影 |
| **圆角** | 6px–8px |
| **内边距** | 推断 16px–24px |
| **阴影** | 可选 `--ti-common-shadow-1-down` |
| **标题字号** | 16px, weight 600 |

### 6.4 表格 (Table)

基于 Tiny UI `ti3-table` 体系：

| 属性 | 值 |
|------|-----|
| **表头背景** | 推断 `#FAFAFA` |
| **表头字号** | 12px–14px, weight 500 |
| **表头文字颜色** | `#575D6C` |
| **表格行高度** | 推断 40–48px |
| **单元格内边距** | 推断 8px–12px (水平), 8px (垂直) |
| **行悬停背景** | `#F2F5FC` |
| **行选中背景** | `#E9EDFA` |
| **边框** | 水平分割线 `#DFE1E6` |
| **分页字号** | 12px |

### 6.5 标签页 (Tabs)

基于 Tiny UI `ti3-tabs` 体系：

| 属性 | 默认态 | 悬停态 | 激活态 |
|------|--------|--------|--------|
| **文字颜色** | `#575D6C` | `#252B3A` | `#5E7CE0` |
| **字号** | 14px | — | — |
| **下划线** | 无 | 无 | 2px solid `#5E7CE0` |
| **背景** | transparent | transparent | transparent |
| **项内边距** | 推断 `8px 16px` | — | — |
| **容器背景** | `--ti3-tab-container-bg-color` | | |
| **暗色模式 (card 型)** | `--ti-tab-dark-*` 系列变量控制 | | |

### 6.6 标签 / 徽标 (Tag / Badge)

| 类型 | 背景 | 文字色 | 字号 | 高度 | 圆角 |
|------|------|--------|------|------|------|
| **灰色标签** | `#F5F5F6` | `#575D6C` | 12px | 推断 22px | 6px |
| **蓝色标签** | `#E9EDFA` | `#526ECC` | 12px | 推断 22px | 6px |
| **红色标签** | `#FFEEED` | `#DE504E` | 12px | 推断 22px | 6px |
| **NEW 徽标** | `#C7000B` 推断 | `#FFFFFF` | 10px | — | 2px |

### 6.7 步骤条 (Steps)

| 属性 | 值 |
|------|-----|
| **方向** | 水平 (`ti3-steps-horizon`) |
| **已完成步骤** | 品牌蓝圆点 + 品牌蓝文字 |
| **当前步骤** | 品牌蓝圆点（实心）+ 品牌蓝加粗文字 |
| **未完成步骤** | 灰色圆点 + `#ADB0B8` 文字 |
| **连接线** | 1px solid `#DFE1E6`（完成段变品牌蓝） |
| **描述文字字号** | 12px |

### 6.8 模态框 (Modal)

| 属性 | 值 |
|------|-----|
| **背景** | `#FFFFFF` |
| **阴影** | `--cf-modal-content-shadow` |
| **圆角** | `--cf-modal-border-radius` (推断 8px) |
| **标题字号** | 18px, weight 600 |
| **内容字号** | 12px–14px |
| **遮罩层** | `rgba(0,0,0,0.4)` 推断 |

### 6.9 空状态 (Empty State)

| 属性 | 值 |
|------|-----|
| **容器** | `components-DataStatePlaceholder-*` |
| **插图** | 居中 SVG 灰色插图 |
| **标题文字** | `#252B3A`, 14px, weight 600 推断 |
| **描述文字** | `#8A8E99`, 12px |

---

## 7. 图标与插图风格

### 7.1 系统图标 (UI Icons)

| 属性 | 值 |
|------|-----|
| **风格** | **线性 (Stroke)**，面性仅用于品牌标识 |
| **描边宽度** | 1px（默认），统一使用 `stroke="currentColor"` |
| **圆角端点** | `stroke-linecap="round"`, `stroke-linejoin="round"` |
| **常用尺寸** | 16×16, 20×20, 24×24 |
| **默认颜色** | `#575D6C` (`--ti-color-icon-default`) |
| **悬停/激活颜色** | `#5E7CE0` (`--ti-color-icon-hover` / `--ti-color-icon-active`) |
| **禁用颜色** | `#ADB0B8` (`--ti-color-icon-disabled`) |
| **导航中图标尺寸** | 20×20（顶部导航）、16×16–20×20（侧边栏） |
| **导航中图标间距** | 图标与文字间距推断 8px |

### 7.2 服务图标 (Service Icons)

| 属性 | 值 |
|------|-----|
| **风格** | 面性扁平，每个服务有专属品牌色 |
| **画布** | 72×72 viewBox（渲染尺寸可变） |
| **品牌色变量** | `--ti-color-icon-service-{service-name}` |
| **色系** | 7 种预定义服务色 (`--ti-color-service-brand` ~ `--ti-color-service-7`) |

### 7.3 插画/空状态图

- 灰色调 SVG 插画
- 居中放置，上下留白充分
- 适用 `components-DataStatePlaceholder-*` 组件

---

## 8. 动效与交互

### 8.1 过渡参数

| 场景 | 时长 | 缓动函数 |
|------|------|---------|
| **右侧面板显隐** | `--cf-right-sidebar-show-transition-duration` (推断 300ms) | `--cf-right-sidebar-transition-timing-function` (推断 ease) |
| **下拉菜单展开** | 推断 150–200ms | ease-out |
| **工具提示出现** | 推断 150ms | ease |
| **Hover 颜色变化** | 推断 150ms | ease |
| **模态框打开** | 推断 200ms | ease-out |

### 8.2 常见状态变化规律

| 交互 | 变化内容 |
|------|---------|
| **hover (按钮)** | 背景色加深一阶，无缩放 |
| **hover (链接)** | 颜色从 `#526ECC` → `#344899`，无下划线（默认），悬停可出现下划线 |
| **hover (表格行)** | 整行背景变为 `#F2F5FC` |
| **hover (菜单项)** | 背景变为浅灰/浅蓝，文字可能变色 |
| **hover (图标)** | 颜色从 `#575D6C` → `#5E7CE0` |
| **focus (输入框)** | 边框变品牌蓝 `#5E7CE0`，可能出现浅蓝外发光 |
| **active (按钮)** | 背景色加深两阶 |
| **active (菜单项)** | 文字变品牌蓝，出现左侧指示条或背景色块 |
| **disabled** | 整体降至 40% 左右不透明度效果，鼠标变 `not-allowed` |

### 8.3 导航栏/菜单栏交互反馈细节

| 交互 | 顶部导航 | 侧边导航 | 下拉菜单 |
|------|---------|---------|---------|
| **hover 进入** | 浅灰背景（亮色）/ 半透明白（暗色），150ms | 浅蓝背景 `#F2F5FC` + 图标/文字变品牌蓝 | 浅灰背景，图标/文字不变 |
| **hover 离开** | 背景消失，150ms | 同 | 同 |
| **点击激活** | 文字变蓝 `#1476FF` | 左侧3px品牌蓝竖条 + 背景 `#E9EDFA` + 文字品牌蓝 + 字重加粗 | 文字变蓝，背景浅蓝 |
| **子菜单展开** | 父项悬停即展开，延迟 ~100ms | 点击展开/折叠，三角旋转 90° | 父项悬停时子菜单右侧出现 |
| **菜单关闭** | 鼠标移出区域后 ~100ms 关闭 | 点击其他项或外部区域关闭 | 点击外部或 Esc 关闭 |

---

## 9. 设计令牌 (Design Tokens)

### 9.1 令牌命名空间说明

本系统涉及三个命名空间层级：

| 前缀 | 含义 | 来源 |
|------|------|------|
| `--ti-base-color-*` | Tiny UI 基础色板（品牌、语义色原始值） | `tiny-var-1.0.1.css` |
| `--ti-color-*` | Tiny UI 语义化颜色（按用途） | 同上 |
| `--ti-common-*` | Tiny UI 公共令牌（间距、字号、圆角、阴影） | 同上 |
| `--cf-*` | CloudFramework 令牌（覆盖/扩展 Tiny UI，面向控制台场景） | `cf-theme-*.css` |
| `--ti-leftmenu-*` | 左侧菜单专用令牌 | Tiny UI Layout |
| `--ti3-tab-*` / `--ti3-table-*` | 组件级令牌 | Tiny UI Components |

### 9.2 建议设计令牌（导航/菜单专项）

以下令牌应在所有新增页面中复用，禁止硬编码：

```css
/* ===== 导航栏 ===== */
--nav-header-height: var(--cf-header-height);                    /* 48px */
--nav-header-bg: var(--cf-header-bg-color);                      /* #FFFFFF 🌞 */
--nav-header-text: var(--cf-color-text-navigation-default);      /* #191919 🌞 */
--nav-header-text-hover: var(--cf-color-text-navigation-hover);   /* #191919 🌞 */
--nav-header-text-active: var(--cf-color-text-navigation-active); /* #1476FF */
--nav-header-divider: var(--cf-color-border-divider-1);          /* #DFE1E6 */

/* ===== 侧边导航 ===== */
--nav-sidebar-width: var(--cf-sidebar-width);                    /* 240px */
--nav-sidebar-bg: var(--cf-sidebar-panel-bg-color);
--nav-sidebar-item-text: var(--ti-leftmenu-item-text-color);
--nav-sidebar-item-text-hover: var(--ti-leftmenu-item-text-color-hover);
--nav-sidebar-item-text-active: var(--ti-leftmenu-item-selected-text-color);
--nav-sidebar-item-bg-hover: var(--ti-leftmenu-item-bg-color-hover);
--nav-sidebar-item-bg-active: var(--ti-leftmenu-item-selected-bg-color);
--nav-sidebar-item-indicator: var(--ti-leftmenu-item-selected-border-left-color); /* 3px 蓝色竖条 */
--nav-sidebar-item-font-size: var(--ti-leftmenu-first-level-font-size); /* 14px */
--nav-sidebar-level2-font-size: var(--ti-leftmenu-second-level-font-size); /* 14px */
--nav-sidebar-icon-color: var(--ti-leftmenu-icon-color-nomal);
--nav-sidebar-icon-color-hover: var(--ti-leftmenu-icon-color-hover);

/* ===== 下拉菜单 ===== */
--menu-dropdown-bg: var(--cf-menu-drop-bg-color);
--menu-dropdown-shadow: var(--cf-menu-drop-shadow);              /* 0 2px 12px 0 rgba(0,0,0,0.16) */
--menu-dropdown-radius: var(--cf-menu-drop-radius);
--menu-item-height: var(--cf-menu-item-text-h);
--menu-item-text: var(--cf-menu-item-text-color);
--menu-item-text-hover: var(--cf-menu-item-text-color-hover);
--menu-item-text-active: var(--cf-menu-item-text-color-active);
--menu-item-bg-hover: var(--cf-menu-item-bg-color-hover);
--menu-item-bg-active: var(--cf-menu-item-bg-color-active);
--menu-item-font-size: var(--cf-font-size-m);                    /* 14px */
--menu-item-padding-h: var(--cf-menu-item-text-padding-horizon);
--menu-divider-color: var(--cf-color-border-divider-1);

/* ===== 通用交互 ===== */
--nav-transition-duration: 150ms;
--nav-transition-easing: ease;
```

### 9.3 完整 CSS 变量分类索引

#### 色彩

| 类别 | 关键变量 | 值 (🌞) |
|------|---------|--------|
| 品牌主色 | `--ti-base-color-brand` | `#5E7CE0` |
| 品牌深色 | `--ti-base-color-brand-1` | `#344899` |
| 品牌链接 | `--ti-base-color-brand-2` | `#526ECC` |
| 正文 | `--ti-color-text-primary` | `#252B3A` |
| 辅助文字 | `--ti-color-text-secondary` | `#575D6C` |
| 占位/弱化 | `--ti-color-text-placeholder` | `#8A8E99` |
| 禁用文字 | `--ti-color-text-disabled` | `#ADB0B8` |
| 链接文字 | `--ti-color-text-link` | `#526ECC` |
| 页面背景 | `--ti-base-color-bg` | `#EEF0F5` |
| 错误 | `--ti-base-color-error` | `#F66F6A` |
| 成功 | `--ti-base-color-success` | `#50D4AB` |
| 警告 | `--ti-base-color-warn` | `#FA9841` |
| 导航背景 | `--ti-color-bg-navigation-1` | `#282B33` |
| 导航深背景 | `--ti-color-bg-navigation-2` | `#181818` |

#### 字体

| 变量 | 值 |
|------|-----|
| `--cf-font-family` | `"Helvetica","Arial","PingFangSC-Regular","Hiragino Sans GB","Microsoft YaHei","微软雅黑","Microsoft JhengHei"` |
| `--cf-font-size-base` | `12px` |
| `--cf-font-size-m` | `14px` |
| `--cf-font-size-l` | `16px` |
| `--cf-font-size-xl` | `18px` |
| `--cf-font-weight-regular` | `400` |
| `--cf-font-weight-bold` | `600` |

#### 圆角

| 变量 | 值 | 用途 |
|------|-----|------|
| `--cf-border-radius-normal` | `6px` | 按钮、输入框、卡片、标签、菜单项 |
| `--cf-border-radius-1` | `8px` | 模态框、大面板、搜索框 |

#### 阴影

| 变量 | 值 (🌞) |
|------|--------|
| `--cf-shadow-m-down` | `0 2px 12px 0 rgba(0,0,0,0.16)` |
| `--cf-shadow-l-down` | `0 4px 16px 0 rgba(0,0,0,0.08)` |
| `--cf-shadow-m-left` | 推断 `-2px 0 12px 0 rgba(0,0,0,0.08)` |
| `--cf-shadow-m-right` | 推断 `2px 0 12px 0 rgba(0,0,0,0.08)` |

#### 间距/尺寸

| 变量 | 值 | 用途 |
|------|-----|------|
| `--cf-header-height` | `48px` | 顶部导航高度 |
| `--cf-sidebar-width` | `240px` | 左侧导航宽度 |
| `--ti-common-space-base` | 推断 `8px` | 基础间距单位 (1×) |
| `--ti-common-space-2x` | 推断 `16px` | 2倍间距 |
| `--ti-common-space-4x` | 推断 `32px` | 4倍间距 |
| `--ti-common-space-6x` | 推断 `48px` | 6倍间距 |

---

## 10. CSS 变量完整索引

> 以下列出页面中最常用的 CSS 变量全路径映射，便于开发者快速查阅。

### 10.1 导航/菜单相关变量速查

```
cf-header-height                        → 48px
cf-header-bg-color                      → #FFFFFF (🌞) / #1A1A1A (🌙)
cf-header-color                         → #191919 (🌞) / #E6E6E6 (🌙)
cf-color-text-navigation-default        → #191919 / #E6E6E6
cf-color-text-navigation-hover          → #191919 / #E6E6E6
cf-color-text-navigation-active         → #1476FF / #5291FF
cf-color-text-navigation-disabled       → (推断 #ADB0B8)
cf-color-bg-navigation-default          → #FFFFFF / #1A1A1A
cf-color-bg-navigation-hover            → #F5F5F5 / hsla(0,0%,100%,0.1)
cf-color-bg-navigation-overlay-default  → #FFFFFF / #333333
cf-color-bg-navigation-overlay-hover    → (推断 #F5F5F5)
cf-color-bg-navigation-primary-active   → (推断 #E9EDFA)
cf-color-icon-navigation-default        → #575D6C
cf-color-icon-navigation-hover          → #7693F5
cf-color-icon-navigation-active         → #7693F5
cf-color-icon-navigation-disabled       → #575D6C
cf-color-border-navigation-default      → (推断 #DFE1E6)
cf-color-border-navigation-hover        → (推断 #575D6C)
cf-color-border-navigation-divider-1    → (推断 #DFE1E6)
cf-color-bg-menu                        → #C7000B (菜单中特殊红色背景)
cf-menu-drop-bg-color                   → #FFFFFF / #333333
cf-menu-drop-shadow                     → 0 2px 12px 0 rgba(0,0,0,0.16)
cf-menu-drop-radius                     → (推断 6px)
cf-menu-item-text-color                 → #191919
cf-menu-item-text-color-hover           → (推断 #191919)
cf-menu-item-text-color-active          → (推断 #1476FF)
cf-menu-item-text-color-disabled        → (推断 #ADB0B8)
cf-menu-item-bg-color-hover             → (推断 #F5F5F5)
cf-menu-item-bg-color-active            → (推断 #E9EDFA)
cf-sidebar-width                        → 240px
cf-sidebar-panel-bg-color               → (推断 #FFFFFF)
cf-sidebar-border-color                 → (推断 #DFE1E6)
cf-sidebar-service-width                → (推断 240px, 含左侧图标区)
cf-sidebar-service-icon-color-icon-default → (推断 #575D6C)
cf-sidebar-service-icon-color-icon-hover  → (推断 #5E7CE0)
```

### 10.2 通用颜色变量速查

```
ti-base-color-brand                     → #5E7CE0
ti-base-color-brand-1                   → #344899
ti-base-color-brand-2                   → #526ECC
ti-base-color-brand-3                   → #7693F5
ti-base-color-brand-4                   → #96ADFA
ti-base-color-brand-5                   → #BECCFA
ti-base-color-brand-6                   → #E9EDFA
ti-base-color-brand-7                   → #F2F5FC
ti-base-color-common                    → #252B3A
ti-base-color-common-1                  → #575D6C
ti-base-color-common-2                  → #8A8E99
ti-base-color-common-3                  → #ADB0B8
ti-base-color-common-4                  → #DFE1E6
ti-base-color-bg                        → #EEF0F5
ti-base-color-bg-1                      → #F5F5F6
ti-base-color-bg-2                      → #FAFAFA
ti-base-color-error                     → #F66F6A
ti-base-color-error-text                → #DE504E
ti-base-color-error-bg                  → #FFEEED
ti-base-color-error-border              → #FFBCBA
ti-base-color-success                   → #50D4AB
ti-base-color-success-text              → #3AC295
ti-base-color-success-bg                → #EDFFF9
ti-base-color-success-border            → #ACF2DC
ti-base-color-warn                      → #FA9841
ti-base-color-warn-text                 → #E37D29
ti-base-color-warn-bg                   → #FFF3E8
ti-base-color-warn-border               → #FFD0A6
```

---

## 附录 A: 页面结构 DOM 层级树

```
<html lang="zh-CN" data-cf-theme="default">
  <body class="ng-tns-0-0">
    <!-- ═══ 顶部导航 ═══ -->
    <header class="js-cf-header modules-header-cf-header-container">
      <div class="modules-header-cf-header-layout cf-theme-customization-header-layout">
        <!-- 左侧：汉堡菜单 + Logo + "控制台" + 区域选择 -->
        <!-- 右侧：搜索 + 更多菜单 + 消息 + 帮助 + 语言 + 用户 -->
      </div>
      <!-- 浏览器升级提醒条 -->
    </header>

    <!-- ═══ 左侧导航 ═══ -->
    <aside class="js-cf-sidebar modules-layout-module-sidebar-mini">
      <div class="ti3-leftmenu-container">
        <div class="ti3-leftmenu-panel-container">
          <div class="ti3-leftmenu-panel">
            <!-- 服务图标 (ti3-leftmenu-head) -->
            <!-- 一级菜单项 (ti3-leftmenu-level1 > ti3-leftmenu-level1-item > ti3-leftmenu-link) -->
            <!--   二级菜单项 (ti3-leftmenu-level2 > ti3-leftmenu-level2-link) -->
          </div>
        </div>
      </div>
    </aside>

    <!-- ═══ 主内容区 ═══ -->
    <main class="app-layout-content">
      <router-outlet></router-outlet>
      <!-- 实际页面内容：面包屑 + 标题 + 卡片/表格/表单 -->
    </main>

    <!-- ═══ 右侧固定面板 ═══ -->
    <aside class="js-cf-rightSidebar modules-right-sidebar-cf-right-sidebar-container">
      <!-- 云宝助手、帮助、配置、清单、评价、偏好设置 -->
    </aside>
  </body>
</html>
```

## 附录 B: 页面开发检查清单

在开发或修改任何新页面时，请逐项确认：

- [ ] 字体栈使用 `--cf-font-family` 变量，不自行指定
- [ ] 字号从令牌层级中选取（12/14/16/18px），不自定义
- [ ] 所有颜色通过 CSS 变量引用，支持亮/暗双主题
- [ ] 导航栏使用 `--cf-header-*` 系列变量
- [ ] 侧边栏使用 `--ti-leftmenu-*` 和 `--cf-sidebar-*` 系列变量
- [ ] 下拉菜单使用 `--cf-menu-*` 系列变量
- [ ] 按钮使用 `ti3-btn-*` 标准类名
- [ ] 圆角使用 `--cf-border-radius-normal` (6px) 或 `--cf-border-radius-1` (8px)
- [ ] 阴影使用 `--cf-shadow-*-*` 或 `--ti-common-shadow-*-*` 变量
- [ ] 图标统一为线性风格 (stroke="currentColor")，颜色通过变量控制
- [ ] 交互状态 (hover/focus/active/disabled) 覆盖完整
- [ ] 空状态使用标准 `components-DataStatePlaceholder-*` 组件
- [ ] 响应式断点 ≥1280px 测试通过
- [ ] `data-cf-theme` 属性正确设置以支持主题切换

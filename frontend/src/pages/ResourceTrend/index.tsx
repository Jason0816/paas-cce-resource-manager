/** 资源趋势图页面 — 支持区域 / 节点池 / 业务 / 规格四个维度汇总趋势
 *
 * v2 优化说明：
 *  - 表格固定左侧列 + 吸顶表头
 *  - 时间列精简为 MM-DD HH:mm 并可一键隐藏/展开
 *  - 迷你折线图列展示全周期波动
 *  - 支持按规格/业务前缀/资源状态分组折叠
 *  - 闲置池视觉置灰 + 一键隐藏
 *  - 趋势列颜色分级 + Tooltip 详情
 *  - 筛选区：模糊搜索、规格筛选、变更类型筛选、GPU 筛选
 *  - 表格↔图表联动高亮
 *  - 导出 CSV 仅导出当前筛选后的数据
 */

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Select, DatePicker, Card, Spin, Empty, Space, Alert, Button,
  Segmented, Table, Tag, Input, Tooltip, Switch, Radio, Popover,
  Dropdown, Pagination,
} from 'antd';
import {
  ReloadOutlined, LineChartOutlined, TableOutlined, DownloadOutlined,
  SearchOutlined, FilterOutlined, ClearOutlined, EyeInvisibleOutlined,
} from '@ant-design/icons';
import ReactECharts from 'echarts-for-react';
import { syncHistoryApi } from '../../api/syncHistory';
import PageHeader from '../../components/PageHeader';
import { useSearchParams } from 'react-router-dom';
import { useRegion } from '../../contexts/RegionContext';
import { useResponsive } from '../../hooks/useResponsive';
import { trendAxisTooltip } from '../../utils/chartTooltip';
import { MobileCard, MobileCardList } from '../../components/MobileCardList';
import type {
  TrendDimension, ViewMode, TrendGranularity, TrendQueryParams, TrendSortKey, ResourceType,
  BusinessSpecBreakdown,
  NodePoolsTrendResponse, BusinessesTrendResponse,
  SpecsTrendResponse,
} from '../../types/sync';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import type { ColumnsType } from 'antd/es/table';

const { RangePicker } = DatePicker;

// ════════════════════════════════════════════════════════════
// 类型定义
// ════════════════════════════════════════════════════════════

/** 节点池行分组维度 */
type GroupDimension = 'spec' | 'cluster' | 'status';

/** 变更筛选类型 */
type ChangeFilterType = 'all' | 'expand' | 'shrink' | 'none';

/** 资源状态 */
type ResourceStatus = 'idle' | 'running';

/** 分组维度选项 */
interface GroupDimensionOption {
  label: string;
  value: GroupDimension;
}

/** 增强型节点池行数据 — 在 raw row 基础上附加计算字段 */
interface EnhancedRow {
  __key: string;
  __name: string;
  __cluster: string;
  __spec: string;
  /** 规格类型（NPU/GPU/CPU，仅 specs 维度使用） */
  __type?: string;
  /** 单台节点卡数（仅 specs 维度的 GPU/NPU 规格有值）；总卡数 = 节点数 × 该值 */
  __cardCount?: number;
  /** 卡型号（仅 specs 维度的 GPU/NPU 规格有值） */
  __cardModel?: string;
  /** 业务维度的资源类型：CPU=通算 / AI=智算 / ALL=未拆分 */
  __resourceType?: ResourceType;
  /** 业务智算行的总卡数序列（与 timePoints 对齐） */
  __cards?: number[];
  /** 业务智算行的规格明细（展开后展示） */
  __specBreakdown?: BusinessSpecBreakdown[];
  /** 从节点池名称提取的前缀 */
  __prefix: string;
  /** 资源状态：idle=全周期恒为0，running=有过非零值 */
  __status: ResourceStatus;
  /** 是否为闲置池 */
  __isIdle: boolean;
  /** 完整时序数据（按 timePoints 顺序） */
  __trendData: number[];
  /** 首个时间点数值 */
  __firstValue: number;
  /** 末个时间点数值 */
  __lastValue: number;
  /** 首末差值 */
  __totalDelta: number;
  /** 各时间点原始数值 */
  [timePoint: string]: number | string | boolean | number[] | BusinessSpecBreakdown[] | undefined;
}

/** 变更记录 */
interface ChangeRecord {
  time: string;
  from: number;
  to: number;
  delta: number;
}

// ════════════════════════════════════════════════════════════
// 常量
// ════════════════════════════════════════════════════════════

const DIMENSION_OPTIONS: { label: string; value: TrendDimension }[] = [
  { label: '节点池', value: 'node_pools' },
  { label: '业务', value: 'businesses' },
  { label: '规格', value: 'specs' },
];

const LINE_COLORS = [
  '#5E7CE0', '#12B76A', '#F79009', '#6E51E0',
  '#E61C81', '#0BB8B2', '#5E7CE0', '#F04438',
  '#F759AB', '#5CB300', '#08979C', '#D4380D', '#391085',
  '#33BCF2', '#FFB700',
];

const GROUP_DIMENSION_OPTIONS: GroupDimensionOption[] = [
  { label: '按集群名称', value: 'cluster' },
  { label: '按节点规格', value: 'spec' },
  { label: '按资源状态', value: 'status' },
];

const GRANULARITY_OPTIONS: { label: string; value: TrendGranularity }[] = [
  { label: '原始', value: 'raw' },
  { label: '按天', value: 'day' },
  { label: '按周', value: 'week' },
  { label: '按月', value: 'month' },
];

const BUSINESS_RESOURCE_VIEW_OPTIONS = [
  { label: '通算/智算拆分', value: 'split' },
  { label: '合计', value: 'all' },
  { label: '仅通算', value: 'CPU' },
  { label: '仅智算', value: 'AI' },
];

const SERIES_LIMIT_OPTIONS = [
  { label: '前 10 条', value: 10 },
  { label: '前 20 条', value: 20 },
  { label: '前 50 条', value: 50 },
  { label: '全部', value: 0 },
];

const CHANGE_TYPE_OPTIONS: { label: string; value: ChangeFilterType }[] = [
  { label: '全部类型', value: 'all' },
  { label: '仅扩容', value: 'expand' },
  { label: '仅缩容', value: 'shrink' },
  { label: '无变动', value: 'none' },
];

const STATUS_LABELS: Record<ResourceStatus, string> = {
  idle: '闲置池 (0资源)',
  running: '运行池',
};

// 趋势列颜色分级阈值（基于 delta 绝对值在 maxAbsDelta 中的占比）
const TREND_GREEN_SCALE = [
  'rgba(18,183,106,0.08)',
  'rgba(18,183,106,0.16)',
  'rgba(18,183,106,0.24)',
  'rgba(18,183,106,0.32)',
  'rgba(18,183,106,0.40)',
];
const TREND_RED_SCALE = [
  'rgba(240,68,56,0.08)',
  'rgba(240,68,56,0.16)',
  'rgba(240,68,56,0.24)',
  'rgba(240,68,56,0.32)',
  'rgba(240,68,56,0.40)',
];

// ════════════════════════════════════════════════════════════
// 工具函数
// ════════════════════════════════════════════════════════════

/** 格式化完整时间 */
const formatFullTime = (t: string): string => dayjs(t).format('YYYY-MM-DD HH:mm:ss');

/** 从节点池名称提取业务前缀（第一个 '-' 之前的部分） */
const extractPrefix = (name: string): string => {
  const idx = name.indexOf('-');
  return idx > 0 ? name.slice(0, idx) : name;
};

/** 判断节点池是否为闲置池（全周期数值恒为0） */
const isIdlePool = (trendData: number[]): boolean => trendData.every((v) => v === 0);

/** 获取节点池资源状态 */
const getResourceStatus = (trendData: number[]): ResourceStatus =>
  isIdlePool(trendData) ? 'idle' : 'running';

/** 获取分组 key（根据当前分组维度） */
const getGroupKey = (row: EnhancedRow, groupDim: GroupDimension): string => {
  switch (groupDim) {
    case 'spec':
      return row.__spec || '-';
    case 'cluster':
      return row.__cluster;
    case 'status':
      return STATUS_LABELS[row.__status];
    default:
      return '';
  }
};

/** 获取趋势列颜色 — 基于 delta 绝对值的分级 */
const getTrendColor = (delta: number, maxAbsDelta: number): string => {
  if (delta === 0 || maxAbsDelta === 0) return 'rgba(0,0,0,0.02)';
  const ratio = Math.abs(delta) / maxAbsDelta;
  const idx = Math.min(Math.floor(ratio * TREND_GREEN_SCALE.length), TREND_GREEN_SCALE.length - 1);
  return delta > 0 ? TREND_GREEN_SCALE[idx] : TREND_RED_SCALE[idx];
};

/** 是否为「带卡数」的资源行：GPU/NPU 规格且规格库里填了单台卡数 */
const isCardResource = (row: EnhancedRow): boolean =>
  (row.__type === 'GPU' || row.__type === 'NPU') && typeof row.__cardCount === 'number' && row.__cardCount > 0;

/** 总卡数 = 节点数 × 单台卡数；非 GPU/NPU 或没填卡数时返回 null */
const totalCards = (row: EnhancedRow, nodeCount: number): number | null =>
  isCardResource(row) ? nodeCount * (row.__cardCount as number) : null;

/** 取某一时间点的总卡数：业务智算行用后端给的序列，规格维度用 节点数 × 卡/台 */
const rowCardsAt = (row: EnhancedRow, nodeCount: number, index?: number): number | null => {
  if (row.__cards) {
    const i = index ?? row.__cards.length - 1;
    return row.__cards[i] ?? 0;
  }
  return totalCards(row, nodeCount);
};

/** 资源类型展示文案 */
const RESOURCE_TYPE_LABELS: Record<string, string> = { CPU: '通算', AI: '智算', ALL: '合计' };

/** 节点数 + 总卡数副行；卡片里用 <br/> 换行（外层是 span，不能塞 div） */
const renderNodesWithCards = (row: EnhancedRow, nodeCount: number, index?: number): React.ReactNode => {
  const cards = rowCardsAt(row, nodeCount, index);
  if (cards === null) return nodeCount;
  return (
    <>
      {nodeCount}
      <br />
      <span style={{ fontSize: 11, color: '#98A2B3' }}>{cards} 卡</span>
    </>
  );
};

/** 计算全量变更记录（相邻时间点的变化） */
const computeChangeRecords = (row: EnhancedRow, timePoints: string[]): ChangeRecord[] => {
  const records: ChangeRecord[] = [];
  for (let i = 1; i < timePoints.length; i++) {
    const prev = (row[timePoints[i - 1]] as number) ?? 0;
    const curr = (row[timePoints[i]] as number) ?? 0;
    if (prev !== curr) {
      records.push({ time: timePoints[i], from: prev, to: curr, delta: curr - prev });
    }
  }
  return records;
};

// ════════════════════════════════════════════════════════════
// Sparkline — SVG 迷你折线图（轻量，无 ECharts 开销）
// ════════════════════════════════════════════════════════════

interface SparklineProps {
  data: number[];
  width?: number;
  height?: number;
}

const Sparkline: React.FC<SparklineProps> = ({ data, width = 80, height = 26 }) => {
  const pathData = useMemo(() => {
    if (!data.length) return { linePath: '', areaPath: '', isUp: false };
    const padX = 1;
    const padY = 2;
    const min = Math.min(...data);
    const max = Math.max(...data);
    const range = max - min || 1;
    const n = data.length;

    const points = data.map((v, i) => {
      const x = padX + (i / Math.max(n - 1, 1)) * (width - 2 * padX);
      const y = height - padY - ((v - min) / range) * (height - 2 * padY);
      return `${x},${y}`;
    });

    const linePath = points.map((pt, i) => (i === 0 ? `M${pt}` : `L${pt}`)).join(' ');
    const firstY = height - padY - ((data[0] - min) / range) * (height - 2 * padY);
    const lastY = height - padY - ((data[data.length - 1] - min) / range) * (height - 2 * padY);
    const firstX = padX;
    const lastX = padX + ((data.length - 1) / Math.max(data.length - 1, 1)) * (width - 2 * padX);

    const areaPath = `M${firstX},${height} L${points.join(' L')} L${lastX},${height} Z`;
    const isUp = data[data.length - 1] >= data[0];

    return { linePath, areaPath, isUp };
  }, [data, width, height]);

  const color = pathData.isUp ? '#12B76A' : '#F04438';

  if (!data.length) {
    return <span style={{ color: '#c0c0c0', fontSize: 12 }}>无数据</span>;
  }

  return (
    <svg width={width} height={height} style={{ display: 'block', margin: '0 auto' }}>
      <path d={pathData.areaPath} fill={pathData.isUp ? 'rgba(18,183,106,0.12)' : 'rgba(240,68,56,0.10)'} />
      <path d={pathData.linePath} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
};

// ════════════════════════════════════════════════════════════
// TrendTable — 增强版动态时间列表格
// ════════════════════════════════════════════════════════════

interface TrendTableProps {
  timePoints: string[];
  dimension: TrendDimension;
  /** 当前页行数据（服务端已过滤 / 排序 / 分页） */
  data: EnhancedRow[];
  /** 过滤后的总条数（服务端返回） */
  total: number;
  page: number;
  pageSize: number;
  sortKey?: TrendSortKey;
  sortOrder: 'asc' | 'desc';
  granularity?: TrendGranularity;
  /** 表格↔图表联动回调 */
  onRowHighlight?: (key: string | null, name: string | null) => void;
  onPageChange: (page: number, pageSize: number) => void;
  onSortChange: (key?: TrendSortKey, order?: 'asc' | 'desc') => void;
  /** 导出「全部」时拉取完整数据集 */
  fetchAllRows: () => Promise<EnhancedRow[]>;
  highlightedKey?: string | null;
}

/** 表格列 key → 后端排序字段 */
const COLUMN_SORT_KEY: Record<string, TrendSortKey> = {
  __name: 'name',
  __cluster: 'cluster',
  __spec: 'spec',
  __type: 'type',
  __firstValue: 'first',
  __lastValue: 'last',
  __trend: 'delta',
};

const TrendTable: React.FC<TrendTableProps> = ({
  timePoints, dimension, data, total, page, pageSize, sortKey, sortOrder,
  granularity, onRowHighlight, onPageChange, onSortChange, fetchAllRows, highlightedKey,
}) => {
  const isMobile = useResponsive().isMobile;
  // 窄屏卡片各自展开时序，展开状态记在行 key 上
  const [expandedMobileKeys, setExpandedMobileKeys] = useState<Set<string>>(new Set());
  const toggleMobileExpand = (key: string) => {
    setExpandedMobileKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  // ── 明细列显隐 ──
  const [showDetailColumns, setShowDetailColumns] = useState(false);

  // ── 分组维度 ──
  const [groupDimension, setGroupDimension] = useState<GroupDimension>('cluster');

  // 变更记录缓存（避免重复计算）
  const changeRecordsCache = useRef<Map<string, ChangeRecord[]>>(new Map());
  useEffect(() => { changeRecordsCache.current.clear(); }, [data, timePoints]);

  // ── 时间列标签：同一时刻（例如每天 02:00 同步）只显示日期，避免重复占宽 ──
  const timeLabel = useMemo(() => {
    if (!timePoints.length) return (t: string) => t;
    if (granularity === 'month') return (t: string) => dayjs(t).format('YYYY-MM');
    const tod = new Set(timePoints.map((t) => dayjs(t).format('HH:mm')));
    if (tod.size === 1) return (t: string) => dayjs(t).format('MM-DD');
    return (t: string) => dayjs(t).format('MM-DD HH:mm');
  }, [timePoints, granularity]);

  // ── 获取变更记录（带缓存）──
  const getChangeRecords = useCallback((row: EnhancedRow): ChangeRecord[] => {
    const key = row.__key;
    if (changeRecordsCache.current.has(key)) {
      return changeRecordsCache.current.get(key)!;
    }
    const records = computeChangeRecords(row, timePoints);
    changeRecordsCache.current.set(key, records);
    return records;
  }, [timePoints]);

  // ── 全局最大绝对 delta（用于颜色分级基准）──
  const maxAbsDelta = useMemo(() => {
    let max = 0;
    for (const row of data) {
      const abs = Math.abs(row.__totalDelta);
      if (abs > max) max = abs;
    }
    return max;
  }, [data]);

  // 过滤 / 排序 / 分页都由服务端完成，这里拿到的就是当前页的行
  const displayData = data;

  // 分组展示：同一集群的节点池排到一起（仅节点池维度、且未显式排序时）
  const groupedData = useMemo(() => {
    if (dimension !== 'node_pools' || sortKey) return displayData;
    return [...displayData].sort((a, b) =>
      getGroupKey(a, groupDimension).localeCompare(getGroupKey(b, groupDimension)));
  }, [displayData, dimension, groupDimension, sortKey]);

  // ── 分组列 rowSpan 计算（仅节点池维度，基于当前页切片避免跨页合并断裂）──
  const groupRowSpans = useMemo(() => {
    if (dimension !== 'node_pools') return {};
    const pageData = groupedData;
    const spans: Record<string, number> = {};
    let i = 0;
    while (i < pageData.length) {
      const gk = getGroupKey(pageData[i], groupDimension);
      let j = i + 1;
      while (j < pageData.length && getGroupKey(pageData[j], groupDimension) === gk) j++;
      spans[pageData[i].__key] = j - i;
      for (let k = i + 1; k < j; k++) {
        spans[pageData[k].__key] = 0;
      }
      i = j;
    }
    return spans;
  }, [groupedData, groupDimension, dimension]);

  // ── 集群列 rowSpan（仅 node_pools 维度，当前页内合并）──
  const clusterRowSpans = useMemo(() => {
    if (dimension !== 'node_pools') return {};
    const pageData = groupedData;
    const spans: Record<string, number> = {};
    let i = 0;
    while (i < pageData.length) {
      const cluster = pageData[i].__cluster;
      let j = i + 1;
      while (j < pageData.length && pageData[j].__cluster === cluster) j++;
      spans[pageData[i].__key] = j - i;
      for (let k = i + 1; k < j; k++) {
        spans[pageData[k].__key] = 0;
      }
      i = j;
    }
    return spans;
  }, [dimension, groupedData]);

  // ── 业务名称合并（拆分模式下同一业务有通算/智算两行）──
  const businessRowSpans = useMemo(() => {
    if (dimension !== 'businesses') return {};
    const spans: Record<string, number> = {};
    let i = 0;
    while (i < displayData.length) {
      const name = displayData[i].__name;
      let j = i + 1;
      while (j < displayData.length && displayData[j].__name === name) j++;
      spans[displayData[i].__key] = j - i;
      for (let k = i + 1; k < j; k++) spans[displayData[k].__key] = 0;
      i = j;
    }
    return spans;
  }, [dimension, displayData]);

  // 只有拆分模式（存在 CPU/AI 行）才显示「资源类型」列
  const showResourceTypeColumn = dimension === 'businesses'
    && displayData.some((r) => r.__resourceType && r.__resourceType !== 'ALL');

  // ── CSV 导出：当前页 / 全部（筛选后）──
  const handleExportCSV = async (scope: 'page' | 'all') => {
    const pageData = scope === 'all' ? await fetchAllRows() : groupedData;
    if (!timePoints.length || !pageData.length) return;

    const visibleTimeCols = showDetailColumns ? timePoints : [];
    // 规格维度：GPU/NPU 规格额外导出卡信息
    const withCards = dimension === 'specs';
    // 业务维度拆分时导出资源类型，避免两行同名分不清
    const withResourceType = dimension === 'businesses'
      && pageData.some((r) => r.__resourceType && r.__resourceType !== 'ALL');
    const headers = [
      ...(dimension === 'node_pools' ? ['集群', '节点池', '节点规格'] : ['名称']),
      ...(dimension === 'node_pools' ? ['分组'] : []),
      ...(withResourceType ? ['资源类型'] : []),
      '首值', '末值', '变化量',
      ...(withCards ? ['卡/台', '总卡数(首值)', '总卡数(末值)'] : []),
      ...visibleTimeCols.map(timeLabel),
    ];
    const rows = pageData.map((row) => {
      const base = dimension === 'node_pools'
        ? [row.__cluster, row.__name, row.__spec]
        : [row.__name];
      const extra = [
        ...(dimension === 'node_pools' ? [getGroupKey(row, groupDimension)] : []),
        ...(withResourceType ? [RESOURCE_TYPE_LABELS[row.__resourceType ?? 'ALL'] ?? ''] : []),
        row.__firstValue,
        row.__lastValue,
        row.__totalDelta,
        ...(withCards
          ? [row.__cardCount ?? '', totalCards(row, row.__firstValue) ?? '', totalCards(row, row.__lastValue) ?? '']
          : []),
      ];
      const timeVals = visibleTimeCols.map((tp) => row[tp] ?? 0);
      return [...base, ...extra, ...timeVals];
    });
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trend-${dimension}-${scope === 'all' ? 'all' : `p${page}`}-${dayjs().format('YYYYMMDD-HHmmss')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ── 导出控件：明确区分「当前页 / 全部（筛选后）」──
  const exportControl = (
    <Dropdown
      menu={{
        items: [
          { key: 'page', label: `导出当前页（${groupedData.length} 条）` },
          { key: 'all', label: `导出全部（筛选后 ${total} 条）` },
        ],
        onClick: ({ key }) => { void handleExportCSV(key as 'page' | 'all'); },
      }}
    >
      <Button size="small" icon={<DownloadOutlined />}>导出 CSV</Button>
    </Dropdown>
  );

  // ── 高亮行滚动定位（由图表点击触发；父组件负责先切到对应页）──
  useEffect(() => {
    if (!highlightedKey) return;
    const el = document.querySelector(`tr[data-row-key="${highlightedKey}"]`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [highlightedKey, data]);

  // ── 行类名：闲置池置灰 + 高亮行 ──
  const getRowClassName = useCallback(
    (record: EnhancedRow) => {
      const classes: string[] = [];
      if (record.__isIdle) classes.push('trend-row-idle');
      if (highlightedKey && record.__key === highlightedKey) classes.push('trend-row-highlighted');
      return classes.join(' ');
    },
    [highlightedKey],
  );

  // ── 排序处理（服务端排序）──
  const handleTableChange: NonNullable<React.ComponentProps<typeof Table<EnhancedRow>>['onChange']> = useCallback(
    (_pagination, _filters, sorter) => {
      const s = Array.isArray(sorter) ? sorter[0] : sorter;
      if (!s || s.order == null) {
        onSortChange(undefined, undefined);
        return;
      }
      const key = COLUMN_SORT_KEY[String(s.columnKey)];
      onSortChange(key, s.order === 'ascend' ? 'asc' : 'desc');
    },
    [onSortChange],
  );

  // 排序箭头由服务端排序状态驱动
  const sortOrderOf = (key: TrendSortKey) =>
    sortKey === key ? (sortOrder === 'asc' ? 'ascend' as const : 'descend' as const) : null;

  // ── 固定名称列（列过滤已移到顶部筛选栏，由服务端执行）──
  const nameCols: ColumnsType<EnhancedRow> = (() => {
    if (dimension === 'node_pools') {
      return [
        {
          title: '集群', dataIndex: '__cluster', key: '__cluster', width: 130,
          fixed: 'left' as const,
          sorter: true as const,
          sortOrder: sortOrderOf('cluster'),
          onCell: (record: EnhancedRow) => ({
            rowSpan: clusterRowSpans[record.__key] ?? 1,
          }),
        },
        {
          title: '节点池', dataIndex: '__name', key: '__name', width: 150,
          fixed: 'left' as const,
          sorter: true as const,
          sortOrder: sortOrderOf('name'),
          render: (name: string, row: EnhancedRow) => {
            if (row.__firstValue !== row.__lastValue) {
              return <span style={{ fontWeight: 700 }}>{name}</span>;
            }
            return name;
          },
        },
        {
          title: '节点规格', dataIndex: '__spec', key: '__spec', width: 130,
          fixed: 'left' as const,
          sorter: true as const,
          sortOrder: sortOrderOf('spec'),
          onCell: (record: EnhancedRow) => ({
            rowSpan: groupRowSpans[record.__key] ?? 1,
          }),
        },
      ];
    }
    if (dimension === 'specs') {
      const TYPE_COLORS: Record<string, string> = { NPU: 'purple', GPU: 'cyan', CPU: 'blue' };
      return [
        {
          title: '类型', dataIndex: '__type', key: '__type', width: 70,
          fixed: 'left' as const,
          sorter: true as const,
          sortOrder: sortOrderOf('type'),
          render: (t: string) => <Tag color={TYPE_COLORS[t] || 'default'}>{t}</Tag>,
        },
        {
          title: '规格', dataIndex: '__name', key: '__name', width: 180,
          fixed: 'left' as const,
          sorter: true as const,
          sortOrder: sortOrderOf('name'),
        },
        {
          // 只有 GPU/NPU 规格在规格管理里填了单台卡数，CPU 规格显示 -
          title: '卡/台', dataIndex: '__cardCount', key: '__cardCount', width: 70,
          align: 'center' as const,
          render: (_: unknown, row: EnhancedRow) => (
            isCardResource(row)
              ? (
                <Tooltip title={row.__cardModel ? `卡型号：${row.__cardModel}` : undefined}>
                  <span style={{ cursor: 'default' }}>{row.__cardCount}</span>
                </Tooltip>
              )
              : <span style={{ color: '#ccc' }}>-</span>
          ),
        },
      ];
    }
    const cols: ColumnsType<EnhancedRow> = [{
      title: '业务名称', dataIndex: '__name', key: '__name', width: 150,
      fixed: 'left' as const,
      sorter: true as const,
      sortOrder: sortOrderOf('name'),
      // 拆分模式下同一业务的通算/智算两行合并单元格
      onCell: (record: EnhancedRow) => ({ rowSpan: businessRowSpans[record.__key] ?? 1 }),
    }];
    if (showResourceTypeColumn) {
      cols.push({
        title: '资源类型', dataIndex: '__resourceType', key: '__resourceType', width: 90,
        align: 'center' as const,
        render: (t: string) => (
          <Tag color={t === 'AI' ? 'purple' : t === 'CPU' ? 'blue' : 'default'}>
            {RESOURCE_TYPE_LABELS[t] || t}
          </Tag>
        ),
      });
    }
    return cols;
  })();

  // ── 变化趋势列：迷你走势图 + 涨跌徽标 + 变更记录弹层（合并原来的「波动」与「变化趋势」两列）──
  const trendCol: ColumnsType<EnhancedRow> = [{
    title: '变化趋势',
    key: '__trend',
    width: 150,
    align: 'center' as const,
    sorter: timePoints.length >= 2,
    sortOrder: timePoints.length >= 2 ? sortOrderOf('delta') : null,
    render: (_: unknown, row: EnhancedRow) => {
      const totalDelta = row.__totalDelta;
      const records = getChangeRecords(row);
      const bgColor = getTrendColor(totalDelta, maxAbsDelta);

      const popContent = (
        <div style={{ fontSize: 12, maxWidth: 300 }}>
          <div><b>{row.__name}</b></div>
          <div>起始值: {row.__firstValue} → 最终值: {row.__lastValue}</div>
          <div>总变化: {totalDelta >= 0 ? '+' : ''}{totalDelta}</div>
          {rowCardsAt(row, row.__lastValue) !== null && (
            <div>
              总卡数: {rowCardsAt(row, row.__firstValue, 0)} → {rowCardsAt(row, row.__lastValue)}
            </div>
          )}
          <div style={{ marginTop: 4, color: '#888' }}>{row.__trendData.length} 个时间点</div>
          {records.length > 0 && (
            <div style={{ marginTop: 6, maxHeight: 220, overflowY: 'auto' }}>
              <div style={{ marginBottom: 4, fontWeight: 600 }}>变更记录 ({records.length} 次)</div>
              {records.map((r, i) => (
                <div key={i} style={{ whiteSpace: 'nowrap' }}>
                  <span style={{ color: '#888' }}>{timeLabel(r.time)}</span>{' '}
                  <span>{r.from} → {r.to}</span>
                  <span style={{ color: r.delta > 0 ? '#12B76A' : '#F04438', marginLeft: 4, fontSize: 11 }}>
                    ({r.delta > 0 ? '+' : ''}{r.delta})
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      );

      return (
        <Popover content={popContent} title="全周期波动" trigger="hover" placement="right">
          <div style={{ cursor: 'pointer' }}>
            <Sparkline data={row.__trendData} />
            <div style={{ marginTop: 2 }}>
              <span
                style={{
                  display: 'inline-block',
                  padding: '1px 8px',
                  borderRadius: 4,
                  background: bgColor,
                  fontWeight: 600,
                  fontSize: 12,
                  color: totalDelta > 0 ? '#237804' : totalDelta < 0 ? '#a8071a' : '#666',
                  border: totalDelta > 0 ? '1px solid rgba(18,183,106,0.3)'
                    : totalDelta < 0 ? '1px solid rgba(240,68,56,0.3)'
                    : '1px solid #EAECF0',
                }}
              >
                {totalDelta > 0 ? `↑ +${totalDelta}` : totalDelta < 0 ? `↓ ${totalDelta}` : '— 0'}
              </span>
            </div>
          </div>
        </Popover>
      );
    },
  }];

  // ── 动态时间列（可隐藏）──
  const timeCols: ColumnsType<EnhancedRow> = timePoints.map((tp, tpIndex) => ({
    title: timeLabel(tp),
    dataIndex: tp,
    key: tp,
    width: 110,
    align: 'center' as const,
    render: (v: number | undefined, record: EnhancedRow) => {
      if (v === undefined || v === null) return <span style={{ color: '#ccc' }}>-</span>;

      const prevVal = tpIndex > 0 ? (record[timePoints[tpIndex - 1]] as number ?? 0) : v;
      const delta = tpIndex > 0 ? v - prevVal : 0;

      const cellContent = (
        <span
          style={{
            padding: '1px 4px',
            borderRadius: 4,
            display: 'inline-block',
            whiteSpace: 'nowrap',
            cursor: 'default',
            background: delta > 0 ? 'rgba(18,183,106,0.06)'
              : delta < 0 ? 'rgba(240,68,56,0.06)'
              : undefined,
          }}
        >
          {v}
          {tpIndex > 0 && delta !== 0 && (
            <span style={{
              color: delta > 0 ? '#12B76A' : '#F04438',
              fontSize: 11,
              fontWeight: 600,
              marginLeft: 2,
            }}>
              {delta > 0 ? '↑+' : '↓'}{delta}
            </span>
          )}
        </span>
      );

      const cards = totalCards(record, v);
      return (
        <Tooltip
          title={
            <div style={{ fontSize: 12 }}>
              <div>时间: <b>{formatFullTime(tp)}</b></div>
              <div>资源数量: <b>{v}</b></div>
              {/* GPU/NPU 规格额外给出该时间点的总卡数（节点数 × 单台卡数） */}
              {cards !== null && <div>总卡数: <b>{cards}</b></div>}
              {tpIndex > 0 && (
                <div>
                  相邻差值: {delta > 0 ? '+' : ''}{delta}
                  {' '}({prevVal} → {v})
                </div>
              )}
            </div>
          }
        >
          {cellContent}
        </Tooltip>
      );
    },
  }));

  // ── 动态列显隐控制 ──
  const visibleTimeCols = showDetailColumns ? timeCols : [];

  // ── 首值列（折叠模式下可见，作为摘要）──
  const firstValueCol: ColumnsType<EnhancedRow> = showDetailColumns ? [] : [{
    title: '起始值',
    key: '__firstValue',
    width: 80,
    align: 'center' as const,
    sorter: true as const,
    sortOrder: sortOrderOf('first'),
    render: (_: unknown, row: EnhancedRow) => {
      const cards = totalCards(row, row.__firstValue);
      return (
        <Tooltip title={`${formatFullTime(timePoints[0])} 时的资源数量${cards !== null ? `，共 ${cards} 张卡` : ''}`}>
          <span style={{ cursor: 'default' }}>
            {row.__firstValue}
            {cards !== null && <div style={{ fontSize: 11, color: '#98A2B3', lineHeight: 1.3 }}>{cards} 卡</div>}
          </span>
        </Tooltip>
      );
    },
  }];

  // ── 末值列（折叠模式下可见，作为摘要）──
  const lastValueCol: ColumnsType<EnhancedRow> = showDetailColumns ? [] : [{
    title: '最终值',
    key: '__lastValue',
    width: 80,
    align: 'center' as const,
    sorter: true as const,
    sortOrder: sortOrderOf('last'),
    render: (_: unknown, row: EnhancedRow) => {
      const cards = totalCards(row, row.__lastValue);
      return (
        <Tooltip title={`${formatFullTime(timePoints[timePoints.length - 1])} 时的资源数量${cards !== null ? `，共 ${cards} 张卡` : ''}`}>
          <span style={{ cursor: 'default' }}>
            {row.__lastValue}
            {cards !== null && <div style={{ fontSize: 11, color: '#98A2B3', lineHeight: 1.3 }}>{cards} 卡</div>}
          </span>
        </Tooltip>
      );
    },
  }];

  // ── 组装全部列 ──
  const allColumns: ColumnsType<EnhancedRow> = [
    ...nameCols,
    ...firstValueCol,
    ...lastValueCol,
    ...visibleTimeCols,
    ...trendCol,
  ];

  // ── 窄屏：动态时间列在手机上没法横向看，改为每行一张卡片，
  // ── 智算行的规格明细（点击行展开）──
  const renderSpecBreakdown = (row: EnhancedRow) => {
    const items = row.__specBreakdown ?? [];
    const series = (b: BusinessSpecBreakdown) => b.history.map((h) => h.node_count);
    return (
      <Table<BusinessSpecBreakdown>
        size="small"
        rowKey="spec"
        pagination={false}
        dataSource={items}
        columns={[
          {
            title: '规格', dataIndex: 'spec', key: 'spec', width: 190,
            render: (v: string) => <span style={{ color: '#5E7CE0' }}>{v}</span>,
          },
          {
            title: '卡型号', dataIndex: 'card_model', key: 'model', width: 120,
            render: (v: string | null) => v || '-',
          },
          {
            title: '卡/台', dataIndex: 'card_count', key: 'cc', width: 80,
            align: 'center' as const, render: (v: number | null) => v ?? '-',
          },
          {
            title: '起始', key: 'first', width: 80, align: 'center' as const,
            render: (_: unknown, b: BusinessSpecBreakdown) => series(b)[0] ?? 0,
          },
          {
            title: '最终', key: 'last', width: 80, align: 'center' as const,
            render: (_: unknown, b: BusinessSpecBreakdown) => {
              const v = series(b);
              return v[v.length - 1] ?? 0;
            },
          },
          {
            title: '变化', key: 'delta', width: 90, align: 'center' as const,
            render: (_: unknown, b: BusinessSpecBreakdown) => {
              const v = series(b);
              const d = (v[v.length - 1] ?? 0) - (v[0] ?? 0);
              return (
                <span style={{ color: d > 0 ? '#12B76A' : d < 0 ? '#F04438' : '#666', fontWeight: 600 }}>
                  {d > 0 ? `↑ +${d}` : d < 0 ? `↓ ${d}` : '— 0'}
                </span>
              );
            },
          },
          {
            title: '总卡数(末)', key: 'cards', width: 110, align: 'center' as const,
            render: (_: unknown, b: BusinessSpecBreakdown) => b.cards?.[b.cards.length - 1] ?? '-',
          },
        ]}
      />
    );
  };

  //    时序数据竖向罗列（点开可见全部时间点及其相邻变化量）──
  const renderTrendCards = () => (
    <MobileCardList
      dataSource={displayData}
      rowKey={(r) => r.__key}
      pageSize={pageSize}
      current={page}
      onPageChange={(p) => onPageChange(p, pageSize)}
      paginationMode="server"
      total={total}
      emptyText="当前筛选条件下无数据"
      renderCard={(row) => {
        const expanded = expandedMobileKeys.has(row.__key);
        const deltaColor = row.__totalDelta > 0 ? '#12B76A' : row.__totalDelta < 0 ? '#F04438' : '#475467';
        return (
          <MobileCard
            title={row.__name}
            subtitle={row.__cluster ? `${row.__cluster}${row.__spec ? ` / ${row.__spec}` : ''}` : row.__spec}
            highlighted={!!highlightedKey && highlightedKey === row.__key}
            tags={(
              <>
                {row.__type && <Tag color="purple">{row.__type}</Tag>}
                {row.__resourceType && row.__resourceType !== 'ALL' && (
                  <Tag color={row.__resourceType === 'AI' ? 'purple' : 'blue'}>
                    {RESOURCE_TYPE_LABELS[row.__resourceType]}
                  </Tag>
                )}
                {row.__isIdle && <Tag style={{ color: '#98A2B3' }}>闲置</Tag>}
              </>
            )}
            fields={[
              { label: '起始值', value: renderNodesWithCards(row, row.__firstValue) },
              { label: '最终值', value: renderNodesWithCards(row, row.__lastValue) },
              // 智算资源额外给出卡信息
              ...(row.__cards
                ? [{
                  label: '总卡数',
                  value: `${rowCardsAt(row, row.__firstValue, 0)} → ${rowCardsAt(row, row.__lastValue)}`,
                }]
                : isCardResource(row)
                  ? [
                    { label: '卡/台', value: row.__cardModel ? `${row.__cardCount}（${row.__cardModel}）` : String(row.__cardCount) },
                    {
                      label: '总卡数',
                      value: `${row.__firstValue * (row.__cardCount as number)} → ${row.__lastValue * (row.__cardCount as number)}`,
                    },
                  ]
                  : []),
              {
                label: '变化量',
                wide: true,
                value: (
                  <span style={{ color: deltaColor, fontWeight: 600 }}>
                    {row.__totalDelta > 0 ? '+' : ''}{row.__totalDelta}
                  </span>
                ),
              },
            ]}
            onClick={() => onRowHighlight?.(row.__key, row.__name)}
            actions={(
              <Button type="link" size="small" onClick={() => toggleMobileExpand(row.__key)}>
                {expanded ? '收起时序' : `展开时序 (${timePoints.length} 个时间点)`}
              </Button>
            )}
          >
            <div className="mobile-trend-spark">
              <Sparkline data={row.__trendData} width={150} height={30} />
            </div>
            {expanded && (
              <div className="mobile-card-detail">
                {/* 智算行：先给规格明细 */}
                {row.__specBreakdown && row.__specBreakdown.length > 0 && (
                  <>
                    <div className="mobile-detail-title">规格明细</div>
                    <div className="mobile-kv-list">
                      {row.__specBreakdown.map((b) => {
                        const v = b.history.map((h) => h.node_count);
                        const last = v[v.length - 1] ?? 0;
                        const lastCards = b.cards?.[b.cards.length - 1];
                        return (
                          <div key={b.spec} className="mobile-kv-row">
                            <Tag color="blue" style={{ marginInlineEnd: 0 }}>{b.spec}</Tag>
                            <span>{last} 台</span>
                            {lastCards != null && <span style={{ color: '#98A2B3' }}>{lastCards} 卡</span>}
                            <span className="kv-spacer" />
                            {b.card_model && (
                              <span style={{ color: '#98A2B3', fontSize: 11 }}>
                                {b.card_model} ×{b.card_count ?? '-'}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <div className="mobile-detail-title">时序明细</div>
                  </>
                )}
                <div className="mobile-kv-list">
                  {timePoints.map((tp, i) => {
                    const v = (row[tp] as number) ?? 0;
                    const prevVal = i > 0 ? ((row[timePoints[i - 1]] as number) ?? 0) : v;
                    const d = i > 0 ? v - prevVal : 0;
                    const cards = rowCardsAt(row, v, i);
                    return (
                      <div key={tp} className="mobile-kv-row">
                        <span>{timeLabel(tp)}</span>
                        <span className="kv-spacer" />
                        <span style={{ fontWeight: 600, color: '#101828' }}>{v}</span>
                        {cards !== null && (
                          <span style={{ color: '#98A2B3', fontSize: 11 }}>{cards} 卡</span>
                        )}
                        {i > 0 && d !== 0 && (
                          <span style={{ color: d > 0 ? '#12B76A' : '#F04438', fontSize: 11, fontWeight: 600 }}>
                            {d > 0 ? '↑+': '↓'}{d}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </MobileCard>
        );
      }}
    />
  );

  if (isMobile) {
    return (
      <>
        {/* ── 工具栏：分组维度 + 导出 ── */}
        <div style={{ marginBottom: 8, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          {dimension === 'node_pools' && (
            <Space size="small" wrap>
              <span style={{ fontSize: 12, color: '#888' }}>分组：</span>
              <Radio.Group
                size="small"
                value={groupDimension}
                onChange={(e) => setGroupDimension(e.target.value)}
                optionType="button"
                buttonStyle="solid"
              >
                {GROUP_DIMENSION_OPTIONS.map((opt) => (
                  <Radio.Button key={opt.value} value={opt.value}>{opt.label}</Radio.Button>
                ))}
              </Radio.Group>
            </Space>
          )}
          <div style={{ marginLeft: 'auto' }}>{exportControl}</div>
        </div>
        {renderTrendCards()}
      </>
    );
  }

  return (
    <>
      {/* ── 表格工具栏 ── */}
      <div
        style={{
          marginBottom: 8,
          display: 'flex',
          justifyContent: 'flex-start',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        {/* 左侧：分组维度切换（仅节点池维度） */}
        {dimension === 'node_pools' && (
          <Space size="small" wrap>
            <span style={{ fontSize: 12, color: '#888' }}>分组：</span>
            <Radio.Group
              size="small"
              value={groupDimension}
              onChange={(e) => setGroupDimension(e.target.value)}
              optionType="button"
              buttonStyle="solid"
            >
              {GROUP_DIMENSION_OPTIONS.map((opt) => (
                <Radio.Button key={opt.value} value={opt.value}>{opt.label}</Radio.Button>
              ))}
            </Radio.Group>
          </Space>
        )}

        {/* 右侧：工具按钮 */}
        <Space size="small" wrap style={{ marginLeft: 'auto' }}>
          <span style={{ fontSize: 12, color: '#888' }}>明细列：</span>
          <Switch
            size="small"
            checked={showDetailColumns}
            onChange={setShowDetailColumns}
            checkedChildren="展开"
            unCheckedChildren="隐藏"
          />
          {exportControl}
        </Space>
      </div>

      {/* ── 表格 ── */}
      <Table<EnhancedRow>
        rowKey="__key"
        columns={allColumns}
        dataSource={groupedData}
        pagination={false}
        size="small"
        scroll={{ x: showDetailColumns ? 'max-content' : 900, y: 500 }}
        sticky={{ offsetHeader: 0 }}
        rowClassName={getRowClassName}
        onChange={handleTableChange}
        expandable={{
          // 只有智算行（带规格明细）可展开
          rowExpandable: (row) => !!(row.__specBreakdown && row.__specBreakdown.length),
          expandRowByClick: true,
          expandedRowRender: (row) => renderSpecBreakdown(row),
        }}
        showSorterTooltip={{ title: '点击排序' }}
        onRow={(record) => ({
          onClick: () => {
            onRowHighlight?.(record.__key, record.__name);
          },
          style: {
            cursor: 'pointer',
            opacity: record.__isIdle ? 0.45 : 1,
            transition: 'opacity 0.2s, background-color 0.2s',
          },
        })}
        locale={{
          emptyText: <Empty description="当前筛选条件下无数据" image={Empty.PRESENTED_IMAGE_SIMPLE} />,
        }}
      />

      {/* ── 分页（服务端分页，Table 自身不再分页）── */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
        <Pagination
          current={page}
          pageSize={pageSize}
          total={total}
          size="small"
          showSizeChanger
          pageSizeOptions={['20', '30', '50', '100']}
          showTotal={(t) => `共 ${t} 条`}
          onChange={(p, ps) => onPageChange(ps !== pageSize ? 1 : p, ps)}
        />
      </div>

      {/* ── 闲置池置灰样式 ── */}
      <style>{`
        .trend-row-idle td {
          color: #bbb !important;
        }
        .trend-row-idle:hover td {
          opacity: 0.7 !important;
        }
        .trend-row-highlighted td {
          background-color: #e6f7ff !important;
        }
        .trend-row-highlighted.trend-row-idle td {
          background-color: #f0f0f0 !important;
        }
      `}</style>
    </>
  );
};

// ════════════════════════════════════════════════════════════
// TrendChart — 增强版多条折线图（支持联动高亮）
// ════════════════════════════════════════════════════════════

interface TrendChartProps {
  timePoints: string[];
  dimension: TrendDimension;
  data: EnhancedRow[];        // table-ready data
  /** 只画变化量最大的前 N 条；0/undefined 表示全部 */
  seriesLimit?: number;
  highlightedKey?: string | null;
  onChartClick?: (key: string | null, name: string | null) => void;
}

const formatChartTime = (t: string): string => dayjs(t).format('MM/DD HH:mm');

const TrendChart: React.FC<TrendChartProps> = ({
  timePoints, dimension, data, seriesLimit,
  highlightedKey, onChartClick,
}) => {
  const chartRef = useRef<any>(null);
  const isMobile = useResponsive().isMobile;
  // 窄屏：图例与时间轴都要留位置，绘图区左右留白收窄、底部加大
  const chartHeight = isMobile ? 320 : 450;
  const chartGrid = isMobile
    ? { top: 34, left: 34, right: 8, bottom: 68 }
    : { top: 40, left: 55, right: 20, bottom: 45 };

  /** 系列显示名：业务维度拆分时带上「通算/智算」后缀，避免两条线同名 */
  const seriesNameOf = (row: EnhancedRow): string => {
    if (dimension === 'node_pools') return `${row.__cluster || ''} / ${row.__name || ''}`;
    if (dimension === 'businesses' && row.__resourceType && row.__resourceType !== 'ALL') {
      return `${row.__name} · ${RESOURCE_TYPE_LABELS[row.__resourceType]}`;
    }
    return row.__name || '';
  };

  // 系列过多时一张图无法辨认，默认只画变化量最大的前 N 条
  const shownData = useMemo(() => {
    if (!seriesLimit || data.length <= seriesLimit) return data;
    return [...data]
      .sort((a, b) => Math.abs(b.__totalDelta) - Math.abs(a.__totalDelta))
      .slice(0, seriesLimit);
  }, [data, seriesLimit]);

  // 规格维度：GPU/NPU 规格在 tooltip 里额外补一行总卡数（该时间点节点数 × 单台卡数）
  const tooltipSecondary = useMemo(() => {
    if (dimension !== 'specs') return undefined;
    const byName: Record<string, number> = {};
    for (const row of shownData) {
      if (isCardResource(row)) byName[row.__name || ''] = row.__cardCount as number;
    }
    if (Object.keys(byName).length === 0) return undefined;
    return (seriesName: string, value: number) => {
      const perNode = byName[seriesName];
      return perNode ? `${value * perNode} 卡` : null;
    };
  }, [dimension, data]);

  /** 下载图表为 PNG */
  const handleDownload = () => {
    const instance = chartRef.current?.getEchartsInstance?.();
    if (instance) {
      const url = instance.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#fff' });
      const a = document.createElement('a');
      a.href = url;
      a.download = `trend-${dimension}-${dayjs().format('YYYYMMDD-HHmmss')}.png`;
      a.click();
    }
  };

  /** 图表点击事件 */
  const onEvents = useMemo(() => ({
    click: (params: any) => {
      if (params.seriesName && onChartClick) {
        // 从 seriesName 反查 row key
        const row = shownData.find((r) => seriesNameOf(r) === params.seriesName);
        if (row) {
          onChartClick(row.__key, params.seriesName);
        }
      }
    },
  }), [shownData, dimension, onChartClick, chartGrid, tooltipSecondary]);

  const option = useMemo(() => {
    const times = timePoints.map(formatChartTime);

    if (dimension === 'node_pools') {
      const series = shownData.map((row, i) => {
        const name = seriesNameOf(row);
        const isHighlighted = highlightedKey && row.__key === highlightedKey;
        const isDimmed = highlightedKey && row.__key !== highlightedKey;
        return {
          name,
          type: 'line' as const,
          smooth: true,
          data: timePoints.map((tp) => row[tp] ?? 0),
          itemStyle: { color: LINE_COLORS[i % LINE_COLORS.length] },
          lineStyle: {
            width: isHighlighted ? 3 : 1.5,
            opacity: isDimmed ? 0.15 : 1,
          },
          symbol: 'circle',
          symbolSize: isHighlighted ? 6 : 3,
          opacity: isDimmed ? 0.15 : 1,
        };
      });
      return {
        tooltip: trendAxisTooltip(!!isMobile, ' 节点', tooltipSecondary),
        legend: {
          top: 0, type: 'scroll' as const, textStyle: { fontSize: 11 },
          data: series.map((s) => s.name),
        },
        grid: chartGrid,
        xAxis: { type: 'category' as const, data: times, axisLabel: { rotate: isMobile ? 60 : 35, fontSize: 11 } },
        yAxis: { type: 'value' as const, name: '节点数', minInterval: 1 },
        series,
      };
    }

    if (dimension === 'businesses') {
      const series = shownData.map((row, i) => {
        const isHighlighted = highlightedKey && row.__key === highlightedKey;
        const isDimmed = highlightedKey && row.__key !== highlightedKey;
        return {
          name: seriesNameOf(row),
          type: 'line' as const,
          smooth: true,
          data: timePoints.map((tp) => row[tp] ?? 0),
          itemStyle: { color: LINE_COLORS[i % LINE_COLORS.length] },
          lineStyle: {
            width: isHighlighted ? 3 : 1.5,
            opacity: isDimmed ? 0.15 : 1,
          },
          symbol: 'circle',
          symbolSize: isHighlighted ? 6 : 3,
          opacity: isDimmed ? 0.15 : 1,
        };
      });
      return {
        tooltip: trendAxisTooltip(!!isMobile, ' 节点', tooltipSecondary),
        legend: {
          top: 0, type: 'scroll' as const, textStyle: { fontSize: 11 },
          data: series.map((s) => s.name),
        },
        grid: chartGrid,
        xAxis: { type: 'category' as const, data: times, axisLabel: { rotate: isMobile ? 60 : 35, fontSize: 11 } },
        yAxis: { type: 'value' as const, name: '总节点数', minInterval: 1 },
        series,
      };
    }

    if (dimension === 'specs') {
      const series = shownData.map((row, i) => {
        const isHighlighted = highlightedKey && row.__key === highlightedKey;
        const isDimmed = highlightedKey && row.__key !== highlightedKey;
        return {
          name: seriesNameOf(row),
          type: 'line' as const,
          smooth: true,
          data: timePoints.map((tp) => row[tp] ?? 0),
          itemStyle: { color: LINE_COLORS[i % LINE_COLORS.length] },
          lineStyle: {
            width: isHighlighted ? 3 : 1.5,
            opacity: isDimmed ? 0.15 : 1,
          },
          symbol: 'circle',
          symbolSize: isHighlighted ? 6 : 3,
          opacity: isDimmed ? 0.15 : 1,
        };
      });
      return {
        tooltip: trendAxisTooltip(!!isMobile, ' 节点', tooltipSecondary),
        legend: {
          top: 0, type: 'scroll' as const, textStyle: { fontSize: 11 },
          data: series.map((s) => s.name),
        },
        grid: chartGrid,
        xAxis: { type: 'category' as const, data: times, axisLabel: { rotate: isMobile ? 60 : 35, fontSize: 11 } },
        yAxis: { type: 'value' as const, name: '节点数', minInterval: 1 },
        series,
      };
    }

    return null;
  }, [dimension, data, timePoints, highlightedKey]);

  if (!option) return <Empty description="暂无图表数据" image={Empty.PRESENTED_IMAGE_SIMPLE} />;

  return (
    <div style={{ position: 'relative' }}>
      <Button
        size="small" icon={<DownloadOutlined />} onClick={handleDownload}
        style={{ position: 'absolute', top: 0, right: 0, zIndex: 10 }}
      >
        导出图片
      </Button>
      <ReactECharts
        ref={chartRef}
        option={option}
        style={{ height: chartHeight }}
        notMerge
        lazyUpdate
        onEvents={onEvents}
      />
    </div>
  );
};

// ════════════════════════════════════════════════════════════
// ResourceTrend — 主页面（增强版）
// ════════════════════════════════════════════════════════════

const ResourceTrend: React.FC = () => {
  const { regions, selectedRegionId, setSelectedRegionId } = useRegion();

  // ── 维度 & 视图 ──
  const [dimension, setDimension] = useState<TrendDimension>('node_pools');
  const [dateRange, setDateRange] = useState<[Dayjs, Dayjs] | null>(null);
  // 默认落到表格：节点池维度上百条系列叠在一张图里几乎不可读
  const [viewMode, setViewMode] = useState<ViewMode>('table');

  // ── 数据状态 ──
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [npData, setNpData] = useState<NodePoolsTrendResponse | null>(null);
  const [bizData, setBizData] = useState<BusinessesTrendResponse | null>(null);
  const [specsData, setSpecsData] = useState<SpecsTrendResponse | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const lastFetchKey = useRef<string>('');

  // ── 查询条件（全部下发给服务端，不再在前端全量过滤）──
  const [granularity, setGranularity] = useState<TrendGranularity>('raw');
  const [searchText, setSearchText] = useState('');
  const [specFilter, setSpecFilter] = useState<string | undefined>(undefined);
  const [clusterFilter, setClusterFilter] = useState<string | undefined>(undefined);
  const [changeTypeFilter, setChangeTypeFilter] = useState<ChangeFilterType>('all');
  const [hideIdle, setHideIdle] = useState(false);
  const [gpuOnly, setGpuOnly] = useState(false);
  /** 只保留「至少有一条数据发生变化」的时间点 */
  const [changedOnly, setChangedOnly] = useState(false);
  /** 规格维度专用：按规格类型筛选（CPU / GPU / NPU） */
  const [specTypeFilter, setSpecTypeFilter] = useState<string>('all');
  /** 业务维度专用：按业务筛选 */
  const [businessFilter, setBusinessFilter] = useState<string>('all');
  /** 业务维度专用：通算/智算展示方式（split=按类型拆行，all=合计） */
  const [businessResourceView, setBusinessResourceView] = useState<'split' | 'all' | 'CPU' | 'AI'>('split');

  // ── 排序 / 分页（服务端）──
  const [sortKey, setSortKey] = useState<TrendSortKey | undefined>(undefined);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(30);

  // ── 图表展示的系列数上限 ──
  const [seriesLimit, setSeriesLimit] = useState<number>(10);

  // ── 图表↔表格联动状态 ──
  const [highlightedKey, setHighlightedKey] = useState<string | null>(null);
  const [highlightedName, setHighlightedName] = useState<string | null>(null);

  // ── 查询条件写入 URL：刷新 / 分享 / 后退都不丢状态 ──
  const [searchParams, setSearchParams] = useSearchParams();
  const [hydrated, setHydrated] = useState(false);

  // 首次挂载：从 URL 恢复
  useEffect(() => {
    const q = searchParams;
    const dim = q.get('dim');
    if (dim && DIMENSION_OPTIONS.some((o) => o.value === dim)) setDimension(dim as TrendDimension);
    const view = q.get('view');
    if (view === 'chart' || view === 'table') setViewMode(view);
    const gran = q.get('gran');
    if (gran && GRANULARITY_OPTIONS.some((o) => o.value === gran)) setGranularity(gran as TrendGranularity);
    if (q.get('q')) setSearchText(q.get('q') as string);
    if (q.get('spec')) setSpecFilter(q.get('spec') as string);
    if (q.get('cluster')) setClusterFilter(q.get('cluster') as string);
    if (q.get('type')) setSpecTypeFilter(q.get('type') as string);
    if (q.get('biz')) setBusinessFilter(q.get('biz') as string);
    const change = q.get('change');
    if (change) setChangeTypeFilter(change as ChangeFilterType);
    if (q.get('hideIdle') === '1') setHideIdle(true);
    if (q.get('gpu') === '1') setGpuOnly(true);
    if (q.get('changed') === '1') setChangedOnly(true);
    const sort = q.get('sort');
    if (sort) setSortKey(sort as TrendSortKey);
    if (q.get('order') === 'desc') setSortOrder('desc');
    const p = Number(q.get('page'));
    if (p > 1) setPage(p);
    const ps = Number(q.get('size'));
    if (ps > 0) setPageSize(ps);
    const from = q.get('from');
    const to = q.get('to');
    if (from && to) setDateRange([dayjs(from), dayjs(to)]);
    setHydrated(true);
    // 只在首次挂载时执行
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 状态变化 → 写回 URL（replace，避免污染浏览历史）
  useEffect(() => {
    if (!hydrated) return;
    const next = new URLSearchParams();
    if (dimension !== 'node_pools') next.set('dim', dimension);
    if (viewMode !== 'table') next.set('view', viewMode);
    if (granularity !== 'raw') next.set('gran', granularity);
    if (searchText) next.set('q', searchText);
    if (specFilter) next.set('spec', specFilter);
    if (clusterFilter) next.set('cluster', clusterFilter);
    if (specTypeFilter !== 'all') next.set('type', specTypeFilter);
    if (businessFilter !== 'all') next.set('biz', businessFilter);
    if (changeTypeFilter !== 'all') next.set('change', changeTypeFilter);
    if (hideIdle) next.set('hideIdle', '1');
    if (gpuOnly) next.set('gpu', '1');
    if (changedOnly) next.set('changed', '1');
    if (sortKey) next.set('sort', sortKey);
    if (sortOrder === 'desc') next.set('order', 'desc');
    if (page > 1) next.set('page', String(page));
    if (pageSize !== 30) next.set('size', String(pageSize));
    if (dateRange?.[0] && dateRange?.[1]) {
      next.set('from', dateRange[0].toISOString());
      next.set('to', dateRange[1].toISOString());
    }
    setSearchParams(next, { replace: true });
  }, [hydrated, dimension, viewMode, granularity, searchText, specFilter, clusterFilter,
      specTypeFilter, businessFilter, changeTypeFilter, hideIdle, gpuOnly, changedOnly,
      sortKey, sortOrder, page, pageSize, dateRange, setSearchParams]);

  // 公共查询参数
  const trendParams = useMemo<TrendQueryParams>(() => {
    const p: TrendQueryParams = {
      region_id: selectedRegionId ?? 0,
      granularity,
      page,
      // 图表需要全部行才能画线；表格只取当前页
      page_size: viewMode === 'table' ? pageSize : 0,
      sort_key: sortKey,
      sort_order: sortOrder,
    };
    if (dateRange?.[0] && dateRange?.[1]) {
      p.start_time = dateRange[0].startOf('day').toISOString();
      p.end_time = dateRange[1].endOf('day').toISOString();
    }
    if (searchText.trim()) p.search = searchText.trim();
    if (changeTypeFilter !== 'all') p.change_type = changeTypeFilter;
    if (hideIdle) p.hide_idle = true;
    if (gpuOnly) p.gpu_only = true;
    if (changedOnly) p.changed_only = true;
    return p;
  }, [selectedRegionId, granularity, page, pageSize, viewMode, sortKey, sortOrder, dateRange,
      searchText, changeTypeFilter, hideIdle, gpuOnly, changedOnly]);

  // 维度专属筛选参数
  const dimensionParams = useMemo(() => {
    if (dimension === 'node_pools') return { spec: specFilter, cluster: clusterFilter };
    if (dimension === 'specs') return { type: specTypeFilter !== 'all' ? specTypeFilter : undefined };
    if (businessResourceView === 'all') {
      return { business: businessFilter !== 'all' ? businessFilter : undefined, split_type: false };
    }
    return {
      business: businessFilter !== 'all' ? businessFilter : undefined,
      split_type: true,
      resource_type: businessResourceView === 'split' ? undefined : businessResourceView,
    };
  }, [dimension, specFilter, clusterFilter, specTypeFilter, businessFilter, businessResourceView]);

  // ── 数据请求 ──
  const fetchData = useCallback(async () => {
    if (!selectedRegionId) return;
    const params = { ...trendParams, ...dimensionParams };
    const fetchKey = `${dimension}|${JSON.stringify(params)}`;
    if (fetchKey === lastFetchKey.current) return;
    lastFetchKey.current = fetchKey;

    if (abortRef.current) abortRef.current.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setLoading(true);
    setError(null);
    try {
      if (dimension === 'node_pools') {
        const data = await syncHistoryApi.getNodePoolsTrend(params);
        if (!ctrl.signal.aborted) setNpData(data as unknown as NodePoolsTrendResponse);
      } else if (dimension === 'businesses') {
        const data = await syncHistoryApi.getBusinessesTrend(params);
        if (!ctrl.signal.aborted) setBizData(data as unknown as BusinessesTrendResponse);
      } else {
        const data = await syncHistoryApi.getSpecsTrend(params);
        if (!ctrl.signal.aborted) setSpecsData(data as unknown as SpecsTrendResponse);
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : '加载趋势数据失败';
      if (!ctrl.signal.aborted) setError(msg);
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  }, [selectedRegionId, dimension, trendParams, dimensionParams]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // 筛选条件变化 → 回到第一页
  useEffect(() => {
    setPage(1);
  }, [dimension, granularity, searchText, specFilter, clusterFilter, specTypeFilter,
      businessFilter, changeTypeFilter, hideIdle, gpuOnly, changedOnly, dateRange]);

  // ── 切换维度时重置 ──
  useEffect(() => {
    setNpData(null); setBizData(null); setSpecsData(null);
    setError(null);
    lastFetchKey.current = '';
    setSearchText('');
    setSpecFilter(undefined);
    setClusterFilter(undefined);
    setSpecTypeFilter('all');
    setBusinessFilter('all');
    setBusinessResourceView('split');
    setChangeTypeFilter('all');
    setHideIdle(false);
    setGpuOnly(false);
    setChangedOnly(false);
    setSortKey(undefined);
    setHighlightedKey(null);
    setHighlightedName(null);
  }, [dimension]);

  // ── 表格↔图表联动 ──
  const handleTableRowHighlight = useCallback((key: string | null, name: string | null) => {
    // 点击已高亮的行则取消高亮
    if (key === highlightedKey) {
      setHighlightedKey(null);
      setHighlightedName(null);
    } else {
      setHighlightedKey(key);
      setHighlightedName(name);
    }
  }, [highlightedKey]);

  // 图表（全量行）→ 用于把点击的系列定位到表格页码
  const chartRowsRef = useRef<EnhancedRow[]>([]);

  const handleChartClick = useCallback((key: string | null, name: string | null) => {
    if (!key) {
      setHighlightedKey(null);
      setHighlightedName(null);
      return;
    }
    // 图表用的是全量行、排序与表格一致，可以直接换算页码
    const idx = chartRowsRef.current.findIndex((r) => r.__key === key);
    if (idx >= 0) setPage(Math.floor(idx / pageSize) + 1);
    setHighlightedKey(key);
    setHighlightedName(name);
    // 真正切到表格视图，否则高亮行根本不在 DOM 里
    setViewMode('table');
  }, [pageSize]);

  // ════════════════════════════════════════════════════════
  // 构建增强表格数据
  // ════════════════════════════════════════════════════════

  const buildTableData = (
    dim: TrendDimension = dimension,
    src: {
      np: NodePoolsTrendResponse | null;
      biz: BusinessesTrendResponse | null;
      sp: SpecsTrendResponse | null;
    } = { np: npData, biz: bizData, sp: specsData },
  ): { timePoints: string[]; rows: EnhancedRow[]; dimension: TrendDimension } => {
    if (dim === 'node_pools' && src.np) {
      const npSrc = src.np;
      const rows: EnhancedRow[] = npSrc.node_pools.map((np) => {
        const trendData = npSrc.time_points.map((tp) => {
          const pt = np.history.find((h) => h.time === tp);
          return pt ? pt.node_count : 0;
        });
        const row: EnhancedRow = {
          __key: `np-${np.node_pool_id}`,
          __name: np.node_pool_name,
          __cluster: np.cluster_name,
          __spec: np.spec || '-',
          __prefix: extractPrefix(np.node_pool_name),
          __status: getResourceStatus(trendData),
          __isIdle: isIdlePool(trendData),
          __trendData: trendData,
          __firstValue: trendData[0] ?? 0,
          __lastValue: trendData[trendData.length - 1] ?? 0,
          __totalDelta: (trendData[trendData.length - 1] ?? 0) - (trendData[0] ?? 0),
        };
        // 填充时间点数值
        for (const h of np.history) {
          (row as any)[h.time] = h.node_count;
        }
        return row;
      });
      return { timePoints: npSrc.time_points, rows, dimension: 'node_pools' };
    }

    if (dim === 'businesses' && src.biz) {
      const bizSrc = src.biz;
      const rows: EnhancedRow[] = bizSrc.businesses.map((b) => {
        const trendData = bizSrc.time_points.map((tp) => {
          const pt = b.history.find((h) => h.time === tp);
          return pt ? pt.node_count : 0;
        });
        const resourceType = b.resource_type ?? 'ALL';
        const row: EnhancedRow = {
          __key: `biz-${b.business_id}-${resourceType}`,
          __name: b.business_name,
          __resourceType: resourceType,
          __cards: b.cards,
          __specBreakdown: b.spec_breakdown,
          __cluster: '',
          __spec: '',
          __prefix: extractPrefix(b.business_name),
          __status: getResourceStatus(trendData),
          __isIdle: isIdlePool(trendData),
          __trendData: trendData,
          __firstValue: trendData[0] ?? 0,
          __lastValue: trendData[trendData.length - 1] ?? 0,
          __totalDelta: (trendData[trendData.length - 1] ?? 0) - (trendData[0] ?? 0),
        };
        for (const h of b.history) {
          (row as any)[h.time] = h.node_count;
        }
        return row;
      });
      return { timePoints: bizSrc.time_points, rows, dimension: 'businesses' };
    }

    if (dim === 'specs' && src.sp) {
      const spSrc = src.sp;
      const rows: EnhancedRow[] = spSrc.specs.map((s) => {
        const trendData = spSrc.time_points.map((tp) => {
          const pt = s.history.find((h) => h.time === tp);
          return pt ? pt.node_count : 0;
        });
        const row: EnhancedRow = {
          __key: `spec-${s.spec}`,
          __name: s.spec,
          __type: s.type || 'CPU',
          // 规格库里没登记过的规格取不到卡信息，留空按非 GPU/NPU 处理
          __cardCount: s.card_count ?? undefined,
          __cardModel: s.card_model ?? undefined,
          __cluster: '',
          __spec: s.spec,
          __prefix: extractPrefix(s.spec),
          __status: getResourceStatus(trendData),
          __isIdle: isIdlePool(trendData),
          __trendData: trendData,
          __firstValue: trendData[0] ?? 0,
          __lastValue: trendData[trendData.length - 1] ?? 0,
          __totalDelta: (trendData[trendData.length - 1] ?? 0) - (trendData[0] ?? 0),
        };
        for (const h of s.history) {
          (row as any)[h.time] = h.node_count;
        }
        return row;
      });
      return { timePoints: spSrc.time_points, rows, dimension: 'specs' };
    }

    return { timePoints: [], rows: [], dimension };
  };

  const tableInfo = buildTableData();

  // 导出「全部」时按当前筛选条件再取一次（不分页）
  const fetchAllRows = async (): Promise<EnhancedRow[]> => {
    if (!selectedRegionId) return [];
    const params = { ...trendParams, ...dimensionParams, page: 1, page_size: 0 };
    if (dimension === 'node_pools') {
      const d = await syncHistoryApi.getNodePoolsTrend(params) as unknown as NodePoolsTrendResponse;
      return buildTableData('node_pools', { np: d, biz: null, sp: null }).rows;
    }
    if (dimension === 'businesses') {
      const d = await syncHistoryApi.getBusinessesTrend(params) as unknown as BusinessesTrendResponse;
      return buildTableData('businesses', { np: null, biz: d, sp: null }).rows;
    }
    const d = await syncHistoryApi.getSpecsTrend(params) as unknown as SpecsTrendResponse;
    return buildTableData('specs', { np: null, biz: null, sp: d }).rows;
  };
  const hasData = dimension === 'node_pools' ? (npData?.time_points?.length ?? 0) > 0
    : dimension === 'businesses' ? (bizData?.time_points?.length ?? 0) > 0
    : (specsData?.time_points?.length ?? 0) > 0;

  // 过滤 / 排序 / 分页都由服务端完成，这里直接用返回的行
  const filteredRows = tableInfo.rows;

  // 服务端返回的面板数据：total / total_all / facets
  const currentMeta = dimension === 'node_pools' ? npData : dimension === 'businesses' ? bizData : specsData;
  const total = currentMeta?.total ?? filteredRows.length;
  const totalAll = currentMeta?.total_all ?? filteredRows.length;
  const facets = currentMeta?.facets ?? {};

  const toOptions = (values?: string[]) => (values ?? []).map((v) => ({ label: v, value: v }));

  // ── 维度专属筛选选项（来自后端 facets，筛选后不会消失）──
  const specFilterOptions = dimension === 'node_pools' ? toOptions(facets.specs) : [];
  const clusterOptions = dimension === 'node_pools' ? toOptions(facets.clusters) : [];
  const specTypeOptions = dimension === 'specs' ? toOptions(facets.types) : [];
  const businessOptions = dimension === 'businesses' ? toOptions(facets.businesses) : [];

  // 图表点击定位用的全量行（图表模式返回的是全部行）
  useEffect(() => {
    chartRowsRef.current = filteredRows;
  }, [filteredRows]);

  // ── 模糊搜索框提示语随维度变化 ──
  const searchPlaceholder = dimension === 'businesses'
    ? '搜索业务名称...'
    : dimension === 'specs'
      ? '搜索规格名称...'
      : '搜索节点池名称...';

  // ── 重置所有筛选条件 ──
  const handleResetFilters = () => {
    setSearchText('');
    setSpecFilter(undefined);
    setClusterFilter(undefined);
    setSpecTypeFilter('all');
    setBusinessFilter('all');
    setBusinessResourceView('split');
    setChangeTypeFilter('all');
    setHideIdle(false);
    setGpuOnly(false);
    setChangedOnly(false);
    setGranularity('raw');
    setSortKey(undefined);
    setSortOrder('asc');
    setHighlightedKey(null);
    setHighlightedName(null);
  };

  return (
    <div>
      <PageHeader
        title="资源变化趋势"
        description="按区域、节点池或业务维度查看资源数量随时间的变化趋势"
      />

      {/* ── 筛选栏 ── */}
      <Card size="small" style={{ marginBottom: 12 }} className="trend-filters">
        <Space wrap size="middle" style={{ width: '100%', justifyContent: 'space-between' }} className="trend-filters-row">
          <Space wrap size="middle">
            <span style={{ fontSize: 13, color: '#475467' }}>维度：</span>
            <Segmented
              value={dimension}
              onChange={(val) => setDimension(val as TrendDimension)}
              options={DIMENSION_OPTIONS}
            />

            <span style={{ fontSize: 13, color: '#475467' }}>时间范围：</span>
            <RangePicker
              value={dateRange}
              onChange={(dates) => setDateRange(dates as [Dayjs, Dayjs] | null)}
              allowClear
              placeholder={['开始', '结束']}
              style={{ width: 240 }}
            />

            <span style={{ fontSize: 13, color: '#475467' }}>粒度：</span>
            <Select
              size="small"
              value={granularity}
              onChange={(v) => setGranularity(v as TrendGranularity)}
              style={{ width: 110 }}
              options={GRANULARITY_OPTIONS}
            />

            <Button icon={<ReloadOutlined />} onClick={fetchData} loading={loading}>
              刷新
            </Button>
          </Space>

          <Segmented
            value={viewMode}
            onChange={(val) => setViewMode(val as ViewMode)}
            options={[
              { label: '图表', value: 'chart', icon: <LineChartOutlined /> },
              { label: '表格', value: 'table', icon: <TableOutlined /> },
            ]}
          />
        </Space>

        {/* ── 第二行：增强筛选区（每个维度各有一套：模糊搜索 + 维度专属筛选 + 通用筛选）── */}
        {(dimension === 'node_pools' || dimension === 'businesses' || dimension === 'specs') && (
          <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid #EAECF0' }}>
            <Space wrap size="small">
              {/* 模糊搜索（按各维度名称匹配） */}
              <Input
                size="small"
                placeholder={searchPlaceholder}
                prefix={<SearchOutlined style={{ color: '#bbb' }} />}
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                allowClear
                style={{ width: 200 }}
              />

              {/* 节点池维度：集群筛选 */}
              {dimension === 'node_pools' && clusterOptions.length > 0 && (
                <Select
                  size="small"
                  placeholder="集群筛选"
                  value={clusterFilter}
                  onChange={(val) => setClusterFilter(val)}
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  style={{ width: 160 }}
                  options={clusterOptions}
                />
              )}

              {/* 节点池维度：规格筛选 */}
              {dimension === 'node_pools' && specFilterOptions.length > 0 && (
                <Select
                  size="small"
                  placeholder="节点规格筛选"
                  value={specFilter}
                  onChange={(val) => setSpecFilter(val)}
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  style={{ width: 170 }}
                  options={specFilterOptions}
                />
              )}

              {/* 规格维度：规格类型筛选 */}
              {dimension === 'specs' && specTypeOptions.length > 0 && (
                <Select
                  size="small"
                  value={specTypeFilter}
                  onChange={(val) => setSpecTypeFilter(val)}
                  style={{ width: 140 }}
                  options={[{ label: '全部规格类型', value: 'all' }, ...specTypeOptions]}
                />
              )}

              {/* 业务维度：业务筛选 */}
              {dimension === 'businesses' && businessOptions.length > 0 && (
                <Select
                  size="small"
                  value={businessFilter}
                  onChange={(val) => setBusinessFilter(val)}
                  style={{ width: 180 }}
                  showSearch
                  optionFilterProp="label"
                  options={[{ label: '全部业务', value: 'all' }, ...businessOptions]}
                />
              )}

              {/* 业务维度：通算 / 智算 展示方式 */}
              {dimension === 'businesses' && (
                <Select
                  size="small"
                  value={businessResourceView}
                  onChange={(v) => setBusinessResourceView(v)}
                  style={{ width: 150 }}
                  options={BUSINESS_RESOURCE_VIEW_OPTIONS}
                />
              )}

              {/* 变更类型筛选 */}
              <Select
                size="small"
                value={changeTypeFilter}
                onChange={(val) => setChangeTypeFilter(val)}
                style={{ width: 120 }}
                options={CHANGE_TYPE_OPTIONS}
              />

              {/* 快捷操作 */}
              <Button
                size="small"
                icon={<EyeInvisibleOutlined />}
                type={hideIdle ? 'primary' : 'default'}
                danger={hideIdle}
                onClick={() => setHideIdle((v) => !v)}
              >
                {hideIdle ? '已隐藏闲置池' : '隐藏0资源闲置池'}
              </Button>

              {/* 只保留有变化的时间点，压掉大量「整表无变化」的列 */}
              <Button
                size="small"
                type={changedOnly ? 'primary' : 'default'}
                onClick={() => setChangedOnly((v) => !v)}
              >
                {changedOnly ? '仅变化时点 (已启用)' : '仅变化时点'}
              </Button>

              {dimension === 'node_pools' && (
                <Button
                  size="small"
                  type={gpuOnly ? 'primary' : 'default'}
                  onClick={() => setGpuOnly((v) => !v)}
                >
                  {gpuOnly ? '仅GPU (已启用)' : '仅展示GPU节点池'}
                </Button>
              )}

              <Button
                size="small"
                icon={<ClearOutlined />}
                onClick={handleResetFilters}
              >
                重置筛选
              </Button>

              {/* 筛选统计 */}
              <span style={{ fontSize: 12, color: '#888', marginLeft: 8 }}>
                <FilterOutlined /> 共 {totalAll} 条，筛选后 {total} 条
                {tableInfo.timePoints.length > 0 && `，${tableInfo.timePoints.length} 个时间点`}
              </span>
            </Space>
          </div>
        )}
      </Card>

      {error && (
        <Alert type="error" message={error} showIcon style={{ marginBottom: 12 }} closable onClose={() => setError(null)} />
      )}

      {/* ── 内容区 ── */}
      <Spin spinning={loading}>
        {!selectedRegionId ? (
          <Empty description="请选择一个区域" image={Empty.PRESENTED_IMAGE_SIMPLE} style={{ paddingTop: 80 }} />
        ) : !hasData ? (
          <Empty description="暂无趋势数据，请先执行同步操作" image={Empty.PRESENTED_IMAGE_SIMPLE} style={{ paddingTop: 80 }}>
            <Button type="primary" icon={<ReloadOutlined />} onClick={fetchData}>刷新数据</Button>
          </Empty>
        ) : viewMode === 'chart' ? (
          <Card size="small">
            {filteredRows.length === 0 ? (
              <Empty
                description="当前筛选条件下无数据，请调整筛选条件"
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                style={{ paddingTop: 60, paddingBottom: 60 }}
              >
                <Button type="link" size="small" onClick={handleResetFilters}>重置所有筛选条件</Button>
              </Empty>
            ) : (
              <>
                {/* 系列过多时一张图没法看，默认只画变化最大的前 N 条 */}
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                  <span style={{ fontSize: 12, color: '#888' }}>显示系列：</span>
                  <Select
                    size="small"
                    value={seriesLimit}
                    onChange={setSeriesLimit}
                    style={{ width: 110 }}
                    options={SERIES_LIMIT_OPTIONS}
                  />
                  <span style={{ fontSize: 12, color: '#888' }}>
                    共 {filteredRows.length} 条，按变化量取前 {seriesLimit || filteredRows.length} 条
                  </span>
                </div>
                <TrendChart
                  timePoints={tableInfo.timePoints}
                  dimension={tableInfo.dimension}
                  data={filteredRows}
                  seriesLimit={seriesLimit}
                  highlightedKey={highlightedKey}
                  onChartClick={handleChartClick}
                />
              </>
            )}
          </Card>
        ) : (
          <Card size="small">
            {total === 0 ? (
              <Empty
                description={
                  <span>
                    当前筛选条件下无数据
                    <br />
                    <Button type="link" size="small" onClick={handleResetFilters} style={{ marginTop: 8 }}>
                      重置所有筛选条件
                    </Button>
                  </span>
                }
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              />
            ) : (
              <TrendTable
                timePoints={tableInfo.timePoints}
                dimension={tableInfo.dimension}
                data={filteredRows}
                total={total}
                page={page}
                pageSize={pageSize}
                sortKey={sortKey}
                sortOrder={sortOrder}
                granularity={granularity}
                onRowHighlight={handleTableRowHighlight}
                onPageChange={(p, ps) => {
                  if (ps !== pageSize) { setPageSize(ps); setPage(1); } else { setPage(p); }
                }}
                onSortChange={(key, order) => {
                  setSortKey(key);
                  setSortOrder(order ?? 'asc');
                }}
                fetchAllRows={fetchAllRows}
                highlightedKey={highlightedKey}
              />
            )}
          </Card>
        )}
      </Spin>
    </div>
  );
};

export default ResourceTrend;

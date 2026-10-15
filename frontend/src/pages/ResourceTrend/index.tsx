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
} from 'antd';
import {
  ReloadOutlined, LineChartOutlined, TableOutlined, DownloadOutlined,
  SearchOutlined, FilterOutlined, ClearOutlined, EyeInvisibleOutlined,
} from '@ant-design/icons';
import ReactECharts from 'echarts-for-react';
import { syncHistoryApi } from '../../api/syncHistory';
import PageHeader from '../../components/PageHeader';
import { useRegion } from '../../contexts/RegionContext';
import { useResponsive } from '../../hooks/useResponsive';
import { trendAxisTooltip } from '../../utils/chartTooltip';
import { MobileCard, MobileCardList } from '../../components/MobileCardList';
import type {
  TrendDimension, ViewMode,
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

/** 表格排序状态 */
interface TableSortState {
  columnKey: string | null;
  order: 'ascend' | 'descend' | null;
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
  [timePoint: string]: number | string | boolean | number[] | undefined;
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
  '#5E7CE0', '#3AC295', '#E37D29', '#6E51E0',
  '#E61C81', '#0BB8B2', '#5E7CE0', '#DE504E',
  '#F759AB', '#5CB300', '#08979C', '#D4380D', '#391085',
  '#33BCF2', '#FFB700',
];

const GROUP_DIMENSION_OPTIONS: GroupDimensionOption[] = [
  { label: '按集群名称', value: 'cluster' },
  { label: '按节点规格', value: 'spec' },
  { label: '按资源状态', value: 'status' },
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
  'rgba(58,194,149,0.08)',
  'rgba(58,194,149,0.16)',
  'rgba(58,194,149,0.24)',
  'rgba(58,194,149,0.32)',
  'rgba(58,194,149,0.40)',
];
const TREND_RED_SCALE = [
  'rgba(222,80,78,0.08)',
  'rgba(222,80,78,0.16)',
  'rgba(222,80,78,0.24)',
  'rgba(222,80,78,0.32)',
  'rgba(222,80,78,0.40)',
];

// ════════════════════════════════════════════════════════════
// 工具函数
// ════════════════════════════════════════════════════════════

/** 格式化表格时间 — 精简为 月-日 时:分 */
const formatTableTime = (t: string): string => dayjs(t).format('MM-DD HH:mm');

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

/** 节点数 + 总卡数副行；卡片里用 <br/> 换行（外层是 span，不能塞 div） */
const renderNodesWithCards = (row: EnhancedRow, nodeCount: number): React.ReactNode => {
  const cards = totalCards(row, nodeCount);
  if (cards === null) return nodeCount;
  return (
    <>
      {nodeCount}
      <br />
      <span style={{ fontSize: 10, color: '#8A8E99' }}>{cards} 卡</span>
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

  const color = pathData.isUp ? '#3AC295' : '#DE504E';

  if (!data.length) {
    return <span style={{ color: '#c0c0c0', fontSize: 12 }}>无数据</span>;
  }

  return (
    <svg width={width} height={height} style={{ display: 'block', margin: '0 auto' }}>
      <path d={pathData.areaPath} fill={pathData.isUp ? 'rgba(58,194,149,0.12)' : 'rgba(222,80,78,0.10)'} />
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
  /** 原始行数据（由 buildTableData 产出） */
  data: EnhancedRow[];
  /** 表格↔图表联动回调 */
  onRowHighlight?: (key: string | null, name: string | null) => void;
  highlightedKey?: string | null;
}

const TrendTable: React.FC<TrendTableProps> = ({
  timePoints, dimension, data,
  onRowHighlight, highlightedKey,
}) => {
  // ── 分页 ──
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(30);
  useEffect(() => { setPage(1); }, [data]);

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

  // ── 排序状态 ──
  const [sortState, setSortState] = useState<TableSortState>({ columnKey: null, order: null });

  // ── 列过滤后的数据 ──
  const [filteredData, setFilteredData] = useState<EnhancedRow[]>(data);
  useEffect(() => { setFilteredData(data); }, [data]);

  // 变更记录缓存（避免重复计算）
  const changeRecordsCache = useRef<Map<string, ChangeRecord[]>>(new Map());
  useEffect(() => { changeRecordsCache.current.clear(); }, [data, timePoints]);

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

  // ── 排序 ──
  const sortedData = useMemo(() => {
    if (!sortState.columnKey || !sortState.order) return filteredData;
    return [...filteredData].sort((a, b) => {
      let aVal: number | string = 0;
      let bVal: number | string = 0;

      switch (sortState.columnKey) {
        case '__name':
          aVal = a.__name;
          bVal = b.__name;
          break;
        case '__spec':
          aVal = a.__spec;
          bVal = b.__spec;
          break;
        case '__lastValue':
          aVal = a.__lastValue;
          bVal = b.__lastValue;
          break;
        case '__totalDelta':
          aVal = a.__totalDelta;
          bVal = b.__totalDelta;
          break;
        case '__cluster':
          aVal = a.__cluster;
          bVal = b.__cluster;
          break;
        default:
          return 0;
      }

      if (typeof aVal === 'string' && typeof bVal === 'string') {
        return sortState.order === 'ascend'
          ? aVal.localeCompare(bVal)
          : bVal.localeCompare(aVal);
      }
      const aNum = Number(aVal);
      const bNum = Number(bVal);
      return sortState.order === 'ascend' ? aNum - bNum : bNum - aNum;
    });
  }, [filteredData, sortState]);

  // ── 分组排序（仅节点池维度）──
  const groupedSortedData = useMemo(() => {
    if (dimension !== 'node_pools') return sortedData;
    // 先按分组维度排序，组内再按排序状态排序
    return [...sortedData].sort((a, b) => {
      const ga = getGroupKey(a, groupDimension);
      const gb = getGroupKey(b, groupDimension);
      if (ga !== gb) return ga.localeCompare(gb);
      return 0; // 组内保持 sortedData 的顺序
    });
  }, [sortedData, groupDimension, dimension]);

  // ── 最终展示数据 ──
  const displayData = groupedSortedData;

  // ── 分组列 rowSpan 计算（仅节点池维度，基于当前页切片避免跨页合并断裂）──
  const groupRowSpans = useMemo(() => {
    if (dimension !== 'node_pools') return {};
    const startIdx = (page - 1) * pageSize;
    const pageData = displayData.slice(startIdx, startIdx + pageSize);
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
  }, [displayData, groupDimension, page, pageSize, dimension]);

  // ── 集群列 rowSpan（仅 node_pools 维度，基于当前页切片）──
  const clusterRowSpans = useMemo(() => {
    if (dimension !== 'node_pools') return {};
    const startIdx = (page - 1) * pageSize;
    const pageData = displayData.slice(startIdx, startIdx + pageSize);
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
  }, [dimension, displayData, page, pageSize]);

  // ── CSV 导出（仅导出当前筛选后、当前页数据）──
  const handleExportCSV = () => {
    // 使用当前页数据切片
    const startIdx = (page - 1) * pageSize;
    const pageData = displayData.slice(startIdx, startIdx + pageSize);
    if (!timePoints.length || !pageData.length) return;

    const visibleTimeCols = showDetailColumns ? timePoints : [];
    // 规格维度：GPU/NPU 规格额外导出卡信息
    const withCards = dimension === 'specs';
    const headers = [
      ...(dimension === 'node_pools' ? ['集群', '节点池', '节点规格'] : ['名称']),
      ...(dimension === 'node_pools' ? ['分组'] : []),
      '首值', '末值', '变化量',
      ...(withCards ? ['卡/台', '总卡数(首值)', '总卡数(末值)'] : []),
      ...visibleTimeCols.map(formatTableTime),
    ];
    const rows = pageData.map((row) => {
      const base = dimension === 'node_pools'
        ? [row.__cluster, row.__name, row.__spec]
        : [row.__name];
      const extra = [
        ...(dimension === 'node_pools' ? [getGroupKey(row, groupDimension)] : []),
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
    a.download = `trend-${dimension}-${dayjs().format('YYYYMMDD-HHmmss')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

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

  // ── 生成列过滤器选项 ──
  const clusterFilters = useMemo(() => {
    if (dimension !== 'node_pools') return undefined;
    const unique = [...new Set(data.map((r) => r.__cluster).filter(Boolean))].sort();
    return unique.map((v) => ({ text: v, value: v }));
  }, [dimension, data]);

  const nodePoolFilters = useMemo(() => {
    if (dimension !== 'node_pools') return undefined;
    const unique = [...new Set(data.map((r) => r.__name).filter(Boolean))].sort();
    return unique.map((v) => ({ text: v, value: v }));
  }, [dimension, data]);

  const specFilters = useMemo(() => {
    if (dimension === 'node_pools') {
      const unique = [...new Set(data.map((r) => r.__spec).filter(Boolean))].sort();
      return unique.map((v) => ({ text: v, value: v }));
    }
    if (dimension === 'specs') {
      const unique = [...new Set(data.map((r) => r.__name).filter(Boolean))].sort();
      return unique.map((v) => ({ text: v, value: v }));
    }
    return undefined;
  }, [dimension, data]);

  const typeFilters = useMemo(() => {
    if (dimension !== 'specs') return undefined;
    return ['NPU', 'GPU', 'CPU'].map((v) => ({ text: v, value: v }));
  }, [dimension]);

  const businessFilters = useMemo(() => {
    if (dimension !== 'businesses') return undefined;
    const unique = [...new Set(data.map((r) => r.__name).filter(Boolean))].sort();
    return unique.map((v) => ({ text: v, value: v }));
  }, [dimension, data]);

  // ── 排序处理 ──
  const handleTableChange: NonNullable<React.ComponentProps<typeof Table<EnhancedRow>>['onChange']> = useCallback(
    (pagination, _filters, sorter, extra) => {
      if (extra.action === 'filter' || extra.action === 'sort') {
        setFilteredData(extra.currentDataSource as EnhancedRow[]);
        if (extra.action === 'filter') setPage(1);
      }
      // sorter 可能是单个对象或数组
      const s = Array.isArray(sorter) ? sorter[0] : sorter;
      if (s && s.columnKey !== undefined) {
        setSortState({
          columnKey: String(s.columnKey),
          order: s.order ?? null,
        });
      }
    },
    [],
  );

  // ── 固定名称列 ──
  const nameCols: ColumnsType<EnhancedRow> = (() => {
    if (dimension === 'node_pools') {
      return [
        {
          title: '集群', dataIndex: '__cluster', key: '__cluster', width: 130,
          fixed: 'left' as const,
          filters: clusterFilters,
          onFilter: (value: any, record: EnhancedRow) => record.__cluster === value,
          filterSearch: true,
          sorter: true as const,
          onCell: (record: EnhancedRow) => ({
            rowSpan: clusterRowSpans[record.__key] ?? 1,
          }),
        },
        {
          title: '节点池', dataIndex: '__name', key: '__name', width: 150,
          fixed: 'left' as const,
          filters: nodePoolFilters,
          onFilter: (value: any, record: EnhancedRow) => record.__name === value,
          filterSearch: true,
          sorter: true as const,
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
          filters: specFilters,
          onFilter: (value: any, record: EnhancedRow) => record.__spec === value,
          filterSearch: true,
          sorter: true as const,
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
          filters: typeFilters,
          onFilter: (value: React.Key | boolean, record: EnhancedRow) => record.__type === value,
          render: (t: string) => <Tag color={TYPE_COLORS[t] || 'default'}>{t}</Tag>,
        },
        {
          title: '规格', dataIndex: '__name', key: '__name', width: 180,
          fixed: 'left' as const,
          filters: specFilters,
          onFilter: (value: React.Key | boolean, record: EnhancedRow) => record.__name === value,
          filterSearch: true,
          sorter: true as const,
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
    return [{
      title: '业务名称', dataIndex: '__name', key: '__name', width: 150,
      fixed: 'left' as const,
      filters: businessFilters,
      onFilter: (value: any, record: EnhancedRow) => record.__name === value,
      filterSearch: true,
      sorter: true as const,
    }];
  })();

  // ── 迷你折线图列 ──
  const sparklineCol: ColumnsType<EnhancedRow> = [{
    title: '波动',
    key: '__sparkline',
    width: 100,
    align: 'center' as const,
    render: (_: unknown, record: EnhancedRow) => (
      <Popover
        content={
          <div style={{ fontSize: 12, maxWidth: 260 }}>
            <div>节点池: <b>{record.__name}</b></div>
            <div>起始值: {record.__firstValue} → 最终值: {record.__lastValue}</div>
            <div>总变化: {record.__totalDelta >= 0 ? '+' : ''}{record.__totalDelta}</div>
            {isCardResource(record) && (
              <div>总卡数: {record.__firstValue * (record.__cardCount as number)} → {record.__lastValue * (record.__cardCount as number)}</div>
            )}
            <div style={{ marginTop: 4, color: '#888' }}>
              {record.__trendData.length} 个时间点
            </div>
          </div>
        }
        title="全周期波动"
        trigger="hover"
        placement="right"
      >
        <span style={{ cursor: 'pointer' }}>
          <Sparkline data={record.__trendData} />
        </span>
      </Popover>
    ),
  }];

  // ── 变化趋势汇总列 ──
  const trendSummaryCol: ColumnsType<EnhancedRow> = timePoints.length >= 2
    ? [{
        title: '变化趋势',
        key: '__trend',
        width: 110,
        align: 'center' as const,
        sorter: true as const,
        render: (_: unknown, row: EnhancedRow) => {
          const totalDelta = row.__totalDelta;
          const records = getChangeRecords(row);

          // 颜色分级
          const bgColor = getTrendColor(totalDelta, maxAbsDelta);

          const content = (
            <span
              style={{
                display: 'inline-block',
                padding: '3px 10px',
                borderRadius: 4,
                background: bgColor,
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer',
                color: totalDelta > 0 ? '#237804' : totalDelta < 0 ? '#a8071a' : '#666',
                border: totalDelta > 0 ? '1px solid rgba(58,194,149,0.3)'
                  : totalDelta < 0 ? '1px solid rgba(222,80,78,0.3)'
                  : '1px solid #e8e8e8',
                transition: 'all 0.2s',
              }}
            >
              {totalDelta > 0 ? `↑ +${totalDelta}` : totalDelta < 0 ? `↓ ${totalDelta}` : '— 0'}
            </span>
          );

          if (records.length === 0) {
            return (
              <Tooltip title="全周期无变更">
                {content}
              </Tooltip>
            );
          }

          const tooltipContent = (
            <div style={{ maxHeight: 260, overflowY: 'auto', fontSize: 12 }}>
              <div style={{ marginBottom: 6, fontWeight: 600 }}>
                完整变更记录 ({records.length} 次)
              </div>
              {records.map((r, i) => (
                <div key={i} style={{ marginBottom: 2, whiteSpace: 'nowrap' }}>
                  <span style={{ color: '#888' }}>{formatTableTime(r.time)}</span>
                  {' '}
                  <span>{r.from}</span>
                  {' → '}
                  <span style={{
                    color: r.delta > 0 ? '#3AC295' : '#DE504E',
                    fontWeight: 600,
                  }}>
                    {r.to}
                  </span>
                  <span style={{
                    color: r.delta > 0 ? '#3AC295' : '#DE504E',
                    marginLeft: 4,
                    fontSize: 11,
                  }}>
                    ({r.delta > 0 ? '+' : ''}{r.delta})
                  </span>
                </div>
              ))}
            </div>
          );

          return (
            <Tooltip title={tooltipContent} overlayStyle={{ maxWidth: 320 }}>
              {content}
            </Tooltip>
          );
        },
      }]
    : [];

  // ── 动态时间列（可隐藏）──
  const timeCols: ColumnsType<EnhancedRow> = timePoints.map((tp, tpIndex) => ({
    title: formatTableTime(tp),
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
            borderRadius: 2,
            display: 'inline-block',
            whiteSpace: 'nowrap',
            cursor: 'default',
            background: delta > 0 ? 'rgba(58,194,149,0.06)'
              : delta < 0 ? 'rgba(222,80,78,0.06)'
              : undefined,
          }}
        >
          {v}
          {tpIndex > 0 && delta !== 0 && (
            <span style={{
              color: delta > 0 ? '#3AC295' : '#DE504E',
              fontSize: 10,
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
    render: (_: unknown, row: EnhancedRow) => {
      const cards = totalCards(row, row.__firstValue);
      return (
        <Tooltip title={`${formatFullTime(timePoints[0])} 时的资源数量${cards !== null ? `，共 ${cards} 张卡` : ''}`}>
          <span style={{ cursor: 'default' }}>
            {row.__firstValue}
            {cards !== null && <div style={{ fontSize: 10, color: '#8A8E99', lineHeight: 1.3 }}>{cards} 卡</div>}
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
    render: (_: unknown, row: EnhancedRow) => {
      const cards = totalCards(row, row.__lastValue);
      return (
        <Tooltip title={`${formatFullTime(timePoints[timePoints.length - 1])} 时的资源数量${cards !== null ? `，共 ${cards} 张卡` : ''}`}>
          <span style={{ cursor: 'default' }}>
            {row.__lastValue}
            {cards !== null && <div style={{ fontSize: 10, color: '#8A8E99', lineHeight: 1.3 }}>{cards} 卡</div>}
          </span>
        </Tooltip>
      );
    },
  }];

  // ── 组装全部列 ──
  const allColumns: ColumnsType<EnhancedRow> = [
    ...nameCols,
    ...sparklineCol,
    ...firstValueCol,
    ...lastValueCol,
    ...visibleTimeCols,
    ...trendSummaryCol,
  ];

  // ── 窄屏：动态时间列在手机上没法横向看，改为每行一张卡片，
  //    时序数据竖向罗列（点开可见全部时间点及其相邻变化量）──
  const renderTrendCards = () => (
    <MobileCardList
      dataSource={displayData}
      rowKey={(r) => r.__key}
      pageSize={pageSize}
      current={page}
      onPageChange={setPage}
      emptyText="当前筛选条件下无数据"
      renderCard={(row) => {
        const expanded = expandedMobileKeys.has(row.__key);
        const deltaColor = row.__totalDelta > 0 ? '#3AC295' : row.__totalDelta < 0 ? '#DE504E' : '#575D6C';
        return (
          <MobileCard
            title={row.__name}
            subtitle={row.__cluster ? `${row.__cluster}${row.__spec ? ` / ${row.__spec}` : ''}` : row.__spec}
            highlighted={!!highlightedKey && highlightedKey === row.__key}
            tags={(
              <>
                {row.__type && <Tag color="purple">{row.__type}</Tag>}
                {row.__isIdle && <Tag style={{ color: '#8A8E99' }}>闲置</Tag>}
              </>
            )}
            fields={[
              { label: '起始值', value: renderNodesWithCards(row, row.__firstValue) },
              { label: '最终值', value: renderNodesWithCards(row, row.__lastValue) },
              // GPU/NPU 规格额外给出卡信息
              ...(isCardResource(row)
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
                <div className="mobile-kv-list">
                  {timePoints.map((tp, i) => {
                    const v = (row[tp] as number) ?? 0;
                    const prevVal = i > 0 ? ((row[timePoints[i - 1]] as number) ?? 0) : v;
                    const d = i > 0 ? v - prevVal : 0;
                    const cards = totalCards(row, v);
                    return (
                      <div key={tp} className="mobile-kv-row">
                        <span>{formatTableTime(tp)}</span>
                        <span className="kv-spacer" />
                        <span style={{ fontWeight: 600, color: '#252B3A' }}>{v}</span>
                        {cards !== null && (
                          <span style={{ color: '#8A8E99', fontSize: 11 }}>{cards} 卡</span>
                        )}
                        {i > 0 && d !== 0 && (
                          <span style={{ color: d > 0 ? '#3AC295' : '#DE504E', fontSize: 11, fontWeight: 600 }}>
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
          <Button size="small" icon={<DownloadOutlined />} onClick={handleExportCSV} style={{ marginLeft: 'auto' }}>
            导出 CSV
          </Button>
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
          <Button size="small" icon={<DownloadOutlined />} onClick={handleExportCSV}>
            导出 CSV
          </Button>
        </Space>
      </div>

      {/* ── 表格 ── */}
      <Table<EnhancedRow>
        rowKey="__key"
        columns={allColumns}
        dataSource={displayData}
        size="small"
        scroll={{ x: showDetailColumns ? 'max-content' : 900, y: 500 }}
        sticky={{ offsetHeader: 0 }}
        rowClassName={getRowClassName}
        onChange={handleTableChange}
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
        pagination={{
          current: page,
          pageSize: pageSize,
          size: 'small',
          showSizeChanger: true,
          showTotal: (t) => `共 ${t} 行`,
          pageSizeOptions: ['20', '30', '50', '100'],
          onChange: (p, ps) => {
            if (ps !== pageSize) {
              setPageSize(ps);
              setPage(1);
            } else {
              setPage(p);
            }
          },
        }}
        locale={{
          emptyText: <Empty description="当前筛选条件下无数据" image={Empty.PRESENTED_IMAGE_SIMPLE} />,
        }}
      />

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
  highlightedKey?: string | null;
  onChartClick?: (key: string | null, name: string | null) => void;
}

const formatChartTime = (t: string): string => dayjs(t).format('MM/DD HH:mm');

const TrendChart: React.FC<TrendChartProps> = ({
  timePoints, dimension, data,
  highlightedKey, onChartClick,
}) => {
  const chartRef = useRef<any>(null);
  const isMobile = useResponsive().isMobile;
  // 窄屏：图例与时间轴都要留位置，绘图区左右留白收窄、底部加大
  const chartHeight = isMobile ? 320 : 450;
  const chartGrid = isMobile
    ? { top: 34, left: 34, right: 8, bottom: 68 }
    : { top: 40, left: 55, right: 20, bottom: 45 };

  // 规格维度：GPU/NPU 规格在 tooltip 里额外补一行总卡数（该时间点节点数 × 单台卡数）
  const tooltipSecondary = useMemo(() => {
    if (dimension !== 'specs') return undefined;
    const byName: Record<string, number> = {};
    for (const row of data) {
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
        const row = data.find((r) => {
          const name = dimension === 'node_pools'
            ? `${r.__cluster || ''} / ${r.__name || ''}`
            : r.__name || '';
          return name === params.seriesName;
        });
        if (row) {
          onChartClick(row.__key, params.seriesName);
        }
      }
    },
  }), [data, dimension, onChartClick, chartGrid, tooltipSecondary]);

  const option = useMemo(() => {
    const times = timePoints.map(formatChartTime);

    if (dimension === 'node_pools') {
      const series = data.map((row, i) => {
        const name = `${row.__cluster || ''} / ${row.__name || ''}`;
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
          top: 0, type: 'scroll' as const, textStyle: { fontSize: 10 },
          data: series.map((s) => s.name),
        },
        grid: chartGrid,
        xAxis: { type: 'category' as const, data: times, axisLabel: { rotate: isMobile ? 60 : 35, fontSize: 10 } },
        yAxis: { type: 'value' as const, name: '节点数', minInterval: 1 },
        series,
      };
    }

    if (dimension === 'businesses') {
      const series = data.map((row, i) => {
        const isHighlighted = highlightedKey && row.__key === highlightedKey;
        const isDimmed = highlightedKey && row.__key !== highlightedKey;
        return {
          name: row.__name || '',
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
          top: 0, type: 'scroll' as const, textStyle: { fontSize: 10 },
          data: series.map((s) => s.name),
        },
        grid: chartGrid,
        xAxis: { type: 'category' as const, data: times, axisLabel: { rotate: isMobile ? 60 : 35, fontSize: 10 } },
        yAxis: { type: 'value' as const, name: '总节点数', minInterval: 1 },
        series,
      };
    }

    if (dimension === 'specs') {
      const series = data.map((row, i) => {
        const isHighlighted = highlightedKey && row.__key === highlightedKey;
        const isDimmed = highlightedKey && row.__key !== highlightedKey;
        return {
          name: row.__name || '',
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
          top: 0, type: 'scroll' as const, textStyle: { fontSize: 10 },
          data: series.map((s) => s.name),
        },
        grid: chartGrid,
        xAxis: { type: 'category' as const, data: times, axisLabel: { rotate: isMobile ? 60 : 35, fontSize: 10 } },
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
  const [viewMode, setViewMode] = useState<ViewMode>('chart');

  // ── 数据状态 ──
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [npData, setNpData] = useState<NodePoolsTrendResponse | null>(null);
  const [bizData, setBizData] = useState<BusinessesTrendResponse | null>(null);
  const [specsData, setSpecsData] = useState<SpecsTrendResponse | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const lastFetchKey = useRef<string>('');

  // ── 新增筛选状态 ──
  const [searchText, setSearchText] = useState('');
  const [specFilter, setSpecFilter] = useState<string | undefined>(undefined);
  const [changeTypeFilter, setChangeTypeFilter] = useState<ChangeFilterType>('all');
  const [hideIdle, setHideIdle] = useState(false);
  const [gpuOnly, setGpuOnly] = useState(false);
  /** 规格维度专用：按规格类型筛选（CPU / GPU / NPU） */
  const [specTypeFilter, setSpecTypeFilter] = useState<string>('all');
  /** 业务维度专用：按业务筛选 */
  const [businessFilter, setBusinessFilter] = useState<string>('all');

  // ── 图表↔表格联动状态 ──
  const [highlightedKey, setHighlightedKey] = useState<string | null>(null);
  const [highlightedName, setHighlightedName] = useState<string | null>(null);
  // 用于表格滚动定位的 ref
  const tableContainerRef = useRef<HTMLDivElement>(null);

  // ── 数据请求 ──
  const fetchData = useCallback(async () => {
    if (!selectedRegionId) return;

    const timeParams: any = {};
    if (dateRange && dateRange[0] && dateRange[1]) {
      timeParams.start_time = dateRange[0].startOf('day').toISOString();
      timeParams.end_time = dateRange[1].endOf('day').toISOString();
    }

    const fetchKey = `${dimension}|${selectedRegionId}|${timeParams.start_time || ''}|${timeParams.end_time || ''}`;
    if (fetchKey === lastFetchKey.current) return;
    lastFetchKey.current = fetchKey;

    if (abortRef.current) abortRef.current.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setLoading(true);
    setError(null);
    try {
      if (dimension === 'node_pools') {
        const data = await syncHistoryApi.getNodePoolsTrend({
          region_id: selectedRegionId, ...timeParams,
        });
        if (!ctrl.signal.aborted) setNpData(data as unknown as NodePoolsTrendResponse);
      } else if (dimension === 'businesses') {
        const data = await syncHistoryApi.getBusinessesTrend({
          region_id: selectedRegionId, ...timeParams,
        });
        if (!ctrl.signal.aborted) setBizData(data as unknown as BusinessesTrendResponse);
      } else if (dimension === 'specs') {
        const data = await syncHistoryApi.getSpecsTrend({
          region_id: selectedRegionId, ...timeParams,
        });
        if (!ctrl.signal.aborted) setSpecsData(data as unknown as SpecsTrendResponse);
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : '加载趋势数据失败';
      if (!ctrl.signal.aborted) setError(msg);
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  }, [selectedRegionId, dimension, dateRange]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ── 切换维度时重置 ──
  useEffect(() => {
    setNpData(null); setBizData(null); setSpecsData(null);
    setError(null);
    lastFetchKey.current = '';
    // 重置筛选条件
    setSearchText('');
    setSpecFilter(undefined);
    setChangeTypeFilter('all');
    setHideIdle(false);
    setGpuOnly(false);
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

  const handleChartClick = useCallback((key: string | null, _name: string | null) => {
    setHighlightedKey((prev) => (prev === key ? null : key));
    setHighlightedName((prev) => (prev === _name ? null : _name));
    // 切换到表格视图以便看到高亮行
    if (key) {
      // 尝试滚动表格到对应行
      setTimeout(() => {
        const el = document.querySelector(`.trend-row-highlighted`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 100);
    }
  }, []);

  // ════════════════════════════════════════════════════════
  // 构建增强表格数据
  // ════════════════════════════════════════════════════════

  const buildTableData = (): { timePoints: string[]; rows: EnhancedRow[]; dimension: TrendDimension } => {
    if (dimension === 'node_pools' && npData) {
      const rows: EnhancedRow[] = npData.node_pools.map((np) => {
        const trendData = npData.time_points.map((tp) => {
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
      return { timePoints: npData.time_points, rows, dimension: 'node_pools' };
    }

    if (dimension === 'businesses' && bizData) {
      const rows: EnhancedRow[] = bizData.businesses.map((b) => {
        const trendData = bizData.time_points.map((tp) => {
          const pt = b.history.find((h) => h.time === tp);
          return pt ? pt.node_count : 0;
        });
        const row: EnhancedRow = {
          __key: `biz-${b.business_id}`,
          __name: b.business_name,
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
      return { timePoints: bizData.time_points, rows, dimension: 'businesses' };
    }

    if (dimension === 'specs' && specsData) {
      const rows: EnhancedRow[] = specsData.specs.map((s) => {
        const trendData = specsData.time_points.map((tp) => {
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
      return { timePoints: specsData.time_points, rows, dimension: 'specs' };
    }

    return { timePoints: [], rows: [], dimension };
  };

  const tableInfo = buildTableData();
  const hasData = dimension === 'node_pools' ? (npData?.time_points?.length ?? 0) > 0
    : dimension === 'businesses' ? (bizData?.time_points?.length ?? 0) > 0
    : (specsData?.time_points?.length ?? 0) > 0;

  // ── 前端筛选：模糊搜索 + 规格筛选 + 变更类型 + 闲置池 + GPU ──
  const filteredRows = useMemo(() => {
    let rows = tableInfo.rows;

    // 模糊搜索（节点池名称）
    if (searchText.trim()) {
      const kw = searchText.trim().toLowerCase();
      rows = rows.filter((r) => r.__name.toLowerCase().includes(kw));
    }

    // 规格筛选（仅 node_pools 维度）
    if (specFilter && dimension === 'node_pools') {
      rows = rows.filter((r) => r.__spec === specFilter);
    }

    // 规格类型筛选（仅 specs 维度）
    if (specTypeFilter !== 'all' && dimension === 'specs') {
      rows = rows.filter((r) => r.__type === specTypeFilter);
    }

    // 业务筛选（仅 businesses 维度）
    if (businessFilter !== 'all' && dimension === 'businesses') {
      rows = rows.filter((r) => r.__name === businessFilter);
    }

    // 变更类型筛选
    if (changeTypeFilter !== 'all') {
      rows = rows.filter((r) => {
        const d = r.__totalDelta;
        switch (changeTypeFilter) {
          case 'expand': return d > 0;
          case 'shrink': return d < 0;
          case 'none': return d === 0;
          default: return true;
        }
      });
    }

    // 隐藏闲置池
    if (hideIdle) {
      rows = rows.filter((r) => !r.__isIdle);
    }

    // 仅展示 GPU 节点池（仅 node_pools 维度；规格维度用「规格类型」筛选）
    if (gpuOnly && dimension === 'node_pools') {
      rows = rows.filter((r) => r.__spec.toLowerCase().includes('gpu'));
    }

    return rows;
  }, [tableInfo.rows, searchText, specFilter, specTypeFilter, businessFilter, changeTypeFilter, hideIdle, gpuOnly, dimension]);

  // ── 规格筛选选项（从数据中提取，仅节点池维度）──
  const specFilterOptions = useMemo(() => {
    if (dimension !== 'node_pools') return [];
    const unique = [...new Set(tableInfo.rows.map((r) => r.__spec).filter(Boolean))].sort();
    return unique.map((v) => ({ label: v, value: v }));
  }, [dimension, tableInfo.rows]);

  // ── 规格类型选项（仅规格维度）──
  const specTypeOptions = useMemo(() => {
    if (dimension !== 'specs') return [];
    const present = new Set(tableInfo.rows.map((r) => r.__type).filter(Boolean) as string[]);
    // 固定按 CPU → GPU → NPU 排序，避免顺序随数据波动
    return ['CPU', 'GPU', 'NPU']
      .filter((t) => present.has(t))
      .map((t) => ({ label: t, value: t }));
  }, [dimension, tableInfo.rows]);

  // ── 业务选项（仅业务维度）──
  const businessOptions = useMemo(() => {
    if (dimension !== 'businesses') return [];
    return [...new Set(tableInfo.rows.map((r) => r.__name).filter(Boolean))].map((n) => ({ label: n, value: n }));
  }, [dimension, tableInfo.rows]);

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
    setSpecTypeFilter('all');
    setBusinessFilter('all');
    setChangeTypeFilter('all');
    setHideIdle(false);
    setGpuOnly(false);
    setHighlightedKey(null);
    setHighlightedName(null);
  };

  // ── 闲置池数量 ──
  const idleCount = useMemo(
    () => tableInfo.rows.filter((r) => r.__isIdle).length,
    [tableInfo.rows],
  );

  // 图表区需要展示筛选后的数据
  const chartData = useMemo(() => filteredRows, [filteredRows]);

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
            <span style={{ fontSize: 13, color: '#575D6C' }}>维度：</span>
            <Segmented
              value={dimension}
              onChange={(val) => setDimension(val as TrendDimension)}
              options={DIMENSION_OPTIONS}
            />

            <span style={{ fontSize: 13, color: '#575D6C' }}>时间范围：</span>
            <RangePicker
              value={dateRange}
              onChange={(dates) => setDateRange(dates as [Dayjs, Dayjs] | null)}
              allowClear
              placeholder={['开始', '结束']}
              style={{ width: 240 }}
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
          <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid #f0f0f0' }}>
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

              {/* 节点池维度：规格筛选 */}
              {dimension === 'node_pools' && specFilterOptions.length > 0 && (
                <Select
                  size="small"
                  placeholder="节点规格筛选"
                  value={specFilter}
                  onChange={(val) => setSpecFilter(val)}
                  allowClear
                  style={{ width: 150 }}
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
                {hideIdle ? `已隐藏闲置池 (${idleCount})` : `隐藏0资源闲置池 (${idleCount})`}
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
                <FilterOutlined /> 共 {tableInfo.rows.length} 条，筛选后 {filteredRows.length} 条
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
            <TrendChart
              timePoints={tableInfo.timePoints}
              dimension={tableInfo.dimension}
              data={filteredRows}
              highlightedKey={highlightedKey}
              onChartClick={handleChartClick}
            />
            {filteredRows.length === 0 && (
              <Empty
                description="当前筛选条件下无数据，请调整筛选条件"
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                style={{ marginTop: 24 }}
              />
            )}
          </Card>
        ) : (
          <Card size="small" ref={tableContainerRef as React.RefObject<HTMLDivElement>}>
            {filteredRows.length === 0 ? (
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
                onRowHighlight={handleTableRowHighlight}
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

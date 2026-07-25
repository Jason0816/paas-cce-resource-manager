/** 资源趋势图页面 — 支持区域 / 节点池 / 业务三个维度汇总趋势 */

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Select, DatePicker, Card, Spin, Empty, Space, Alert, Button,
  Segmented, Table, Tag,
} from 'antd';
import { ReloadOutlined, LineChartOutlined, TableOutlined, DownloadOutlined } from '@ant-design/icons';
import ReactECharts from 'echarts-for-react';
import { syncHistoryApi } from '../../api/syncHistory';
import PageHeader from '../../components/PageHeader';
import { useRegion } from '../../contexts/RegionContext';
import { useResizableColumns, resizableComponents } from '../../hooks/useResizableColumns';
import type {
  TrendDimension, ViewMode,
  RegionTrendItem, NodePoolsTrendResponse, BusinessesTrendResponse,
  SpecsTrendResponse,
} from '../../types/sync';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import type { ColumnsType } from 'antd/es/table';

const { RangePicker } = DatePicker;

const DIMENSION_OPTIONS: { label: string; value: TrendDimension }[] = [
  { label: '区域', value: 'region' },
  { label: '节点池', value: 'node_pools' },
  { label: '业务', value: 'businesses' },
  { label: '规格', value: 'specs' },
];

const REGION_METRICS = [
  { label: '集群数', value: 'cluster_count' },
  { label: '节点池数', value: 'node_pool_count' },
  { label: '节点总数', value: 'node_count' },
];

const LINE_COLORS = [
  '#5E7CE0', '#3AC295', '#E37D29', '#6E51E0',
  '#E61C81', '#0BB8B2', '#5E7CE0', '#DE504E',
  '#F759AB', '#5CB300', '#08979C', '#D4380D', '#391085',
  '#33BCF2', '#FFB700',
];

// ════════════════════════════════════════════════════════════
// TrendTable — 动态时间列表格
// ════════════════════════════════════════════════════════════

interface TrendTableProps {
  timePoints: string[];
  dimension: TrendDimension;
  data: any[];
}

const formatTableTime = (t: string) => dayjs(t).format('MM-DD HH:mm');

const TrendTable: React.FC<TrendTableProps> = ({ timePoints, dimension, data }) => {
  // ── 分页状态（需要跟踪当前页以正确计算跨页 rowSpan）──
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(30);

  // 数据源变更时重置到第一页
  useEffect(() => { setPage(1); }, [data]);

  // ── 跟踪过滤后的数据（Table 内部列过滤不改变 data prop，需要单独维护）──
  const [filteredData, setFilteredData] = useState(data);
  useEffect(() => { setFilteredData(data); }, [data]);

  // ── CSV 导出 ──
  const handleExportCSV = () => {
    if (!timePoints.length || !data.length) return;
    const headers = ['名称', ...timePoints.map(formatTableTime)];
    const rows = data.map((row: any) => {
      const name = dimension === 'node_pools'
        ? `${row.__cluster || ''}/${row.__name || ''}`
        : row.__name || '';
      return [name, ...timePoints.map((tp) => row[tp] ?? 0)];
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

  // ── 生成列过滤器选项 ──
  const clusterFilters = useMemo(() => {
    if (dimension !== 'node_pools') return undefined;
    const unique = [...new Set(data.map((r: any) => r.__cluster).filter(Boolean))].sort();
    return unique.map((v) => ({ text: v, value: v }));
  }, [dimension, data]);

  const nodePoolFilters = useMemo(() => {
    if (dimension !== 'node_pools') return undefined;
    const unique = [...new Set(data.map((r: any) => r.__name).filter(Boolean))].sort();
    return unique.map((v) => ({ text: v, value: v }));
  }, [dimension, data]);

  const specFilters = useMemo(() => {
    if (dimension === 'node_pools') {
      const unique = [...new Set(data.map((r: any) => r.__spec).filter(Boolean))].sort();
      return unique.map((v) => ({ text: v, value: v }));
    }
    if (dimension === 'specs') {
      const unique = [...new Set(data.map((r: any) => r.__name).filter(Boolean))].sort();
      return unique.map((v) => ({ text: v, value: v }));
    }
    return undefined;
  }, [dimension, data]);

  const typeFilters = useMemo(() => {
    if (dimension !== 'specs') return undefined;
    const TYPE_ORDER = ['NPU', 'GPU', 'CPU'];
    return TYPE_ORDER.map((v) => ({ text: v, value: v }));
  }, [dimension]);

  const businessFilters = useMemo(() => {
    if (dimension !== 'businesses') return undefined;
    const unique = [...new Set(data.map((r: any) => r.__name).filter(Boolean))].sort();
    return unique.map((v) => ({ text: v, value: v }));
  }, [dimension, data]);

  // ── 集群列合并单元格（同一集群名下合并行，基于过滤后数据按当前页计算）──
  const clusterRowSpans = useMemo(() => {
    if (dimension !== 'node_pools') return {};
    // 基于过滤后的数据，只对当前页切片计算 rowSpan
    const startIdx = (page - 1) * pageSize;
    const pageData = filteredData.slice(startIdx, startIdx + pageSize);
    const spans: Record<string, number> = {};
    let i = 0;
    while (i < pageData.length) {
      const cluster = pageData[i].__cluster;
      let j = i + 1;
      while (j < pageData.length && pageData[j].__cluster === cluster) {
        j++;
      }
      spans[pageData[i].__key] = j - i; // 每组第一行设置 rowSpan
      for (let k = i + 1; k < j; k++) {
        spans[pageData[k].__key] = 0;   // 同一组后续行隐藏
      }
      i = j;
    }
    return spans;
  }, [dimension, filteredData, page, pageSize]);

  // ── 固定名称列 ──
  const nameCols: ColumnsType<any> = (() => {
    if (dimension === 'region') {
      return [{ title: '指标', dataIndex: '__name', key: '__name', width: 100 }];
    }
    if (dimension === 'node_pools') {
      return [
        {
          title: '集群', dataIndex: '__cluster', key: '__cluster', width: 140,
          filters: clusterFilters,
          onFilter: (value: any, record: any) => record.__cluster === value,
          filterSearch: true,
          onCell: (record: any) => ({ rowSpan: clusterRowSpans[record.__key] ?? 1 }),
        },
        {
          title: '节点池', dataIndex: '__name', key: '__name', width: 160,
          filters: nodePoolFilters,
          onFilter: (value: any, record: any) => record.__name === value,
          filterSearch: true,
          render: (name: string, row: any) => {
            // 有变化（首尾不一致）时加粗显示
            if (timePoints.length >= 2) {
              const first = row[timePoints[0]] ?? 0;
              const last = row[timePoints[timePoints.length - 1]] ?? 0;
              if (first !== last) return <span style={{ fontWeight: 700 }}>{name}</span>;
            }
            return name;
          },
        },
        {
          title: '节点规格', dataIndex: '__spec', key: '__spec', width: 140,
          filters: specFilters,
          onFilter: (value: any, record: any) => record.__spec === value,
          filterSearch: true,
        },
      ];
    }
    if (dimension === 'specs') {
      const TYPE_COLORS: Record<string, string> = { NPU: 'purple', GPU: 'cyan', CPU: 'blue' };
      return [
        {
          title: '类型', dataIndex: '__type', key: '__type', width: 70,
          filters: typeFilters,
          onFilter: (value: any, record: any) => record.__type === value,
          render: (t: string) => <Tag color={TYPE_COLORS[t] || 'default'}>{t}</Tag>,
        },
        {
          title: '规格', dataIndex: '__name', key: '__name', width: 180,
          filters: specFilters,
          onFilter: (value: any, record: any) => record.__name === value,
          filterSearch: true,
        },
      ];
    }
    return [{
      title: '业务名称', dataIndex: '__name', key: '__name', width: 150,
      filters: businessFilters,
      onFilter: (value: any, record: any) => record.__name === value,
      filterSearch: true,
    }];
  })();

  // ── 动态时间列（含变化量标识）──
  const timeCols: ColumnsType<any> = timePoints.map((tp, tpIndex) => ({
    title: formatTableTime(tp),
    dataIndex: tp,
    key: tp,
    width: 100,
    align: 'center' as const,
    render: (v: number | undefined, record: any) => {
      if (v === undefined || v === null) return '-';
      // 首列无比较基准，仅显示数值
      if (tpIndex === 0) return <span>{v}</span>;

      const prevTp = timePoints[tpIndex - 1];
      const prevVal = record[prevTp] ?? 0;
      const delta = v - prevVal;

      if (delta > 0) {
        return (
          <span style={{ background: '#EDF7ED', padding: '2px 6px', borderRadius: 2, display: 'inline-block', whiteSpace: 'nowrap' }}>
            {v} <span style={{ color: '#3AC295', fontSize: 11, fontWeight: 600 }}>↑+{delta}</span>
          </span>
        );
      }
      if (delta < 0) {
        return (
          <span style={{ background: '#FFF0F0', padding: '2px 6px', borderRadius: 2, display: 'inline-block', whiteSpace: 'nowrap' }}>
            {v} <span style={{ color: '#DE504E', fontSize: 11, fontWeight: 600 }}>↓{delta}</span>
          </span>
        );
      }
      return <span>{v}</span>;
    },
  }));

  // ── "变化趋势"汇总列（仅当有 2+ 个时间点时显示）──
  const trendSummaryCol: ColumnsType<any> = timePoints.length >= 2
    ? [{
        title: '变化趋势',
        key: '__trend',
        width: 110,
        align: 'center' as const,
        render: (_: any, row: any) => {
          const first = row[timePoints[0]] ?? 0;
          const last = row[timePoints[timePoints.length - 1]] ?? 0;
          const totalDelta = last - first;
          if (totalDelta > 0) return <Tag color="success">↑ +{totalDelta}</Tag>;
          if (totalDelta < 0) return <Tag color="error">↓ {totalDelta}</Tag>;
          return <Tag>— 0</Tag>;
        },
      }]
    : [];

  const defaultColumns: ColumnsType<any> = [...nameCols, ...timeCols, ...trendSummaryCol];
  const { columns, components } = useResizableColumns<any>(defaultColumns, 'resource-trend');

  return (
    <>
      <div style={{ marginBottom: 8, textAlign: 'right' }}>
        <Button size="small" icon={<DownloadOutlined />} onClick={handleExportCSV}>
          导出 CSV
        </Button>
      </div>
      <Table
        rowKey="__key"
        columns={columns}
        components={components}
        dataSource={data}
        size="small"
        scroll={{ x: 'max-content' }}
        onChange={(_p, _f, _s, extra) => {
          // 只在列过滤/排序变化时更新 filteredData（分页变化时跳过）
          if (extra.action === 'filter' || extra.action === 'sort') {
            setFilteredData(extra.currentDataSource as any[]);
            setPage(1);
          }
        }}
        pagination={{
          current: page,
          pageSize: pageSize,
          size: 'small',
          showSizeChanger: true,
          showTotal: (t) => `共 ${t} 行`,
          onChange: (p, ps) => {
            setPage(ps !== pageSize ? (setPageSize(ps), 1) : p);
          },
        }}
      />
    </>
  );
};

// ════════════════════════════════════════════════════════════
// TrendChart — 多条折线图
// ════════════════════════════════════════════════════════════

interface TrendChartProps {
  timePoints: string[];
  dimension: TrendDimension;
  data: any[];       // table-ready data
  metric?: string;   // for region dimension
}

const formatChartTime = (t: string) => dayjs(t).format('MM/DD HH:mm');

const TrendChart: React.FC<TrendChartProps> = ({ timePoints, dimension, data, metric }) => {
  const chartRef = useRef<any>(null);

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

  const option = (() => {
    const times = timePoints.map(formatChartTime);

    if (dimension === 'region') {
      // 区域维度：最多显示 3 条线（cluster_count, node_pool_count, node_count）
      const series = REGION_METRICS.map((m, i) => ({
        name: m.label,
        type: 'line' as const,
        smooth: true,
        data: data.map((row) => row[m.value] ?? 0),
        itemStyle: { color: LINE_COLORS[i] },
        symbol: 'circle',
        symbolSize: 4,
      }));
      return {
        tooltip: { trigger: 'axis' as const },
        legend: { top: 0, data: REGION_METRICS.map((m) => m.label) },
        grid: { top: 35, left: 50, right: 20, bottom: 40 },
        xAxis: { type: 'category' as const, data: times, axisLabel: { rotate: 30, fontSize: 10 } },
        yAxis: { type: 'value' as const, minInterval: 1 },
        series,
      };
    }

    if (dimension === 'node_pools') {
      const series = data.map((row, i) => ({
        name: `${row.__cluster || ''} / ${row.__name || ''}`,
        type: 'line' as const,
        smooth: true,
        data: timePoints.map((tp) => row[tp] ?? 0),
        itemStyle: { color: LINE_COLORS[i % LINE_COLORS.length] },
        symbol: 'circle',
        symbolSize: 3,
      }));
      return {
        tooltip: { trigger: 'axis' as const },
        legend: {
          top: 0, type: 'scroll' as const, textStyle: { fontSize: 10 },
          data: series.map((s) => s.name),
        },
        grid: { top: 40, left: 50, right: 20, bottom: 40 },
        xAxis: { type: 'category' as const, data: times, axisLabel: { rotate: 30, fontSize: 10 } },
        yAxis: { type: 'value' as const, name: '节点数', minInterval: 1 },
        series,
      };
    }

    if (dimension === 'businesses') {
      const series = data.map((row, i) => ({
        name: row.__name || '',
        type: 'line' as const,
        smooth: true,
        data: timePoints.map((tp) => row[tp] ?? 0),
        itemStyle: { color: LINE_COLORS[i % LINE_COLORS.length] },
        symbol: 'circle',
        symbolSize: 3,
      }));
      return {
        tooltip: { trigger: 'axis' as const },
        legend: {
          top: 0, type: 'scroll' as const, textStyle: { fontSize: 10 },
          data: series.map((s) => s.name),
        },
        grid: { top: 40, left: 50, right: 20, bottom: 40 },
        xAxis: { type: 'category' as const, data: times, axisLabel: { rotate: 30, fontSize: 10 } },
        yAxis: { type: 'value' as const, name: '总节点数', minInterval: 1 },
        series,
      };
    }

    if (dimension === 'specs') {
      const series = data.map((row, i) => ({
        name: row.__name || '',
        type: 'line' as const,
        smooth: true,
        data: timePoints.map((tp) => row[tp] ?? 0),
        itemStyle: { color: LINE_COLORS[i % LINE_COLORS.length] },
        symbol: 'circle',
        symbolSize: 3,
      }));
      return {
        tooltip: { trigger: 'axis' as const },
        legend: {
          top: 0, type: 'scroll' as const, textStyle: { fontSize: 10 },
          data: series.map((s) => s.name),
        },
        grid: { top: 40, left: 50, right: 20, bottom: 40 },
        xAxis: { type: 'category' as const, data: times, axisLabel: { rotate: 30, fontSize: 10 } },
        yAxis: { type: 'value' as const, name: '节点数', minInterval: 1 },
        series,
      };
    }

    return null;
  })();

  if (!option) return <Empty description="暂无图表数据" image={Empty.PRESENTED_IMAGE_SIMPLE} />;

  return (
    <div style={{ position: 'relative' }}>
      <Button
        size="small" icon={<DownloadOutlined />} onClick={handleDownload}
        style={{ position: 'absolute', top: 0, right: 0, zIndex: 10 }}
      >
        导出图片
      </Button>
      <ReactECharts ref={chartRef} option={option} style={{ height: 450 }} notMerge lazyUpdate />
    </div>
  );
};

// ════════════════════════════════════════════════════════════
// ResourceTrend — 主页面
// ════════════════════════════════════════════════════════════

const ResourceTrend: React.FC = () => {
  const { regions, selectedRegionId, setSelectedRegionId } = useRegion();

  // 筛选状态
  const [dimension, setDimension] = useState<TrendDimension>('region');
  const [metric, setMetric] = useState<string>('cluster_count');
  const [dateRange, setDateRange] = useState<[Dayjs, Dayjs] | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('chart');

  // 数据状态
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [regionData, setRegionData] = useState<RegionTrendItem[]>([]);
  const [npData, setNpData] = useState<NodePoolsTrendResponse | null>(null);
  const [bizData, setBizData] = useState<BusinessesTrendResponse | null>(null);
  const [specsData, setSpecsData] = useState<SpecsTrendResponse | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const lastFetchKey = useRef<string>('');

  // 获取数据
  const fetchData = useCallback(async () => {
    if (!selectedRegionId) return;

    const timeParams: any = {};
    if (dateRange && dateRange[0] && dateRange[1]) {
      timeParams.start_time = dateRange[0].startOf('day').toISOString();
      timeParams.end_time = dateRange[1].endOf('day').toISOString();
    }

    const fetchKey = `${dimension}|${selectedRegionId}|${timeParams.start_time || ''}|${timeParams.end_time || ''}`;
    if (fetchKey === lastFetchKey.current) return; // 避免重复请求
    lastFetchKey.current = fetchKey;

    if (abortRef.current) abortRef.current.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setLoading(true);
    setError(null);
    try {
      if (dimension === 'region') {
        const data = await syncHistoryApi.getRegionTrend({
          region_id: selectedRegionId, ...timeParams,
        });
        if (!ctrl.signal.aborted) setRegionData((Array.isArray(data) ? data : []) as RegionTrendItem[]);
      } else if (dimension === 'node_pools') {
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
    } catch (e: any) {
      if (!ctrl.signal.aborted) setError(e?.message || '加载趋势数据失败');
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  }, [selectedRegionId, dimension, dateRange]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // 切换维度时重置 metric
  useEffect(() => {
    setRegionData([]); setNpData(null); setBizData(null); setSpecsData(null);
    setError(null);
    lastFetchKey.current = '';
    if (dimension === 'region') setMetric('cluster_count');
  }, [dimension]);

  // ════════════════════════════════════════════════════════
  // 构建表格数据
  // ════════════════════════════════════════════════════════

  const buildTableData = (): { timePoints: string[]; rows: any[]; dimension: TrendDimension } => {
    if (dimension === 'region') {
      // 区域维度表格：行为指标，列为时间
      const rows = REGION_METRICS.map((m) => {
        const row: any = { __key: m.value, __name: m.label };
        for (const r of regionData) {
          row[r.sync_time] = (r as any)[m.value] ?? 0;
        }
        return row;
      });
      return { timePoints: regionData.map((r) => r.sync_time), rows, dimension: 'region' };
    }

    if (dimension === 'node_pools' && npData) {
      const rows = npData.node_pools.map((np) => {
        const row: any = {
          __key: `np-${np.node_pool_id}`,
          __name: np.node_pool_name,
          __cluster: np.cluster_name,
          __spec: np.spec || '-',
        };
        for (const h of np.history) {
          row[h.time] = h.node_count;
        }
        return row;
      });
      return { timePoints: npData.time_points, rows, dimension: 'node_pools' };
    }

    if (dimension === 'businesses' && bizData) {
      const rows = bizData.businesses.map((b) => {
        const row: any = {
          __key: `biz-${b.business_id}`,
          __name: b.business_name,
        };
        for (const h of b.history) {
          row[h.time] = h.node_count;
        }
        return row;
      });
      return { timePoints: bizData.time_points, rows, dimension: 'businesses' };
    }

    if (dimension === 'specs' && specsData) {
      const rows = specsData.specs.map((s) => {
        const row: any = {
          __key: `spec-${s.spec}`,
          __name: s.spec,
          __type: s.type || 'CPU',
        };
        for (const h of s.history) {
          row[h.time] = h.node_count;
        }
        return row;
      });
      return { timePoints: specsData.time_points, rows, dimension: 'specs' };
    }

    return { timePoints: [], rows: [], dimension };
  };

  const tableInfo = buildTableData();
  const hasData = dimension === 'region' ? regionData.length > 0
    : dimension === 'node_pools' ? (npData?.time_points?.length ?? 0) > 0
    : dimension === 'businesses' ? (bizData?.time_points?.length ?? 0) > 0
    : (specsData?.time_points?.length ?? 0) > 0;

  return (
    <div>
      <PageHeader
        title="资源变化趋势"
        description="按区域、节点池或业务维度查看资源数量随时间的变化趋势"
      />

      {/* ── 筛选栏 ── */}
      <Card size="small" style={{ marginBottom: 16 }}>
        <Space wrap size="middle" style={{ width: '100%', justifyContent: 'space-between' }}>
          <Space wrap size="middle">
            <span style={{ fontSize: 13, color: '#575D6C' }}>维度：</span>
            <Segmented
              value={dimension}
              onChange={(val) => setDimension(val as TrendDimension)}
              options={DIMENSION_OPTIONS}
            />

            {dimension === 'region' && (
              <>
                <span style={{ fontSize: 13, color: '#575D6C' }}>指标：</span>
                <Select style={{ width: 120 }} value={metric} onChange={setMetric} options={REGION_METRICS} />
              </>
            )}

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
              data={tableInfo.rows}
              metric={metric}
            />
          </Card>
        ) : (
          <Card size="small">
            <TrendTable
              timePoints={tableInfo.timePoints}
              dimension={tableInfo.dimension}
              data={tableInfo.rows}
            />
          </Card>
        )}
      </Spin>
    </div>
  );
};

export default ResourceTrend;

/** 资源趋势图页面 — 支持区域 / 节点池 / 业务三个维度汇总趋势 */

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Select, DatePicker, Card, Spin, Empty, Space, Typography, Alert, Button,
  Segmented, Table,
} from 'antd';
import { ReloadOutlined, LineChartOutlined, TableOutlined, DownloadOutlined } from '@ant-design/icons';
import ReactECharts from 'echarts-for-react';
import { syncHistoryApi } from '../../api/syncHistory';
import { useRegion } from '../../contexts/RegionContext';
import { useResizableColumns, resizableComponents } from '../../hooks/useResizableColumns';
import type {
  TrendDimension, ViewMode,
  RegionTrendItem, NodePoolsTrendResponse, BusinessesTrendResponse,
} from '../../types/sync';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import type { ColumnsType } from 'antd/es/table';

const { Title } = Typography;
const { RangePicker } = DatePicker;

const DIMENSION_OPTIONS: { label: string; value: TrendDimension }[] = [
  { label: '区域', value: 'region' },
  { label: '节点池', value: 'node_pools' },
  { label: '业务', value: 'businesses' },
];

const REGION_METRICS = [
  { label: '集群数', value: 'cluster_count' },
  { label: '节点池数', value: 'node_pool_count' },
  { label: '节点总数', value: 'node_count' },
];

const LINE_COLORS = [
  '#1890ff', '#52c41a', '#fa8c16', '#ff4d4f', '#722ed1',
  '#13c2c2', '#eb2f96', '#faad14', '#2f54eb', '#a0d911',
  '#f759ab', '#5b8c00', '#08979c', '#d4380d', '#391085',
];

// ════════════════════════════════════════════════════════════
// TrendTable — 动态时间列表格（支持单元格合并 + 列宽调整）
// ════════════════════════════════════════════════════════════

interface TrendTableProps {
  timePoints: string[];
  dimension: TrendDimension;
  data: any[];
}

const formatTableTime = (t: string) => dayjs(t).format('MM-DD HH:mm');

const TrendTable: React.FC<TrendTableProps> = ({ timePoints, dimension, data }) => {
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

  // ── 排序 + 计算集群名称合并 ──
  const sortedData = useMemo(() => {
    if (dimension !== 'node_pools') return data;
    // 按集群名排序，保持同一集群的节点池聚集
    return [...data].sort((a, b) => {
      const ca = (a.__cluster || '');
      const cb = (b.__cluster || '');
      if (ca !== cb) return ca.localeCompare(cb);
      return (a.__name || '').localeCompare(b.__name || '');
    });
  }, [data, dimension]);

  // 计算每行在 "集群" 列上的 rowSpan
  const clusterRowSpans = useMemo(() => {
    if (dimension !== 'node_pools') return [];
    const spans: number[] = new Array(sortedData.length).fill(1);
    let i = 0;
    while (i < sortedData.length) {
      const current = sortedData[i].__cluster || '';
      let j = i + 1;
      while (j < sortedData.length && (sortedData[j].__cluster || '') === current) {
        j++;
      }
      const count = j - i;
      spans[i] = count;
      for (let k = i + 1; k < j; k++) {
        spans[k] = 0;
      }
      i = j;
    }
    return spans;
  }, [sortedData, dimension]);

  // ── 固定名称列 ──
  const nameCols: ColumnsType<any> = (() => {
    if (dimension === 'region') {
      return [{ title: '指标', dataIndex: '__name', key: '__name', width: 100 }];
    }
    if (dimension === 'node_pools') {
      return [
        {
          title: '集群', dataIndex: '__cluster', key: '__cluster', width: 140,
          onCell: (_: any, index?: number) => {
            if (index === undefined) return {};
            return { rowSpan: clusterRowSpans[index] || 0 };
          },
        },
        {
          title: '节点池', dataIndex: '__name', key: '__name', width: 160,
        },
        {
          title: '节点规格', dataIndex: '__spec', key: '__spec', width: 140,
        },
      ];
    }
    return [{ title: '业务名称', dataIndex: '__name', key: '__name', width: 150 }];
  })();

  // ── 动态时间列 ──
  const timeCols: ColumnsType<any> = timePoints.map((tp) => ({
    title: formatTableTime(tp),
    dataIndex: tp,
    key: tp,
    width: 90,
    align: 'center' as const,
    render: (v: number | undefined) => (v !== undefined && v !== null ? v : '-'),
  }));

  const defaultColumns: ColumnsType<any> = [...nameCols, ...timeCols];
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
        dataSource={sortedData}
        size="small"
        scroll={{ x: 'max-content' }}
        pagination={{ pageSize: 30, size: 'small', showSizeChanger: true, showTotal: (t) => `共 ${t} 行` }}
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
    setRegionData([]); setNpData(null); setBizData(null);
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

    return { timePoints: [], rows: [], dimension };
  };

  const tableInfo = buildTableData();
  const hasData = dimension === 'region' ? regionData.length > 0
    : dimension === 'node_pools' ? (npData?.time_points?.length ?? 0) > 0
    : (bizData?.time_points?.length ?? 0) > 0;

  return (
    <div>
      <Title level={4} style={{ marginBottom: 16 }}>
        <LineChartOutlined style={{ marginRight: 8 }} />
        资源变化趋势
      </Title>

      {/* ── 筛选栏 ── */}
      <Card size="small" style={{ marginBottom: 16 }}>
        <Space wrap size="middle" style={{ width: '100%', justifyContent: 'space-between' }}>
          <Space wrap size="middle">
            <span style={{ fontSize: 13, color: '#666' }}>维度：</span>
            <Segmented
              value={dimension}
              onChange={(val) => setDimension(val as TrendDimension)}
              options={DIMENSION_OPTIONS}
            />

            {dimension === 'region' && (
              <>
                <span style={{ fontSize: 13, color: '#666' }}>指标：</span>
                <Select style={{ width: 120 }} value={metric} onChange={setMetric} options={REGION_METRICS} />
              </>
            )}

            <span style={{ fontSize: 13, color: '#666' }}>时间范围：</span>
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

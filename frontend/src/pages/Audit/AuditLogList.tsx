/** 审计日志页面 */

import React, { useState, useEffect, useCallback } from 'react';
import { Table, Select, Space, DatePicker, Card, Row, Col } from 'antd';
import ReactECharts from 'echarts-for-react';
import { useNavigate } from 'react-router-dom';
import { auditLogApi, AuditLogPageResult, AuditStatItem } from '../../api/auditLogs';
import { AuditLog } from '../../types';
import { useResizableColumns } from '../../hooks/useResizableColumns';
import EmptyGuide from '../../components/EmptyGuide';
import PageHeader from '../../components/PageHeader';
import dayjs from 'dayjs';
import type { ColumnsType } from 'antd/es/table';

const TARGET_ROUTE_MAP: Record<string, string> = {
  region: '/regions',
  cluster: '/resources',
  node_pool_tags: '/resources',
  business: '/businesses',
  business_requirement: '/businesses',
  spec_replace_rule: '/specs',
  spec: '/specs',
  supply: '/supplies',
  allocation: '/gap',
  data: '/data-io',
};

const AuditLogList: React.FC = () => {
  const navigate = useNavigate();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [operationFilter, setOperationFilter] = useState<string | undefined>();
  const [targetTypeFilter, setTargetTypeFilter] = useState<string | undefined>();
  // #11: 日期范围筛选
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs | null, dayjs.Dayjs | null] | null>(null);
  // #11: 统计图表数据
  const [stats, setStats] = useState<AuditStatItem[]>([]);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const startTime = dateRange?.[0] ? dateRange[0].startOf('day').toISOString() : undefined;
      const endTime = dateRange?.[1] ? dateRange[1].endOf('day').toISOString() : undefined;
      const data = await auditLogApi.list(page, pageSize, operationFilter, targetTypeFilter, startTime, endTime);
      const result = data as unknown as AuditLogPageResult;
      setLogs(result?.items || []);
      setTotal(result?.total || 0);
    } catch {
      setLogs([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, operationFilter, targetTypeFilter, dateRange]);

  const fetchStats = async () => {
    try {
      const data = await auditLogApi.getStats();
      setStats((data || []) as unknown as AuditStatItem[]);
    } catch { setStats([]); }
  };

  useEffect(() => { fetchLogs(); }, [fetchLogs]);
  useEffect(() => { fetchStats(); }, []);

  const handleTargetClick = (targetType: string, targetId: number | null) => {
    const route = TARGET_ROUTE_MAP[targetType];
    if (route) {
      navigate(route);
    }
  };

  const columns: ColumnsType<AuditLog> = [
    { title: '操作', dataIndex: 'operation', key: 'operation', width: 110 },
    {
      title: '目标类型', dataIndex: 'target_type', key: 'target_type', width: 130,
      render: (v: string) => <span style={{ cursor: 'pointer', color: TARGET_ROUTE_MAP[v] ? '#1476FF' : 'inherit' }} onClick={() => handleTargetClick(v, null)}>{v}</span>,
    },
    {
      title: '目标ID', dataIndex: 'target_id', key: 'target_id', width: 80,
      render: (v: number | null) => v != null ? <span style={{ color: '#8C8C8C' }}>{v}</span> : '-',
    },
    { title: '详情', dataIndex: 'detail', key: 'detail', ellipsis: true },
    { title: '时间', dataIndex: 'timestamp', key: 'timestamp', width: 180, render: (v: string) => v ? new Date(v).toLocaleString() : '-' },
  ];

  const { columns: resizableColumns, components } = useResizableColumns<AuditLog>(columns);

  const operationOptions = ['create', 'update', 'delete', 'import', 'sync', 'save_allocations', 'create_supply', 'update_supply', 'delete_supply'].map((o) => ({ label: o, value: o }));
  const targetTypeOptions = ['region', 'cluster', 'node_pool_tags', 'business', 'business_requirement', 'sub_process', 'spec_replace_rule', 'spec', 'supply', 'allocation', 'data'].map((t) => ({ label: t, value: t }));

  // #11: 操作统计柱状图
  const statsOption = stats.length > 0 ? {
    title: { text: '操作频次统计', left: 'center', textStyle: { fontSize: 13 } },
    tooltip: { trigger: 'axis' as const },
    grid: { top: 40, left: 80, right: 20, bottom: 40 },
    xAxis: { type: 'category' as const, data: stats.map((s) => s.operation), axisLabel: { rotate: 45, fontSize: 10 } },
    yAxis: { type: 'value' as const },
    series: [{
      name: '次数', type: 'bar',
      data: stats.map((s) => s.count),
      itemStyle: { color: '#1476FF' },
      barWidth: stats.length > 10 ? 16 : 24,
    }],
  } : null;

  return (
    <div>
      <PageHeader
        title="操作日志"
        description="所有数据变更操作的审计记录，支持按操作类型、目标类型和时间范围筛选"
      />
      <Row gutter={16}>
        <Col xs={24} lg={16}>
          <div className="huawei-filter-bar" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span>操作类型：</span>
            <Select allowClear style={{ width: 130 }} value={operationFilter} onChange={(v) => { setOperationFilter(v); setPage(1); }} options={operationOptions} placeholder="全部" />
            <span>目标类型：</span>
            <Select allowClear style={{ width: 150 }} value={targetTypeFilter} onChange={(v) => { setTargetTypeFilter(v); setPage(1); }} options={targetTypeOptions} placeholder="全部" />
            <span>时间范围：</span>
            <DatePicker.RangePicker
              value={dateRange as any}
              onChange={(dates) => { setDateRange(dates as [dayjs.Dayjs | null, dayjs.Dayjs | null] | null); setPage(1); }}
              allowClear
              style={{ width: 240 }}
            />
          </div>
          <Table
            rowKey="id"
            columns={resizableColumns}
            components={components}
            dataSource={logs}
            loading={loading}
            scroll={{ x: 'max-content' }}
            locale={{ emptyText: <EmptyGuide description="暂无操作日志" /> }}
            pagination={{
              current: page,
              pageSize,
              total,
              showSizeChanger: true,
              onChange: (p, ps) => { setPage(p); setPageSize(ps); },
            }}
          />
        </Col>
        <Col xs={24} lg={8}>
          <Card size="small" title="操作统计" style={{ marginBottom: 12 }}>
            {statsOption
              ? <ReactECharts option={statsOption} style={{ height: 300 }} notMerge={true} lazyUpdate={true} />
              : <div style={{ textAlign: 'center', color: '#8C8C8C', padding: 40 }}>暂无统计数据</div>}
          </Card>
        </Col>
      </Row>
    </div>
  );
};

export default AuditLogList;

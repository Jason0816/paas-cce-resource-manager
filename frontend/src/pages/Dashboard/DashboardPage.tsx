import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Row, Col, Card, Statistic, Table, Tag, Select, Spin, Alert, Button, Space, Empty, DatePicker, Checkbox, Radio, Tooltip, List, Badge, Divider } from 'antd';
import { TeamOutlined, ClusterOutlined, WarningOutlined, CheckCircleOutlined, DownloadOutlined, FileTextOutlined, CloudOutlined, ThunderboltOutlined, TagOutlined, PlusOutlined, ShoppingOutlined, LineChartOutlined, SyncOutlined, ClockCircleOutlined } from '@ant-design/icons';
import ReactECharts from 'echarts-for-react';
import { useNavigate } from 'react-router-dom';
import { dashboardApi } from '../../api/dashboard';
import { syncApi } from '../../api/sync';
import { useRegion } from '../../contexts/RegionContext';
import { DashboardSummary, GapDetailRow, PendingTasks } from '../../types';
import RegionGuide from '../../components/RegionGuide';
import PageHeader from '../../components/PageHeader';
import { HUAWEI_CHART_COLORS } from '../../styles/theme';
import useResponsive from '../../hooks/useResponsive';
import { confineTooltip } from '../../utils/chartTooltip';
import dayjs from 'dayjs';
import type { ColumnsType } from 'antd/es/table';

const TYPE_COLOR: Record<string, string> = { CPU: '#5E7CE0', GPU: '#12B76A', NPU: '#F79009' };

function getSatisfactionColor(rate: number): string {
  if (rate >= 0.8) return '#12B76A';
  if (rate >= 0.6) return '#F79009';
  return '#F04438';
}

const DashboardPage: React.FC = () => {
  const { regions, selectedRegionId } = useRegion();
  const navigate = useNavigate();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [pendingTasks, setPendingTasks] = useState<PendingTasks | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncReady, setSyncReady] = useState<boolean>(false);

  const [regionId, setRegionId] = useState<number | undefined>(undefined);
  const [source, setSource] = useState<string>('manual');
  const [targetDate, setTargetDate] = useState<string | null>(null);
  const [includeSupply, setIncludeSupply] = useState(false);
  const [onlyGaps, setOnlyGaps] = useState(true);

  const { isMobile, isCompact } = useResponsive();
  // 图表高度随断点收缩：窄屏下 320px 加上坐标轴留白会占满整屏
  const chartHeight = isMobile ? 240 : isCompact ? 280 : 320;

  const abortRef = useRef<AbortController | null>(null);

  const fetchSummary = useCallback(async () => {
    if (abortRef.current) abortRef.current.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setError(null);
    try {
      const data = await dashboardApi.getSummary(regionId, source, targetDate, includeSupply);
      if (!ctrl.signal.aborted) {
        setSummary(data as unknown as DashboardSummary);
      }
    } catch (e: any) {
      if (!ctrl.signal.aborted) {
        setError(e?.message || '加载仪表盘数据失败');
      }
    } finally {
      if (!ctrl.signal.aborted) {
        setLoading(false);
      }
    }
  }, [regionId, source, targetDate, includeSupply]);

  useEffect(() => { fetchSummary(); }, [fetchSummary]);

  const fetchPendingTasks = useCallback(async () => {
    try {
      const data = await dashboardApi.getPendingTasks();
      setPendingTasks(data as unknown as PendingTasks);
    } catch {
      // 待处理任务获取失败不阻塞主流程
    }
  }, []);

  useEffect(() => { fetchPendingTasks(); }, [fetchPendingTasks]);

  // 获取同步状态
  useEffect(() => {
    syncApi.status().then((data: any) => {
      setSyncReady(data?.ready ?? false);
    }).catch(() => setSyncReady(false));
  }, []);

  if (error && !summary) {
    return (
      <div style={{ padding: 48 }}>
        <Alert type="error" message={error} showIcon />
        <Button type="primary" style={{ marginTop: 16 }} onClick={fetchSummary}>重新加载</Button>
      </div>
    );
  }

  const c = summary?.cards;
  const bizSatisfaction = summary?.business_satisfaction || [];
  const gapTrend = summary?.gap_trend || [];
  const satisfactionRanking = summary?.satisfaction_ranking || [];
  const gapDetails = summary?.gap_details || [];

  // === 指标卡片（Phase 1/2 样板：大数字 + 语义色 + 图标气泡） ===
  const renderCards = () => {
    if (!c) return null;
    const rateColor = getSatisfactionColor(c.overall_satisfaction_rate);
    const rateText = `${(c.overall_satisfaction_rate * 100).toFixed(1)}%`;
    const hasGap = c.max_gap_count > 0;
    const warnText = hasGap ? `${c.max_gap_spec} 缺口 ${c.max_gap_count}` : '无预警';

    const metrics: Array<{
      label: string;
      value: React.ReactNode;
      icon: React.ReactNode;
      tone?: string;
      sub?: React.ReactNode;
      small?: boolean;
      valueStyle?: React.CSSProperties;
    }> = [
      { label: '总业务数', value: c.total_businesses, icon: <TeamOutlined /> },
      { label: '总节点数', value: c.total_nodes, icon: <ClusterOutlined /> },
      { label: '需求实例数', value: c.requirement_count, icon: <FileTextOutlined /> },
      { label: '可供应总量', value: c.total_supply_quantity, icon: <CloudOutlined />, tone: 'violet' },
      {
        label: '全局平均满足率',
        value: rateText,
        icon: <CheckCircleOutlined />,
        tone: c.overall_satisfaction_rate >= 0.8 ? 'success' : c.overall_satisfaction_rate >= 0.6 ? 'warning' : 'error',
        valueStyle: { color: rateColor },
      },
      {
        label: '30天缺口预警',
        value: warnText,
        icon: <WarningOutlined />,
        tone: hasGap ? 'error' : 'success',
        small: true,
        valueStyle: hasGap ? { color: '#F04438' } : undefined,
      },
    ];

    return (
      <Row gutter={[12, 12]} style={{ marginBottom: 20 }}>
        {metrics.map((m) => (
          <Col xs={12} sm={8} md={8} lg={4} key={m.label}>
            <div className={`metric-card${m.tone ? ` tone-${m.tone}` : ''}`}>
              <div className="metric-head">
                <span className="metric-label">{m.label}</span>
                <span className="metric-icon">{m.icon}</span>
              </div>
              <div className={`metric-value${m.small ? ' is-small' : ''}`} style={m.valueStyle}>
                {m.value}
              </div>
              {m.sub && <div className="metric-sub">{m.sub}</div>}
            </div>
          </Col>
        ))}
      </Row>
    );
  };

  // === 分组并排柱状图：左侧总需求 / 右侧已分配 ===
  const satisfactionBarOption = (() => {
    if (bizSatisfaction.length === 0) return null;
    const bizNames = bizSatisfaction.map((b) => b.business_name);
    const demandData = bizSatisfaction.map((b) => Object.values(b.demands).reduce((s, v) => s + v, 0));
    const allocatedData = bizSatisfaction.map((b) => {
      const specs = Object.keys(b.demands);
      return specs.reduce((s, sp) => s + (b.allocated[sp] || 0), 0);
    });
    const supplyData = bizSatisfaction.map((b) => Object.values(b.supply).reduce((s, v) => s + v, 0));

    const barCount = bizNames.length;
    const barWidth = barCount > 15 ? 8 : barCount > 8 ? 14 : undefined;
    const barGap = barCount > 15 ? '30%' : '20%';

    const series: any[] = [
      {
        name: '总需求', type: 'bar', data: demandData,
        itemStyle: { color: HUAWEI_CHART_COLORS[0], borderRadius: [6, 6, 0, 0] },
        barWidth,
        barGap,
        label: {
          show: true, position: 'top',
          formatter: (params: any) => `${(bizSatisfaction[params.dataIndex]?.satisfaction_rate * 100).toFixed(0)}%`,
          color: '#101828', fontSize: 11, fontWeight: 'bold',
        },
      },
      {
        name: '已分配', type: 'bar', data: allocatedData,
        itemStyle: { color: HUAWEI_CHART_COLORS[2], borderRadius: [6, 6, 0, 0] },
        barWidth,
      },
    ];
    if (includeSupply) {
      series.push({
        name: '可供应', type: 'bar', data: supplyData,
        itemStyle: { color: 'transparent', borderColor: '#F79009', borderWidth: 2, borderRadius: [6, 6, 0, 0] },
        barWidth,
      });
    }

    const xLabelRotate = barCount > 20 ? 90 : barCount > 10 ? 45 : barCount > 5 ? 20 : 0;
    // 窄屏横向空间有限，业务名一律倾斜摆放，避免标签互相压叠
    const rotate = isMobile ? Math.max(xLabelRotate, 60) : xLabelRotate;

    return {
      title: { text: '业务资源满足情况', left: 'center', textStyle: { fontSize: 13 } },
      tooltip: confineTooltip({
        trigger: 'axis' as const,
        axisPointer: { type: 'shadow' as const },
        formatter: (params: any) => {
          const idx = params[0]?.dataIndex ?? 0;
          const biz = bizSatisfaction[idx];
          if (!biz) return '';
          let tip = `<b>${biz.business_name}</b><br/>满足率: ${(biz.satisfaction_rate * 100).toFixed(1)}%<br/>`;
          for (const [sp, qty] of Object.entries(biz.demands)) {
            const a = biz.allocated[sp] || 0;
            const gap = qty - a;
            const gapStr = gap > 0 ? `<span style="color:#F04438;">(缺${gap})</span>` : '';
            tip += `${sp}: 需求${qty}, 已分配${a} ${gapStr}<br/>`;
          }
          return tip;
        },
      }),
      legend: { top: 30 },
      grid: { top: 70, left: isMobile ? 36 : 60, right: isMobile ? 12 : 30, bottom: barCount > 10 ? 60 : 35 },
      xAxis: { type: 'category' as const, data: bizNames, axisLabel: { interval: 0, rotate, fontSize: barCount > 15 ? 9 : 11 } },
      yAxis: { type: 'value' as const, name: '实例数', nameTextStyle: { fontSize: 11, axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: 'rgba(16,24,40,0.05)', type: 'dashed' } } }, axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: 'rgba(16,24,40,0.05)', type: 'dashed' } } },
      series,
    };
  })();

  // === 缺口趋势折线图 ===
  const gapTrendOption = (() => {
    if (gapTrend.length === 0) return null;
    const dates = gapTrend.map((t) => t.date);
    const series: any[] = [
      { name: '总需求', type: 'line', smooth: true, data: gapTrend.map((t) => t.demand), itemStyle: { color: HUAWEI_CHART_COLORS[0] }, symbol: 'circle', symbolSize: 6, lineStyle: { width: 2.5 } },
      { name: '已分配', type: 'line', smooth: true, data: gapTrend.map((t) => t.allocated), itemStyle: { color: HUAWEI_CHART_COLORS[2], opacity: 0.7 }, symbol: 'circle', symbolSize: 6, lineStyle: { width: 2 } },
      { name: '缺口', type: 'line', smooth: true, data: gapTrend.map((t) => t.gap), itemStyle: { color: '#F04438' }, symbol: 'circle', symbolSize: 6, lineStyle: { width: 2 }, areaStyle: { color: 'rgba(240,68,56,0.12)' } },
    ];
    if (includeSupply) {
      series.push({ name: '可供应', type: 'line', smooth: true, data: gapTrend.map((t) => t.supply), itemStyle: { color: '#F79009' }, lineStyle: { type: 'dashed', width: 2 }, symbol: 'circle', symbolSize: 6 });
    }
    return {
      title: { text: '资源缺口趋势', left: 'center', textStyle: { fontSize: 13 } },
      tooltip: confineTooltip({ trigger: 'axis' as const }),
      legend: { top: 30 },
      grid: { top: 60, left: isMobile ? 36 : 50, right: isMobile ? 12 : 20, bottom: 30 },
      xAxis: { type: 'category' as const, data: dates, axisLabel: { fontSize: 11, rotate: isMobile ? 45 : 0 } },
      yAxis: { type: 'value' as const, axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: 'rgba(16,24,40,0.05)', type: 'dashed' } } },
      series,
    };
  })();

  // === 满足率排名横向条形图 ===
  const rankingOption = (() => {
    const data = satisfactionRanking;
    if (data.length === 0) return null;
    const names = data.map((s) => s.business_name);
    const values = data.map((s) => Math.round(s.satisfaction_rate * 100));
    const colors = data.map((s) => getSatisfactionColor(s.satisfaction_rate));

    const series: any[] = [{
      name: '满足率',
      type: 'bar',
      data: data.map((s, i) => ({
        value: values[i],
        itemStyle: { color: colors[i] },
      })),
      barWidth: 12,
      itemStyle: { borderRadius: [0, 6, 6, 0] },
    }];

    if (includeSupply) {
      series.push({
        name: '含供应满足率',
        type: 'bar',
        data: data.map((s) => ({
          value: s.supply_satisfaction_rate != null ? Math.round(s.supply_satisfaction_rate * 100) : 0,
          itemStyle: { color: 'transparent', borderColor: '#12B76A', borderWidth: 1, borderType: 'dashed' },
        })),
        barWidth: 14,
        barGap: '-100%',
      });
    }

    return {
      title: { text: '业务资源满足率排名', left: 'center', textStyle: { fontSize: 13 } },
      tooltip: confineTooltip({
        trigger: 'axis' as const,
        formatter: (params: any) => `${params[0]?.name}: ${params[0]?.value}%`,
      }),
      grid: { top: 40, left: isMobile ? 80 : 120, right: isMobile ? 24 : 40, bottom: 20 },
      xAxis: { type: 'value' as const, max: 100, axisLabel: { formatter: '{value}%', fontSize: isMobile ? 10 : 12, axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: 'rgba(16,24,40,0.05)', type: 'dashed' } } }, axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: 'rgba(16,24,40,0.05)', type: 'dashed' } } },
      yAxis: {
        type: 'category' as const,
        data: names,
        // 窄屏下业务名过长会挤掉绘图区，截断显示，完整名称仍可在 tooltip 看
        axisLabel: isMobile ? { fontSize: 11, width: 68, overflow: 'truncate' as const } : { fontSize: 12 },
      },
      series,
    };
  })();

  // === 缺口明细表格 ===
  const displayDetails = onlyGaps ? gapDetails.filter((r) => r.gap > 0) : gapDetails;
  const detailColumns: ColumnsType<GapDetailRow> = [
    { title: '业务名称', dataIndex: 'business_name', key: 'biz', width: 100 },
    { title: '需求规格', dataIndex: 'spec', key: 'spec', width: 120, render: (s: string) => <Tag color="blue">{s}</Tag> },
    { title: '需求数量', dataIndex: 'demand', key: 'demand', width: 80, sorter: (a: GapDetailRow, b: GapDetailRow) => a.demand - b.demand },
    { title: '已分配', dataIndex: 'allocated', key: 'allocated', width: 80 },
    { title: '缺口', dataIndex: 'gap', key: 'gap', width: 70, sorter: (a: GapDetailRow, b: GapDetailRow) => a.gap - b.gap, defaultSortOrder: 'descend', render: (g: number) => g > 0 ? <Tag color="red">{g}</Tag> : <Tag color="green">0</Tag> },
    { title: '替换方案', dataIndex: 'replacement_summary', key: 'repl', width: 160, ellipsis: true, render: (t: string) => <Tooltip title={t}><span>{t}</span></Tooltip> },
  ];

  const handleExport = () => {
    if (!displayDetails.length) return;
    const headers = ['业务名称', '需求规格', '需求数量', '已分配', '缺口', '替换方案'];
    const csv = [headers.join(','), ...displayDetails.map((r) => [r.business_name, r.spec, r.demand, r.allocated, r.gap, `"${r.replacement_summary}"`].join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'gap_detail.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  // === 可用日期列表 ===
  const availableDates = (() => {
    if (!gapTrend.length) return [];
    return gapTrend.map((t) => t.date);
  })();

  return (
    <RegionGuide selectedRegionId={selectedRegionId}>
      <Spin spinning={loading}>
        <PageHeader
          title="总览仪表盘"
          description="全局资源概览，包含业务满足率、缺口趋势、排名与明细"
        />
        {/* 筛选控制栏 */}
        <div className="huawei-filter-bar huawei-filter-row is-between">
          <Space wrap>
            <Select style={{ width: 180 }} placeholder="按Region过滤" allowClear value={regionId} onChange={setRegionId}
              options={regions.map((r) => ({ label: r.name, value: r.id }))} />
            <Radio.Group value={source} onChange={(e) => setSource(e.target.value)} optionType="button" buttonStyle="solid">
              <Radio.Button value="manual">手动需求</Radio.Button>
              <Radio.Button value="calculated">计算需求</Radio.Button>
            </Radio.Group>
            <Select style={{ width: 160 }} placeholder="数据时间点" allowClear value={targetDate} onChange={setTargetDate}
              options={availableDates.map((d) => ({ label: d, value: d }))} />
            <Checkbox checked={includeSupply} onChange={(e) => setIncludeSupply(e.target.checked)}>包含可供应资源</Checkbox>
          </Space>
        </div>

        {error && <Alert type="error" message={error} showIcon style={{ marginBottom: 12 }} />}

        {/* 指标卡片 */}
        {renderCards()}

        {/* 快捷入口 */}
        <Row gutter={[12, 12]} style={{ marginBottom: 20 }}>
          <Col xs={12} sm={6} md={6} lg={4}>
            <Card size="small" hoverable className="huawei-quick-card" onClick={() => navigate('/resource-trend')} style={{ cursor: 'pointer', height: '100%' }}>
              <Statistic title="资源趋势" value="查看" prefix={<LineChartOutlined />} valueStyle={{ fontSize: 15, color: '#5E7CE0' }} />
            </Card>
          </Col>
          <Col xs={12} sm={6} md={6} lg={4}>
            <Card size="small" hoverable className="huawei-quick-card" onClick={() => navigate('/regions')} style={{ cursor: 'pointer', height: '100%' }}>
              <Statistic title="CCE同步" value={syncReady ? '就绪' : '待配'} prefix={<SyncOutlined />}
                valueStyle={{ fontSize: 15, color: syncReady ? '#12B76A' : '#F79009' }} />
            </Card>
          </Col>
          <Col xs={12} sm={6} md={6} lg={4}>
            <Card size="small" hoverable className="huawei-quick-card" onClick={() => navigate('/gap')} style={{ cursor: 'pointer', height: '100%' }}>
              <Statistic title="缺口分析" value="查看" prefix={<WarningOutlined />} valueStyle={{ fontSize: 15, color: '#F04438' }} />
            </Card>
          </Col>
          <Col xs={12} sm={6} md={6} lg={4}>
            <Card size="small" hoverable className="huawei-quick-card" onClick={() => navigate('/supplies')} style={{ cursor: 'pointer', height: '100%' }}>
              <Statistic title="供应管理" value="进入" prefix={<CloudOutlined />} valueStyle={{ fontSize: 15, color: '#6E51E0' }} />
            </Card>
          </Col>
        </Row>

        {/* 待处理事项 + 快捷操作 */}
        {pendingTasks && pendingTasks.total_warnings > 0 && (
          <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
            <Col xs={24} md={18}>
              <Card
                size="small"
                title={<span><WarningOutlined style={{ color: '#F79009', marginRight: 8 }} />待处理事项</span>}
                style={{ boxShadow: 'inset 3px 0 0 0 #F79009, 0 1px 2px rgba(16,24,40,0.06), 0 4px 12px rgba(16,24,40,0.04)' }}
              >
                <Row gutter={[12, 0]}>
                  {pendingTasks.low_satisfaction_businesses.length > 0 && (
                    <Col xs={24} md={8}>
                      <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4, color: '#F04438' }}>
                        低满足率业务（&lt;60%）
                      </div>
                      <List size="small" dataSource={pendingTasks.low_satisfaction_businesses.slice(0, 5)}
                        renderItem={(item) => (
                          <List.Item style={{ padding: '2px 0', cursor: 'pointer' }}
                            onClick={() => navigate(`/gap?business_id=${item.business_id}`)}>
                            <Badge status="error" />
                            <span style={{ fontSize: 12, marginRight: 8 }}>{item.business_name}</span>
                            <Tag color="red" style={{ fontSize: 11 }}>{(item.satisfaction_rate * 100).toFixed(0)}%</Tag>
                          </List.Item>
                        )} />
                    </Col>
                  )}
                  {pendingTasks.untagged_node_pools_count > 0 && (
                    <Col xs={24} md={8}>
                      <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4, color: '#F79009' }}>
                        未打标签资源
                      </div>
                      <div style={{ fontSize: 13, marginBottom: 8 }}>
                        共 <b style={{ color: '#F79009' }}>{pendingTasks.untagged_node_pools_count}</b> 个节点池未关联业务标签
                      </div>
                      <Button size="small" icon={<TagOutlined />} onClick={() => navigate('/resources')}>
                        去处理
                      </Button>
                    </Col>
                  )}
                  {pendingTasks.subprocesses_without_requirements.length > 0 && (
                    <Col xs={24} md={8}>
                      <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4, color: '#F79009' }}>
                        未填写需求的子流程
                      </div>
                      <List size="small" dataSource={pendingTasks.subprocesses_without_requirements.slice(0, 5)}
                        renderItem={(item) => (
                          <List.Item style={{ padding: '2px 0', cursor: 'pointer' }}
                            onClick={() => navigate(`/businesses`)}>
                            <Badge status="warning" />
                            <span style={{ fontSize: 12 }}>{item.business_name} / {item.sub_process_name}</span>
                          </List.Item>
                        )} />
                    </Col>
                  )}
                </Row>
              </Card>
            </Col>
            <Col xs={24} md={6}>
              <Card size="small" title={<span><ThunderboltOutlined style={{ color: '#5E7CE0', marginRight: 6 }} />快捷操作</span>}>
                <Space direction="vertical" style={{ width: '100%' }}>
                  <Button block icon={<TagOutlined />} onClick={() => navigate('/resources')}>
                    为资源打标签
                  </Button>
                  <Button block icon={<PlusOutlined />} onClick={() => navigate('/businesses')}>
                    填写业务需求
                  </Button>
                  <Button block icon={<ShoppingOutlined />} onClick={() => navigate('/supplies')}>
                    录入供应资源
                  </Button>
                  <Button block icon={<ThunderboltOutlined />} onClick={() => navigate('/gap')}>
                    查看资源缺口
                  </Button>
                </Space>
              </Card>
            </Col>
          </Row>
        )}

        {/* 堆叠柱状图 + 趋势折线图 */}
        <Row gutter={12} style={{ marginBottom: 12 }}>
          <Col xs={24} md={12}>
            <Card size="small" style={{ padding: 4 }}>
              {satisfactionBarOption
                ? <ReactECharts option={satisfactionBarOption} style={{ height: chartHeight }} notMerge={true} lazyUpdate={true} onEvents={{ click: (event: any) => {
                    const idx = bizSatisfaction.findIndex((s) => s.business_name === event?.name);
                    if (idx >= 0) navigate(`/gap?business_id=${bizSatisfaction[idx].business_id}`);
                  }}} />
                : <Empty description="暂无业务数据" image={Empty.PRESENTED_IMAGE_SIMPLE} style={{ paddingTop: 100 }} />}
            </Card>
          </Col>
          <Col xs={24} md={12}>
            <Card size="small" style={{ padding: 4 }}>
              {gapTrendOption
                ? <ReactECharts option={gapTrendOption} style={{ height: chartHeight }} notMerge={true} lazyUpdate={true} />
                : <Empty description="暂无趋势数据" image={Empty.PRESENTED_IMAGE_SIMPLE} style={{ paddingTop: 100 }} />}
            </Card>
          </Col>
        </Row>

        {/* 满足率排名 + 缺口明细 */}
        <Row gutter={12}>
          <Col xs={24} md={12}>
            <Card size="small" style={{ padding: 4 }}>
              {rankingOption
                ? <ReactECharts option={rankingOption} style={{ height: Math.max(chartHeight, satisfactionRanking.length * (isMobile ? 26 : 30) + 80) }} notMerge={true} lazyUpdate={true} onEvents={{ click: (event: any) => {
                    const idx = satisfactionRanking.findIndex((s) => s.business_name === event?.name);
                    if (idx >= 0) navigate(`/gap?business_id=${satisfactionRanking[idx].business_id}`);
                  }}} />
                : <Empty description="暂无满足率数据" image={Empty.PRESENTED_IMAGE_SIMPLE} style={{ paddingTop: 100 }} />}
            </Card>
          </Col>
          <Col xs={24} md={12}>
            <Card title="业务缺口明细" size="small" extra={
              <Space>
                <Checkbox checked={onlyGaps} onChange={(e) => setOnlyGaps(e.target.checked)}>仅缺口</Checkbox>
                <Button size="small" icon={<DownloadOutlined />} onClick={handleExport}>导出</Button>
              </Space>
            }>
              {displayDetails.length > 0
                ? <Table rowKey={(_, i) => `${_.business_id}-${_.spec}-${i}`} columns={detailColumns} dataSource={displayDetails} pagination={{ pageSize: 20, size: 'small' }} size="small" scroll={{ x: 620 }} />
                : <Empty description="暂无缺口数据" image={Empty.PRESENTED_IMAGE_SIMPLE} />}
            </Card>
          </Col>
        </Row>
      </Spin>
    </RegionGuide>
  );
};

export default DashboardPage;

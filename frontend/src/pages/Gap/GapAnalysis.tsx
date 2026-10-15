import React, { useState, useCallback, useEffect } from 'react';
import { Tabs, Card, Select, DatePicker, Radio, Space, Table, Tag, Empty, Spin, Alert } from 'antd';
import { useSearchParams } from 'react-router-dom';
import ReactECharts from 'echarts-for-react';
import CurrentGapTab from './CurrentGapTab';
import SupplyGapTab from './SupplyGapTab';
import ErrorBoundary from '../../components/ErrorBoundary';
import PageHeader from '../../components/PageHeader';
import SatisfactionRate from '../../components/SatisfactionRate';
import { gapApi } from '../../api/gap';
import { dashboardApi } from '../../api/dashboard';
import { BusinessGapResult, GapTrendPoint } from '../../types';
import { useResponsive } from '../../hooks/useResponsive';
import dayjs from 'dayjs';

const SOURCE_OPTIONS = [
  { label: '全部', value: 'all' },
  { label: '手动填写', value: 'manual' },
  { label: '产量计算', value: 'calculated' },
];

const GapAnalysis: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const isMobile = useResponsive().isMobile;
  const [dimension, setDimension] = useState<'business' | 'sub_process'>(() => {
    return searchParams.get('granularity') === 'sub_process' ? 'sub_process' : 'business';
  });
  const [scenario, setScenario] = useState<'current' | 'supply' | 'compare'>(() => {
    return searchParams.get('tab') === 'supply' ? 'supply' : 'current';
  });
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [targetDate, setTargetDate] = useState<string | null>(null);
  const [detailViewTab, setDetailViewTab] = useState<string>('detail');
  const [activeViewTab, setActiveViewTab] = useState<string>('detail');

  // 对比视图数据
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareData, setCompareData] = useState<Array<{
    business_id: number;
    business_name: string;
    current_rate: number;
    supply_rate: number;
    current_gap: number;
    supply_gap: number;
    improvement: number;
  }>>([]);

  // #10: 时间线视图
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [timelineData, setTimelineData] = useState<GapTrendPoint[]>([]);

  const updateUrl = useCallback((dim: string, sc: string) => {
    setSearchParams({ granularity: dim, tab: sc === 'compare' ? 'supply' : sc }, { replace: true });
  }, [setSearchParams]);

  const handleDimensionChange = (val: string) => {
    setDimension(val as 'business' | 'sub_process');
    updateUrl(val, scenario);
  };

  const handleScenarioChange = (val: string) => {
    setScenario(val as 'current' | 'supply' | 'compare');
    if (val === 'compare') {
      setActiveViewTab('compare');
    } else {
      setActiveViewTab('detail');
    }
    updateUrl(dimension, val);
  };

  // 加载对比视图数据
  const fetchCompareData = useCallback(async () => {
    setCompareLoading(true);
    try {
      const [currentData, supplyData] = await Promise.all([
        gapApi.getAll(undefined, 'current', dimension, sourceFilter, targetDate),
        gapApi.getAll(undefined, 'supply', dimension, sourceFilter, targetDate),
      ]);

      const extractList = (raw: unknown): BusinessGapResult[] => {
        const d = raw as Record<string, unknown>;
        if (Array.isArray(d)) return d as BusinessGapResult[];
        if (d?.manual_gaps || d?.calculated_gaps) {
          return [...((d.manual_gaps as BusinessGapResult[]) || []), ...((d.calculated_gaps as BusinessGapResult[]) || [])];
        }
        return [];
      };

      const currentList = extractList(currentData);
      const supplyList = extractList(supplyData);

      // Merge by business_id
      const supplyMap = new Map(supplyList.map((g) => [g.business_id, g]));
      const merged = currentList.map((cg) => {
        const sg = supplyMap.get(cg.business_id);
        const supplyRate = sg?.satisfaction_rate ?? cg.satisfaction_rate;
        const supplyGap = sg ? sg.spec_gaps.reduce((s, g) => s + g.gap, 0) : cg.spec_gaps.reduce((s, g) => s + g.gap, 0);
        const currentGap = cg.spec_gaps.reduce((s, g) => s + g.gap, 0);
        return {
          business_id: cg.business_id,
          business_name: cg.business_name,
          current_rate: cg.satisfaction_rate,
          supply_rate: supplyRate,
          current_gap: currentGap,
          supply_gap: supplyGap,
          improvement: currentGap - supplyGap,
        };
      });

      setCompareData(merged);
    } catch {
      setCompareData([]);
    } finally {
      setCompareLoading(false);
    }
  }, [dimension, sourceFilter, targetDate]);

  useEffect(() => {
    if (scenario === 'compare') {
      fetchCompareData();
    }
  }, [scenario, fetchCompareData]);

  // #10: 加载时间线数据（复用Dashboard的gap_trend计算逻辑保证数据一致性）
  const fetchTimelineData = useCallback(async () => {
    setTimelineLoading(true);
    try {
      // Dashboard API参数映射：scenario映射includeSupply，sourceFilter取具体值
      const includeSupply = scenario === 'supply' || scenario === 'compare';
      const mappedSource = sourceFilter === 'all' ? 'manual' : sourceFilter;
      const data = await dashboardApi.getSummary(undefined, mappedSource, targetDate, includeSupply);
      const summary = data as any;
      setTimelineData((summary?.gap_trend || []) as GapTrendPoint[]);
    } catch {
      setTimelineData([]);
    } finally {
      setTimelineLoading(false);
    }
  }, [scenario, sourceFilter, targetDate]);

  useEffect(() => {
    if (activeViewTab === 'timeline') {
      fetchTimelineData();
    }
  }, [activeViewTab, fetchTimelineData]);

  // #10: 时间线图表配置
  const timelineOption = (() => {
    if (timelineData.length === 0) return null;
    const dates = timelineData.map((t) => t.date);
    return {
      title: { text: '供需趋势时间线', left: 'center', textStyle: { fontSize: 13 } },
      tooltip: { trigger: 'axis' as const },
      legend: { top: 30 },
      grid: { top: 60, left: 60, right: 20, bottom: 30 },
      xAxis: { type: 'category' as const, data: dates, axisLabel: { fontSize: 10 } },
      yAxis: { type: 'value' as const },
      series: [
        { name: '总需求', type: 'line', data: timelineData.map((t) => t.demand), itemStyle: { color: '#5E7CE0' }, symbol: 'circle', symbolSize: 6 },
        { name: '已分配', type: 'line', data: timelineData.map((t) => t.allocated), itemStyle: { color: '#3AC295' }, symbol: 'circle', symbolSize: 6 },
        { name: '可供应', type: 'line', data: timelineData.map((t) => t.supply), itemStyle: { color: '#E37D29' }, lineStyle: { type: 'dashed' }, symbol: 'circle', symbolSize: 6 },
        { name: '缺口', type: 'line', data: timelineData.map((t) => t.gap), itemStyle: { color: '#DE504E' }, symbol: 'circle', symbolSize: 6, areaStyle: { color: 'rgba(222,80,78,0.1)' } },
      ],
    };
  })();

  const compareColumns = [
    { title: '业务名称', dataIndex: 'business_name', key: 'biz', width: 150 },
    { title: '当前满足率', dataIndex: 'current_rate', key: 'cr', width: 120, render: (r: number) => <SatisfactionRate rate={r} /> },
    { title: '供应后满足率', dataIndex: 'supply_rate', key: 'sr', width: 130, render: (r: number) => <SatisfactionRate rate={r} /> },
    {
      title: '改善', key: 'imp', width: 100,
      render: (_: unknown, row: { improvement: number; current_rate: number; supply_rate: number }) => {
        const diff = Math.round((row.supply_rate - row.current_rate) * 10000) / 100;
        return <Tag color={diff > 0 ? 'green' : diff < 0 ? 'red' : 'default'}>{diff > 0 ? `+${diff}%` : `${diff}%`}</Tag>;
      },
    },
    { title: '当前缺口', dataIndex: 'current_gap', key: 'cgap', width: 100, render: (g: number) => <span style={{ color: g > 0 ? '#DE504E' : '#3AC295' }}>{g}</span> },
    { title: '供应后缺口', dataIndex: 'supply_gap', key: 'sgap', width: 110, render: (g: number) => <span style={{ color: g > 0 ? '#DE504E' : '#3AC295' }}>{g}</span> },
  ];

  return (
    <div>
      <PageHeader
        title="资源Gap分析"
        description="分析业务资源缺口，支持当前缺口、供应后缺口及对比视图"
      />
      <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', height: isMobile ? 'auto' : 'calc(100vh - 200px)', gap: 0 }}>
        {/* 左侧筛选区 — 窄屏改为顶部整行 */}
        <div style={{ width: isMobile ? '100%' : 240, flexShrink: 0, borderRight: isMobile ? 'none' : '1px solid #DFE1E6', paddingRight: isMobile ? 0 : 16, overflow: 'auto' }}>
          <Card size="small" title="筛选条件" style={{ marginBottom: 12 }}>
            <Space direction="vertical" style={{ width: '100%' }} size="middle">
              <div>
                <div style={{ fontSize: 12, marginBottom: 4, color: '#575D6C' }}>维度</div>
                <Radio.Group value={dimension} onChange={(e) => handleDimensionChange(e.target.value)} size="small">
                  <Radio.Button value="business">业务级</Radio.Button>
                  <Radio.Button value="sub_process">子流程级</Radio.Button>
                </Radio.Group>
              </div>
              <div>
                <div style={{ fontSize: 12, marginBottom: 4, color: '#575D6C' }}>场景</div>
                <Radio.Group value={scenario} onChange={(e) => handleScenarioChange(e.target.value)} size="small">
                  <Space direction="vertical">
                    <Radio value="current">当前资源</Radio>
                    <Radio value="supply">含供应</Radio>
                    <Radio value="compare">对比</Radio>
                  </Space>
                </Radio.Group>
              </div>
              <div>
                <div style={{ fontSize: 12, marginBottom: 4, color: '#575D6C' }}>来源</div>
                <Select
                  style={{ width: '100%' }}
                  size="small"
                  value={sourceFilter}
                  onChange={setSourceFilter}
                  options={SOURCE_OPTIONS}
                />
              </div>
              <div>
                <div style={{ fontSize: 12, marginBottom: 4, color: '#575D6C' }}>日期</div>
                <DatePicker
                  size="small"
                  style={{ width: '100%' }}
                  placeholder="选择日期"
                  allowClear
                  value={targetDate ? dayjs(targetDate) : null}
                  onChange={(d) => setTargetDate(d ? d.format('YYYY-MM-DD') : null)}
                />
              </div>
            </Space>
          </Card>
          {/* #8: 默认规格精度提示 */}
          <Alert
            message="计算精度说明"
            description="Gap计算基于节点池默认规格。若节点池存在混合规格（实际节点规格与默认规格不一致），计算结果可能与实际存在偏差。"
            type="info"
            showIcon
            style={{ fontSize: 12 }}
          />
        </div>

        {/* 右侧主数据区 */}
        <div style={{ flex: 1, minWidth: 0, overflow: 'auto', paddingLeft: isMobile ? 0 : 16 }}>
          {scenario === 'compare' ? (
            <Card size="small" title="对比视图 — 当前 vs 含供应">
              <Spin spinning={compareLoading}>
                {compareData.length > 0 ? (
                  <Table
                    rowKey="business_id"
                    columns={compareColumns}
                    dataSource={compareData}
                    pagination={{ pageSize: 20, size: 'small' }}
                    size="small"
                  />
                ) : (
                  <Empty description="暂无对比数据" />
                )}
              </Spin>
            </Card>
          ) : (
            <Tabs
              activeKey={activeViewTab}
              onChange={setActiveViewTab}
              items={[
                {
                  key: 'detail',
                  label: '明细视图',
                  children: (
                    <div>
                      {sourceFilter === 'all' ? (
                        <div>
                          <ErrorBoundary>
                            <Card title="手动需求 Gap" type="inner" style={{ marginBottom: 16 }}>
                              {scenario === 'current' ? (
                                <CurrentGapTab granularity={dimension} source="manual" targetDate={targetDate} />
                              ) : (
                                <SupplyGapTab granularity={dimension} source="manual" targetDate={targetDate} />
                              )}
                            </Card>
                          </ErrorBoundary>
                          <ErrorBoundary>
                            <Card title="产量计算需求 Gap" type="inner">
                              {scenario === 'current' ? (
                                <CurrentGapTab granularity={dimension} source="calculated" targetDate={targetDate} />
                              ) : (
                                <SupplyGapTab granularity={dimension} source="calculated" targetDate={targetDate} />
                              )}
                            </Card>
                          </ErrorBoundary>
                        </div>
                      ) : (
                        <ErrorBoundary>
                          <Card type="inner" title={sourceFilter === 'manual' ? '手动需求 Gap' : '产量计算需求 Gap'}>
                            {scenario === 'current' ? (
                              <CurrentGapTab granularity={dimension} source={sourceFilter} targetDate={targetDate} />
                            ) : (
                              <SupplyGapTab granularity={dimension} source={sourceFilter} targetDate={targetDate} />
                            )}
                          </Card>
                        </ErrorBoundary>
                      )}
                    </div>
                  ),
                },
                {
                  key: 'timeline',
                  label: '时间线',
                  children: (
                    <Card size="small">
                      <Spin spinning={timelineLoading}>
                        {timelineOption
                          ? <ReactECharts option={timelineOption} style={{ height: 400 }} notMerge={true} lazyUpdate={true} />
                          : <Empty description="暂无时间线数据" image={Empty.PRESENTED_IMAGE_SIMPLE} />}
                      </Spin>
                    </Card>
                  ),
                },
              ]}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default GapAnalysis;

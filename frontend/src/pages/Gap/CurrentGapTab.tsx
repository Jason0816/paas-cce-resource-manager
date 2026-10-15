import React, { useState, useEffect } from 'react';
import { Table, Tag, Card, Spin, Empty, Alert, Button, Space } from 'antd';
import { PlusOutlined, DownOutlined, RightOutlined } from '@ant-design/icons';
import { gapApi } from '../../api/gap';
import { BusinessGapResult, BusinessSubProcessGapResult, SpecGap, RegionAllocationDetail, SubProcessGapResult } from '../../types';
import { useResizableColumns } from '../../hooks/useResizableColumns';
import { useResponsive } from '../../hooks/useResponsive';
import { MobileCard, MobileCardList } from '../../components/MobileCardList';
import SatisfactionRate from '../../components/SatisfactionRate';
import type { ColumnsType } from 'antd/es/table';

interface CurrentGapTabProps {
  granularity?: 'business' | 'sub_process';
  source?: string | null;
  targetDate?: string | null;
}

const CurrentGapTab: React.FC<CurrentGapTabProps> = ({ granularity = 'business', source = null, targetDate = null }) => {
  const [gaps, setGaps] = useState<BusinessGapResult[]>([]);
  const [subProcessGaps, setSubProcessGaps] = useState<BusinessSubProcessGapResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 窄屏卡片没有表格的展开行，自己维护展开状态
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const isMobile = useResponsive().isMobile;

  const toggleExpanded = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const fetchGaps = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await gapApi.getAll(undefined, 'current', granularity, source, targetDate);
      const raw = data as any;
      const list = Array.isArray(raw) ? raw : (raw?.manual_gaps || raw?.calculated_gaps || []);
      if (granularity === 'sub_process') {
        setSubProcessGaps(list as BusinessSubProcessGapResult[]);
        setGaps([]);
      } else {
        setGaps(list as BusinessGapResult[]);
        setSubProcessGaps([]);
      }
    } catch (e: any) {
      setError(e?.message || '加载Gap数据失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchGaps(); }, [granularity, source, targetDate]);

  const columns: ColumnsType<BusinessGapResult> = [
    { title: '业务名称', dataIndex: 'business_name', key: 'business_name', width: 150 },
    { title: '总需求', dataIndex: 'total_demand', key: 'total_demand', width: 100 },
    { title: '总已分配', dataIndex: 'total_allocated', key: 'total_allocated', width: 100 },
    {
      title: '满足率', dataIndex: 'satisfaction_rate', key: 'satisfaction_rate', width: 150,
      render: (rate: number) => <SatisfactionRate rate={rate} />,
      sorter: (a, b) => a.satisfaction_rate - b.satisfaction_rate,
    },
    {
      title: '总缺口', key: 'total_gap', width: 100,
      render: (_, record) => {
        const totalGap = record.spec_gaps.reduce((sum, g) => sum + g.gap, 0);
        return totalGap > 0 ? <Tag color="red">{totalGap}</Tag> : <Tag color="green">0</Tag>;
      },
    },
  ];

  const specGapColumns: ColumnsType<SpecGap> = [
    { title: '规格', dataIndex: 'spec', key: 'spec', width: 130, render: (s: string) => <Tag color="blue">{s}</Tag> },
    { title: '需求', dataIndex: 'demand', key: 'demand', width: 80 },
    { title: '已分配', dataIndex: 'allocated', key: 'allocated', width: 80 },
    { title: '缺口', dataIndex: 'gap', key: 'gap', width: 80, render: (g: number) => g > 0 ? <Tag color="red">{g}</Tag> : <Tag color="green">0</Tag> },
    {
      title: '替换方案', dataIndex: 'replacement_available', key: 'replacement',
      render: (opts: SpecGap['replacement_available']) => opts.length > 0
        ? opts.map((o, i) => <div key={i} style={{ fontSize: 12 }}>{o.replacement_spec} x{o.available_count} (比例{o.ratio}, 等价{o.equivalent_count})</div>)
        : '-',
    },
  ];

  const { columns: resizableColumns, components } = useResizableColumns<BusinessGapResult>(columns, 'gap-detail-table');

  /** 缺口合计 */
  const sumGap = (specGaps: SpecGap[]) => specGaps.reduce((sum, g) => sum + g.gap, 0);

  /** 缺口标签：有缺口标红，否则标绿 */
  const gapTag = (specGaps: SpecGap[]) => {
    const total = sumGap(specGaps);
    return total > 0 ? <Tag color="red">{total}</Tag> : <Tag color="green">0</Tag>;
  };

  /** 各Region资源分配 — 桌面展开行与窄屏卡片共用 */
  const renderRegionAllocations = (regionDetails: RegionAllocationDetail[]) => (
    regionDetails.length > 0
      ? regionDetails.map((rd) => (
        <div key={rd.region_id} style={{ marginBottom: 8 }}>
          <strong>{rd.region_name}：</strong>
          {Object.entries(rd.allocations).map(([spec, count]) => (
            <Tag key={spec} color="blue" style={{ margin: 2 }}>{spec}: {count}</Tag>
          ))}
        </div>
      ))
      : <Empty description="无已分配资源" image={Empty.PRESENTED_IMAGE_SIMPLE} />
  );

  /** 规格级缺口明细 — 桌面用表格，窄屏用紧凑的键值行 */
  const renderSpecGaps = (specGaps: SpecGap[]) => (
    isMobile ? (
      <div className="mobile-kv-list">
        {specGaps.map((g) => (
          <div key={g.spec} className="mobile-kv-row">
            <Tag color="blue" style={{ marginInlineEnd: 0 }}>{g.spec}</Tag>
            <span>需求 {g.demand}</span>
            <span>已分配 {g.allocated}</span>
            <span className="kv-spacer" />
            {g.gap > 0 ? <Tag color="red">缺 {g.gap}</Tag> : <Tag color="green">0</Tag>}
          </div>
        ))}
      </div>
    ) : (
      <Table rowKey="spec" columns={specGapColumns} dataSource={specGaps} pagination={false} size="small" scroll={{ x: 'max-content' }} />
    )
  );

  /** 展开区：Region 分配 + 规格缺口 */
  const renderExpandedDetail = (specGaps: SpecGap[], regionDetails: RegionAllocationDetail[]) => (
    <div>
      <Card type="inner" title="各Region资源分配" size="small" style={{ marginBottom: 16 }}>
        {renderRegionAllocations(regionDetails)}
      </Card>
      <Card type="inner" title="规格级缺口明细" size="small">
        {renderSpecGaps(specGaps)}
      </Card>
    </div>
  );

  if (error && gaps.length === 0 && subProcessGaps.length === 0) {
    return (
      <Card>
        <Alert type="error" message={error} showIcon />
        <Button type="primary" style={{ marginTop: 16 }} onClick={fetchGaps}>重新加载</Button>
      </Card>
    );
  }

  if (!loading && gaps.length === 0 && subProcessGaps.length === 0) {
    return <Empty description={source === 'calculated' ? '暂无计算型需求' : '暂无数据'} />;
  }

  if (granularity === 'sub_process') {
    const spParentColumns: ColumnsType<BusinessSubProcessGapResult> = [
      { title: '业务名称', dataIndex: 'business_name', key: 'business_name', width: 150 },
    ];

    const spChildColumns: ColumnsType<SubProcessGapResult> = [
      { title: '子流程', dataIndex: 'sub_process_name', key: 'sub_process_name', width: 120 },
      { title: '总需求', dataIndex: 'total_demand', key: 'total_demand', width: 80 },
      { title: '总已分配', dataIndex: 'total_allocated', key: 'total_allocated', width: 80 },
      {
        title: '满足率', dataIndex: 'satisfaction_rate', key: 'satisfaction_rate', width: 130,
        render: (rate: number) => <SatisfactionRate rate={rate} />,
      },
      {
        title: '总缺口', key: 'total_gap', width: 80,
        render: (_, record) => {
          const totalGap = record.spec_gaps.reduce((sum, g) => sum + g.gap, 0);
          return totalGap > 0 ? <Tag color="red">{totalGap}</Tag> : <Tag color="green">0</Tag>;
        },
      },
    ];

    if (isMobile) {
      // 桌面是「业务 → 子流程 → 明细」三层展开表格；窄屏压缩成
      // 「业务卡片 → 子流程区块」，不再多一层点击
      return (
        <Spin spinning={loading}>
          <MobileCardList
            dataSource={subProcessGaps}
            rowKey={(r) => r.business_id}
            pageSize={10}
            emptyText="暂无数据"
            renderCard={(record) => {
              const expanded = expandedIds.has(record.business_id);
              const bizGap = record.sub_process_gaps.reduce((s, sp) => s + sumGap(sp.spec_gaps), 0);
              return (
                <MobileCard
                  title={record.business_name}
                  highlighted={bizGap > 0}
                  tags={bizGap > 0 ? <Tag color="red">缺口 {bizGap}</Tag> : <Tag color="green">无缺口</Tag>}
                  subtitle={`${record.sub_process_gaps.length} 个子流程`}
                  actions={(
                    <Button type="link" size="small" icon={expanded ? <DownOutlined /> : <RightOutlined />} onClick={() => toggleExpanded(record.business_id)}>
                      {expanded ? '收起' : '查看子流程'}
                    </Button>
                  )}
                >
                  {expanded && (
                    <div className="mobile-card-detail">
                      {record.sub_process_gaps.map((sp) => (
                        <div key={sp.sub_process_id} className="mobile-sub-block">
                          <div className="mobile-detail-title">{sp.sub_process_name}</div>
                          <div className="mobile-card-fields">
                            <div className="mobile-card-field">
                              <span className="field-label">总需求</span>
                              <span className="field-value">{sp.total_demand}</span>
                            </div>
                            <div className="mobile-card-field">
                              <span className="field-label">总已分配</span>
                              <span className="field-value">{sp.total_allocated}</span>
                            </div>
                            <div className="mobile-card-field">
                              <span className="field-label">满足率</span>
                              <span className="field-value"><SatisfactionRate rate={sp.satisfaction_rate} /></span>
                            </div>
                            <div className="mobile-card-field">
                              <span className="field-label">总缺口</span>
                              <span className="field-value">{gapTag(sp.spec_gaps)}</span>
                            </div>
                          </div>
                          <div className="mobile-detail-title">各Region资源分配</div>
                          {renderRegionAllocations(sp.region_details)}
                          <div className="mobile-detail-title">规格级缺口明细</div>
                          {renderSpecGaps(sp.spec_gaps)}
                        </div>
                      ))}
                    </div>
                  )}
                </MobileCard>
              );
            }}
          />
        </Spin>
      );
    }

    return (
      <Spin spinning={loading}>
        <Table
          rowKey="business_id"
          columns={spParentColumns}
          dataSource={subProcessGaps}
          scroll={{ x: 'max-content' }}
          expandable={{
            expandedRowRender: (record) => (
              <Table
                rowKey="sub_process_id"
                columns={spChildColumns}
                dataSource={record.sub_process_gaps}
                pagination={false}
                size="small"
                expandable={{
                  expandedRowRender: (sp) => renderExpandedDetail(sp.spec_gaps, sp.region_details),
                }}
              />
            ),
          }}
        />
      </Spin>
    );
  }

  if (isMobile) {
    return (
      <Spin spinning={loading}>
        <MobileCardList
          dataSource={gaps}
          rowKey={(r) => r.business_id}
          pageSize={10}
          emptyText="暂无数据"
          renderCard={(record) => {
            const expanded = expandedIds.has(record.business_id);
            const total = sumGap(record.spec_gaps);
            return (
              <MobileCard
                title={record.business_name}
                highlighted={total > 0}
                tags={total > 0 ? <Tag color="red">缺口 {total}</Tag> : <Tag color="green">无缺口</Tag>}
                fields={[
                  { label: '总需求', value: record.total_demand },
                  { label: '总已分配', value: record.total_allocated },
                  { label: '满足率', value: <SatisfactionRate rate={record.satisfaction_rate} /> },
                  { label: '总缺口', value: gapTag(record.spec_gaps) },
                ]}
                actions={(
                  <Button type="link" size="small" icon={expanded ? <DownOutlined /> : <RightOutlined />} onClick={() => toggleExpanded(record.business_id)}>
                    {expanded ? '收起明细' : '查看规格明细'}
                  </Button>
                )}
              >
                {expanded && <div className="mobile-card-detail">{renderExpandedDetail(record.spec_gaps, record.region_details)}</div>}
              </MobileCard>
            );
          }}
        />
      </Spin>
    );
  }

  return (
    <Spin spinning={loading}>
      <Table
        rowKey="business_id"
        columns={resizableColumns}
        components={components}
        dataSource={gaps}
        scroll={{ x: 'max-content' }}
        expandable={{
          expandedRowRender: (record) => renderExpandedDetail(record.spec_gaps, record.region_details),
        }}
      />
    </Spin>
  );
};

export default CurrentGapTab;

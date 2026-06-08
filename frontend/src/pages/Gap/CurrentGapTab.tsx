import React, { useState, useEffect } from 'react';
import { Table, Tag, Card, Spin, Empty, Alert, Button, Space } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { gapApi } from '../../api/gap';
import { BusinessGapResult, BusinessSubProcessGapResult, SpecGap, RegionAllocationDetail, SubProcessGapResult } from '../../types';
import { useResizableColumns } from '../../hooks/useResizableColumns';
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
                  expandedRowRender: (sp) => (
                    <div>
                      <Card type="inner" title="各Region资源分配" size="small" style={{ marginBottom: 16 }}>
                        {sp.region_details.length > 0 ? sp.region_details.map((rd: RegionAllocationDetail) => (
                          <div key={rd.region_id} style={{ marginBottom: 8 }}>
                            <strong>{rd.region_name}：</strong>
                            {Object.entries(rd.allocations).map(([spec, count]) => (
                              <Tag key={spec} color="blue" style={{ margin: 2 }}>{spec}: {count}</Tag>
                            ))}
                          </div>
                        )) : <Empty description="无已分配资源" image={Empty.PRESENTED_IMAGE_SIMPLE} />}
                      </Card>
                      <Card type="inner" title="规格级缺口明细" size="small">
                        <Table rowKey="spec" columns={specGapColumns} dataSource={sp.spec_gaps} pagination={false} size="small" />
                      </Card>
                    </div>
                  ),
                }}
              />
            ),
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
          expandedRowRender: (record) => (
            <div>
              <Card type="inner" title="各Region资源分配" size="small" style={{ marginBottom: 16 }}>
                {record.region_details.length > 0 ? record.region_details.map((rd: RegionAllocationDetail) => (
                  <div key={rd.region_id} style={{ marginBottom: 8 }}>
                    <strong>{rd.region_name}：</strong>
                    {Object.entries(rd.allocations).map(([spec, count]) => (
                      <Tag key={spec} color="blue" style={{ margin: 2 }}>{spec}: {count}</Tag>
                    ))}
                  </div>
                )) : <Empty description="无已分配资源" image={Empty.PRESENTED_IMAGE_SIMPLE} />}
              </Card>
              <Card type="inner" title="规格级缺口明细" size="small">
                <Table rowKey="spec" columns={specGapColumns} dataSource={record.spec_gaps} pagination={false} size="small" />
              </Card>
            </div>
          ),
        }}
      />
    </Spin>
  );
};

export default CurrentGapTab;

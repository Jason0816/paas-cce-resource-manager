import React, { useState, useEffect } from 'react';
import { Table, Tag, Card, Spin, List, Button, InputNumber, message, Empty, Space, Modal, Form, Select, Popconfirm } from 'antd';
import { ThunderboltOutlined, SaveOutlined, PlusOutlined, EyeOutlined, DeleteOutlined } from '@ant-design/icons';
import { gapApi } from '../../api/gap';
import { businessApi } from '../../api/businesses';
import { supplyApi } from '../../api/supplies';
import { regionApi } from '../../api/regions';
import { Business, BusinessGapResult, BusinessSubProcessGapResult, AllocationResponse, AllocationItem, SubProcessGapResult, SupplyCreate, Region, SpecGap } from '../../types';
import { useRegion } from '../../contexts/RegionContext';
import BusinessSubProcessCascader from '../../components/BusinessSubProcessCascader';
import SatisfactionRate from '../../components/SatisfactionRate';
import SpecSelect from '../../components/SpecSelect';

interface SupplyGapTabProps {
  granularity?: 'business' | 'sub_process';
  source?: string | null;
  targetDate?: string | null;
}

const SupplyGapTab: React.FC<SupplyGapTabProps> = ({ granularity = 'business', source = null, targetDate = null }) => {
  const { selectedRegionId } = useRegion();
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [selectedBizId, setSelectedBizId] = useState<number | null>(null);
  const [gapResult, setGapResult] = useState<BusinessGapResult | null>(null);
  const [subProcessGapResult, setSubProcessGapResult] = useState<BusinessSubProcessGapResult | null>(null);
  const [allocations, setAllocations] = useState<AllocationResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [autoLoading, setAutoLoading] = useState(false);
  const [previewResult, setPreviewResult] = useState<any>(null);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [addSupplyModalOpen, setAddSupplyModalOpen] = useState(false);
  const [addSupplyForm] = Form.useForm();
  const [regions, setRegions] = useState<Region[]>([]);

  useEffect(() => {
    const fetch = async () => {
      try {
        const data = await businessApi.list();
        const list = (Array.isArray(data) ? data : []) as unknown as Business[];
        setBusinesses(list);
        if (list.length > 0 && !selectedBizId) {
          setSelectedBizId(list[0].id);
        }
      } catch { setBusinesses([]); }
    };
    fetch();
  }, []);

  useEffect(() => {
    regionApi.list().then((data: any) => {
      setRegions((Array.isArray(data) ? data : []) as unknown as Region[]);
    }).catch(() => { setRegions([]); });
  }, []);

  useEffect(() => {
    if (selectedBizId) {
      loadBusinessData(selectedBizId);
    }
  }, [selectedBizId, granularity, source, targetDate]);

  const loadBusinessData = async (bizId: number) => {
    setLoading(true);
    try {
      const [gapData, allocData] = await Promise.all([
        gapApi.getBusinessGap(bizId, undefined, 'supply', granularity, source, targetDate),
        gapApi.getAllocations(bizId),
      ]);
      if (granularity === 'sub_process') {
        setSubProcessGapResult(gapData as unknown as BusinessSubProcessGapResult);
        setGapResult(null);
      } else {
        setGapResult(gapData as unknown as BusinessGapResult);
        setSubProcessGapResult(null);
      }
      setAllocations((Array.isArray(allocData) ? allocData : []) as unknown as AllocationResponse[]);
    } catch (e: any) {
      message.error(e?.message || '加载数据失败');
    } finally {
      setLoading(false);
    }
  };

  const handlePreviewAllocate = async () => {
    setAutoLoading(true);
    try {
      const result = await gapApi.autoAllocate(true, targetDate);
      setPreviewResult(result);
      setPreviewModalOpen(true);
    } catch (e: any) {
      message.error(e?.message || '预览分配失败');
    } finally {
      setAutoLoading(false);
    }
  };

  const handleConfirmAllocate = async () => {
    setAutoLoading(true);
    try {
      await gapApi.autoAllocate(false, targetDate);
      message.success('自动分配完成');
      setPreviewModalOpen(false);
      setPreviewResult(null);
      if (selectedBizId) {
        loadBusinessData(selectedBizId);
      }
    } catch (e: any) {
      message.error(e?.message || '自动分配失败');
    } finally {
      setAutoLoading(false);
    }
  };

  const handleSaveAllocations = async () => {
    if (!selectedBizId) return;
    const items: AllocationItem[] = allocations
      .filter((a) => a.allocated_quantity > 0)
      .map((a) => ({ supply_id: a.supply_id, quantity: a.allocated_quantity }));
    try {
      const result = await gapApi.saveAllocations(selectedBizId, { allocations: items });
      message.success('分配方案已保存');
      setAllocations((Array.isArray(result) ? result : []) as unknown as AllocationResponse[]);
      loadBusinessData(selectedBizId);
    } catch (e: any) {
      message.error(e?.message || '保存失败');
    }
  };

  const handleAllocChange = (supplyId: number, value: number | null) => {
    const newAlloc = allocations.map((a) =>
      a.supply_id === supplyId ? { ...a, allocated_quantity: value || 0 } : a
    );
    setAllocations(newAlloc);
  };

  const handleDeleteAllocation = async (allocationId: number) => {
    if (!selectedBizId) return;
    try {
      await gapApi.deleteAllocation(selectedBizId, allocationId);
      message.success('删除成功');
      loadBusinessData(selectedBizId);
    } catch (e: any) {
      message.error(e?.message || '删除失败');
    }
  };

  const handleAddSupply = () => {
    addSupplyForm.resetFields();
    setAddSupplyModalOpen(true);
  };

  const handleAddSupplySubmit = async () => {
    const values = await addSupplyForm.validateFields();
    try {
      await supplyApi.create(values as SupplyCreate);
      message.success('新增供应成功');
      setAddSupplyModalOpen(false);
      if (selectedBizId) loadBusinessData(selectedBizId);
    } catch (e: any) {
      message.error(e?.message || '新增供应失败');
    }
  };

  const allocColumns = [
    { title: '规格', dataIndex: 'spec', key: 'spec', width: 150, render: (s: string) => <Tag color="blue">{s}</Tag> },
    { title: 'Region', dataIndex: 'region_name', key: 'region_name', width: 120 },
    { title: '可用量', dataIndex: 'supply_available_quantity', key: 'avail', width: 80 },
    {
      title: '分配数量', dataIndex: 'allocated_quantity', key: 'alloc', width: 120,
      render: (_: number, record: AllocationResponse) => (
        <InputNumber
          min={0}
          max={record.supply_available_quantity}
          value={record.allocated_quantity}
          onChange={(v) => handleAllocChange(record.supply_id, v)}
          size="small"
          style={{ width: 80 }}
        />
      ),
    },
    ...(granularity === 'sub_process' ? [{
      title: '归属', key: 'attribution', width: 200,
      render: (_: any, record: AllocationResponse) => (
        <BusinessSubProcessCascader
          value={null}
          onChange={() => {}}
          placeholder="选择归属"
          style={{ minWidth: 160 }}
        />
      ),
    }] : []),
    {
      title: '操作', key: 'action', width: 60,
      render: (_: any, record: AllocationResponse) => (
        <Popconfirm title="确认删除该分配？" onConfirm={() => handleDeleteAllocation(record.id)}>
          <Button type="link" danger size="small" icon={<DeleteOutlined />} />
        </Popconfirm>
      ),
    },
  ];

  const specGapColumns = [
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

  const spGapColumns = [
    { title: '子流程', dataIndex: 'sub_process_name', key: 'sub_process_name', width: 120 },
    { title: '总需求', dataIndex: 'total_demand', key: 'total_demand', width: 80 },
    { title: '总已分配', dataIndex: 'total_allocated', key: 'total_allocated', width: 80 },
    {
      title: '满足率', dataIndex: 'satisfaction_rate', key: 'satisfaction_rate', width: 130,
      render: (rate: number) => <SatisfactionRate rate={rate} />,
    },
    {
      title: '总缺口', key: 'total_gap', width: 80,
      render: (_: any, record: SubProcessGapResult) => {
        const totalGap = record.spec_gaps.reduce((sum, g) => sum + g.gap, 0);
        return totalGap > 0 ? <Tag color="red">{totalGap}</Tag> : <Tag color="green">0</Tag>;
      },
    },
  ];

  return (
    <div style={{ display: 'flex', gap: 16 }}>
      <div style={{ width: 200, flexShrink: 0 }}>
        <div style={{ marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong>业务列表</strong>
        </div>
        <List
          size="small"
          bordered
          dataSource={businesses}
          renderItem={(b) => (
            <List.Item
              style={{ cursor: 'pointer', background: b.id === selectedBizId ? '#e6f7ff' : undefined, padding: '4px 8px' }}
              onClick={() => setSelectedBizId(b.id)}
            >
              {b.name}
            </List.Item>
          )}
        />
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ marginBottom: 12, display: 'flex', gap: 8 }}>
          <Button icon={<PlusOutlined />} onClick={handleAddSupply}>新增供应</Button>
          <Button
            type="primary"
            icon={<EyeOutlined />}
            loading={autoLoading}
            onClick={handlePreviewAllocate}
          >
            预览分配
          </Button>
        </div>
        <Spin spinning={loading}>
          {selectedBizId ? (
            <>
              <Card title="供应分配方案" size="small" style={{ marginBottom: 16 }}
                extra={<Button size="small" type="primary" icon={<SaveOutlined />} onClick={handleSaveAllocations}>保存分配</Button>}
              >
                {allocations.length > 0 ? (
                  <Table
                    rowKey="supply_id"
                    columns={allocColumns}
                    dataSource={allocations}
                    pagination={false}
                    size="small"
                  />
                ) : <Empty description="暂无分配方案，请点击预览分配" image={Empty.PRESENTED_IMAGE_SIMPLE} />}
              </Card>
              {granularity === 'sub_process' && subProcessGapResult && (
                <Card title={`Supply Gap - ${subProcessGapResult.business_name} (子流程明细)`} size="small">
                  <Table
                    rowKey="sub_process_id"
                    columns={spGapColumns}
                    dataSource={subProcessGapResult.sub_process_gaps}
                    pagination={false}
                    size="small"
                    expandable={{
                      expandedRowRender: (sp) => (
                        <Table rowKey="spec" columns={specGapColumns} dataSource={sp.spec_gaps} pagination={false} size="small" />
                      ),
                    }}
                  />
                </Card>
              )}
              {granularity === 'business' && gapResult && (
                <Card title={`Supply Gap - ${gapResult.business_name}`} size="small">
                  <div style={{ marginBottom: 12, display: 'flex', gap: 24, alignItems: 'center' }}>
                    <span>总需求：{gapResult.total_demand}</span>
                    <span>总已分配：{gapResult.total_allocated}</span>
                    <span>满足率：<SatisfactionRate rate={gapResult.satisfaction_rate} /></span>
                  </div>
                  <Table
                    rowKey="spec"
                    columns={specGapColumns}
                    dataSource={gapResult.spec_gaps}
                    pagination={false}
                    size="small"
                  />
                </Card>
              )}
            </>
          ) : <Empty description="请选择业务" />}
        </Spin>
      </div>

      <Modal
        title="预览自动分配方案"
        open={previewModalOpen}
        onCancel={() => { setPreviewModalOpen(false); setPreviewResult(null); }}
        footer={
          <Space>
            <Button onClick={() => { setPreviewModalOpen(false); setPreviewResult(null); }}>取消</Button>
            <Button type="primary" loading={autoLoading} onClick={handleConfirmAllocate}>确认生效</Button>
          </Space>
        }
        width={700}
      >
        {previewResult && (
          <div>
            <p style={{ marginBottom: 12 }}>
              分配方案基于<strong>{targetDate ? `截至 ${targetDate} 的` : '全部'}</strong>需求数据，确认后将正式生效：
            </p>
            <Table
              size="small"
              pagination={false}
              dataSource={Array.isArray(previewResult?.allocations) ? previewResult.allocations : []}
              columns={[
                { title: '规格', dataIndex: 'spec', key: 'spec', width: 150 },
                { title: 'Region', dataIndex: 'region_name', key: 'region_name', width: 120 },
                { title: '分配数量', dataIndex: 'allocated_quantity', key: 'allocated_quantity', width: 100 },
              ]}
            />
          </div>
        )}
      </Modal>

      <Modal title="新增供应" open={addSupplyModalOpen} onOk={handleAddSupplySubmit} onCancel={() => setAddSupplyModalOpen(false)} width={480}>
        <Form form={addSupplyForm} layout="vertical">
          <Form.Item name="region_id" label="Region" rules={[{ required: true, message: '请选择Region' }]}>
            <Select placeholder="选择Region" options={regions.map((r) => ({ label: r.name, value: r.id }))} />
          </Form.Item>
          <Form.Item name="spec" label="规格" rules={[{ required: true, message: '请选择规格' }]}>
            <SpecSelect specs={[]} />
          </Form.Item>
          <Form.Item name="available_quantity" label="可供应数量" rules={[{ required: true, message: '请输入数量' }]} initialValue={1}>
            <InputNumber min={1} step={1} style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default SupplyGapTab;

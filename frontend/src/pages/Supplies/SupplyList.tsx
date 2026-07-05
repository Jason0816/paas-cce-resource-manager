import React, { useState, useEffect } from 'react';
import { Table, Button, Modal, Form, InputNumber, Popconfirm, message, Space, Select, AutoComplete, Checkbox, Card, DatePicker, Row, Col, Collapse, Tag, Empty, Spin } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, ThunderboltOutlined, CaretRightOutlined } from '@ant-design/icons';
import { supplyApi } from '../../api/supplies';
import { regionApi } from '../../api/regions';
import { Supply, SupplyCreate, SupplyUpdate, Region, SupplyImpactPreviewItem } from '../../types';
import { useResizableColumns } from '../../hooks/useResizableColumns';
import RegionGuide from '../../components/RegionGuide';
import PageHeader from '../../components/PageHeader';
import { useRegion } from '../../contexts/RegionContext';
import dayjs from 'dayjs';
import type { ColumnsType } from 'antd/es/table';

const SupplyList: React.FC = () => {
  const { selectedRegionId } = useRegion();
  const [supplies, setSupplies] = useState<Supply[]>([]);
  const [regions, setRegions] = useState<Region[]>([]);
  const [specOptions, setSpecOptions] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [regionFilter, setRegionFilter] = useState<number | undefined>(undefined);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSupply, setEditingSupply] = useState<Supply | null>(null);
  const [form] = Form.useForm();
  const [isManualSpec, setIsManualSpec] = useState(false);

  // 供应影响预览
  const [previewForm] = Form.useForm();
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewResult, setPreviewResult] = useState<SupplyImpactPreviewItem[] | null>(null);
  const [previewActive, setPreviewActive] = useState<string[]>([]);

  const fetchSupplies = async () => {
    setLoading(true);
    try {
      const data = await supplyApi.list(regionFilter, page, pageSize);
      const result = data as any;
      setSupplies(result?.items || []);
      setTotal(result?.total || 0);
    } catch {
      setSupplies([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchRegions = async () => {
    try {
      const data = await regionApi.list();
      setRegions((Array.isArray(data) ? data : []) as unknown as Region[]);
    } catch { setRegions([]); }
  };

  const fetchSpecOptions = async () => {
    try {
      const data = await supplyApi.getSpecOptions();
      setSpecOptions(Array.isArray(data) ? data : []);
    } catch { setSpecOptions([]); }
  };

  useEffect(() => { fetchRegions(); fetchSpecOptions(); }, []);
  useEffect(() => { fetchSupplies(); }, [page, pageSize, regionFilter]);

  const handleAdd = () => {
    setEditingSupply(null);
    form.resetFields();
    form.setFieldsValue({ supply_date: dayjs() });
    setIsManualSpec(false);
    setModalOpen(true);
  };

  const handleEdit = (record: Supply) => {
    setEditingSupply(record);
    form.setFieldsValue({
      region_id: record.region_id,
      spec: record.spec,
      available_quantity: record.available_quantity,
      supply_date: record.supply_date ? dayjs(record.supply_date) : null,
    });
    setIsManualSpec(false);
    setModalOpen(true);
  };

  const handleDelete = async (id: number) => {
    await supplyApi.delete(id);
    message.success('删除成功');
    fetchSupplies();
  };

  const handleSubmit = async () => {
    const values = await form.validateFields();
    const supplyDate = values.supply_date ? dayjs(values.supply_date).format('YYYY-MM-DD') : null;
    if (editingSupply) {
      const updateData: SupplyUpdate = {
        region_id: values.region_id,
        spec: values.spec,
        available_quantity: values.available_quantity,
        supply_date: supplyDate,
      };
      await supplyApi.update(editingSupply.id, updateData);
      message.success('更新成功');
    } else {
      const createData: SupplyCreate = {
        region_id: values.region_id,
        spec: values.spec,
        available_quantity: values.available_quantity,
        supply_date: supplyDate,
        sync_to_spec_library: values.sync_to_spec_library || false,
      };
      await supplyApi.create(createData);
      message.success('创建成功');
    }
    setModalOpen(false);
    fetchSupplies();
    fetchSpecOptions();
  };

  const columns: ColumnsType<Supply> = [
    { title: 'Region', dataIndex: 'region_name', key: 'region_name', width: 150 },
    { title: '规格', dataIndex: 'spec', key: 'spec', width: 180, render: (s: string) => <span style={{ color: '#1890ff' }}>{s}</span> },
    { title: '可供应数量', dataIndex: 'available_quantity', key: 'available_quantity', width: 120 },
    { title: '供应日期', dataIndex: 'supply_date', key: 'supply_date', width: 120, sorter: (a, b) => (a.supply_date || '').localeCompare(b.supply_date || ''), render: (d: string) => d || '-' },
    { title: '创建时间', dataIndex: 'created_at', key: 'created_at', width: 180, render: (v: string) => v ? new Date(v).toLocaleString() : '-' },
    {
      title: '操作', key: 'action', width: 150, fixed: 'right' as const,
      render: (_, record) => (
        <Space>
          <Button type="link" icon={<EditOutlined />} onClick={() => handleEdit(record)}>编辑</Button>
          <Popconfirm title="确认删除？" onConfirm={() => handleDelete(record.id)}>
            <Button type="link" danger icon={<DeleteOutlined />}>删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const { columns: resizableColumns, components } = useResizableColumns<Supply>(columns);

  const handlePreviewImpact = async () => {
    const values = await previewForm.validateFields();
    setPreviewLoading(true);
    try {
      const data = await supplyApi.previewImpact({
        region_id: values.region_id,
        spec: values.spec,
        available_quantity: values.available_quantity,
      });
      setPreviewResult((data || []) as unknown as SupplyImpactPreviewItem[]);
      setPreviewActive(['impact']);
    } catch (e: any) {
      message.error(e?.message || '预览失败');
    } finally {
      setPreviewLoading(false);
    }
  };

  const previewColumns: ColumnsType<SupplyImpactPreviewItem> = [
    { title: '业务名称', dataIndex: 'business_name', key: 'biz', width: 120 },
    {
      title: '手动缺口', key: 'manual_gap', width: 90,
      render: (_: any, r: SupplyImpactPreviewItem) => (
        <span style={{ color: r.manual.current_gap > 0 ? '#ff4d4f' : '#52c41a' }}>{r.manual.current_gap}</span>
      ),
    },
    {
      title: '手动改善', key: 'manual_imp', width: 90,
      render: (_: any, r: SupplyImpactPreviewItem) => (
        <Tag color={r.manual.improvement > 0 ? 'green' : 'default'}>{r.manual.improvement > 0 ? `-${r.manual.improvement}` : '0'}</Tag>
      ),
    },
    {
      title: '计算缺口', key: 'calc_gap', width: 90,
      render: (_: any, r: SupplyImpactPreviewItem) => (
        <span style={{ color: r.calculated.current_gap > 0 ? '#ff4d4f' : '#52c41a' }}>{r.calculated.current_gap}</span>
      ),
    },
    {
      title: '计算改善', key: 'calc_imp', width: 90,
      render: (_: any, r: SupplyImpactPreviewItem) => (
        <Tag color={r.calculated.improvement > 0 ? 'green' : 'default'}>{r.calculated.improvement > 0 ? `-${r.calculated.improvement}` : '0'}</Tag>
      ),
    },
    {
      title: '总改善', key: 'total_imp', width: 80,
      render: (_: any, r: SupplyImpactPreviewItem) => (
        <Tag color={r.improvement > 0 ? 'green' : 'default'}>{r.improvement > 0 ? `-${r.improvement}` : '0'}</Tag>
      ),
    },
  ];

  return (
    <RegionGuide selectedRegionId={selectedRegionId}>
    <div>
      <PageHeader
        title="供应管理"
        description="管理可供应资源，预览新增供应对业务缺口的影响"
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>新增供应</Button>
        }
      />
      <div className="huawei-filter-bar" style={{ display: 'flex', alignItems: 'center' }}>
        <Select
          style={{ width: 200 }}
          placeholder="按Region过滤"
          allowClear
          value={regionFilter}
          onChange={(v) => { setRegionFilter(v); setPage(1); }}
          options={regions.map((r) => ({ label: r.name, value: r.id }))}
        />
      </div>

      <Table
        rowKey="id"
        columns={resizableColumns}
        components={components}
        dataSource={supplies}
        loading={loading}
        scroll={{ x: 'max-content' }}
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          onChange: (p, ps) => { setPage(p); setPageSize(ps); },
        }}
      />

      {/* E: 供应影响预览 */}
      <Collapse
        activeKey={previewActive}
        onChange={(keys) => setPreviewActive(keys as string[])}
        style={{ marginTop: 16 }}
        items={[{
          key: 'impact',
          label: <span><ThunderboltOutlined style={{ marginRight: 8, color: '#1890ff' }} />供应影响预览</span>,
          children: (
            <div>
              <Card size="small" style={{ marginBottom: 12 }}>
                <Form form={previewForm} layout="inline">
                  <Form.Item name="region_id" label="Region" rules={[{ required: true }]}>
                    <Select style={{ width: 150 }} placeholder="选择Region" options={regions.map((r) => ({ label: r.name, value: r.id }))} />
                  </Form.Item>
                  <Form.Item name="spec" label="规格" rules={[{ required: true }]}>
                    <AutoComplete style={{ width: 180 }} options={specOptions.map((s) => ({ value: s, label: s }))} placeholder="选择或输入规格" />
                  </Form.Item>
                  <Form.Item name="available_quantity" label="数量" rules={[{ required: true }]} initialValue={100}>
                    <InputNumber min={1} style={{ width: 100 }} />
                  </Form.Item>
                  <Form.Item>
                    <Button type="primary" icon={<CaretRightOutlined />} loading={previewLoading} onClick={handlePreviewImpact}>计算影响</Button>
                  </Form.Item>
                </Form>
              </Card>
              {previewResult && (
                previewResult.length > 0 ? (
                  <Table
                    rowKey="business_id"
                    columns={previewColumns}
                    dataSource={previewResult}
                    pagination={false}
                    size="small"
                  />
                ) : (
                  <Empty description="该供应暂不影响任何业务缺口" />
                )
              )}
            </div>
          ),
        }]}
      />

      <Modal
        title={editingSupply ? '编辑供应' : '新增供应'}
        open={modalOpen}
        onOk={handleSubmit}
        onCancel={() => setModalOpen(false)}
        width={520}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="region_id" label="所属Region" rules={[{ required: true, message: '请选择Region' }]}>
            <Select placeholder="选择Region" options={regions.map((r) => ({ label: r.name, value: r.id }))} />
          </Form.Item>
          <Form.Item name="spec" label="规格" rules={[{ required: true, message: '请选择或输入规格' }]}>
            <AutoComplete
              options={specOptions.map((s) => ({ value: s, label: s }))}
              placeholder="搜索选择或手动输入规格"
              filterOption={(input, option) => (option?.label as string)?.toLowerCase().includes(input.toLowerCase())}
              onSearch={(v) => setIsManualSpec(!specOptions.includes(v))}
              onSelect={() => setIsManualSpec(false)}
            />
          </Form.Item>
          {!editingSupply && isManualSpec && (
            <Form.Item name="sync_to_spec_library" label="同步到规格库" valuePropName="checked">
              <Checkbox>添加到规格库</Checkbox>
            </Form.Item>
          )}
          <Form.Item name="available_quantity" label="可供应数量" rules={[{ required: true, message: '请输入数量' }]} initialValue={1}>
            <InputNumber min={0} step={1} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="supply_date" label="供应日期">
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
    </RegionGuide>
  );
};

export default SupplyList;

import React, { useState, useEffect, useMemo } from 'react';
import { Table, Button, Modal, Form, Input, InputNumber, Popconfirm, message, Space, Select, Tag, Tooltip, Tabs, Collapse, Card, Empty, Row, Col } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, SyncOutlined, ApartmentOutlined } from '@ant-design/icons';
import ReactECharts from 'echarts-for-react';
import { specApi } from '../../api/specs';
import { replaceRuleApi } from '../../api/replaceRules';
import { Spec, SpecCreate, SpecReplaceRule, SpecReplaceRuleCreate, SpecUsageResponse } from '../../types';
import SpecSelect from '../../components/SpecSelect';
import { useResizableColumns } from '../../hooks/useResizableColumns';
import { useSearchParams } from 'react-router-dom';
import type { ColumnsType } from 'antd/es/table';

const TYPE_OPTIONS = [
  { label: 'CPU', value: 'CPU', color: 'blue' },
  { label: 'GPU', value: 'GPU', color: 'green' },
  { label: 'NPU', value: 'NPU', color: 'orange' },
];

const TYPE_COLOR_MAP: Record<string, string> = { CPU: 'blue', GPU: 'green', NPU: 'orange' };

const TYPE_SORT_WEIGHT: Record<string, number> = { CPU: 1, GPU: 2, NPU: 3 };
const DEFAULT_TYPE_WEIGHT = 99;

const typeSorter = (a: Spec, b: Spec): number => {
  const weightA = TYPE_SORT_WEIGHT[a.type] ?? DEFAULT_TYPE_WEIGHT;
  const weightB = TYPE_SORT_WEIGHT[b.type] ?? DEFAULT_TYPE_WEIGHT;
  if (weightA !== weightB) return weightA - weightB;
  if (TYPE_SORT_WEIGHT[a.type] === undefined && TYPE_SORT_WEIGHT[b.type] === undefined) {
    return a.type < b.type ? -1 : a.type > b.type ? 1 : 0;
  }
  return 0;
};

interface SpecRefCheck {
  can_delete: boolean;
  references: Record<string, number>;
  node_pool_default_specs?: number;
}

const SpecList: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<string>(() => searchParams.get('tab') === 'rules' ? 'rules' : 'basic');

  const [specs, setSpecs] = useState<Spec[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [typeFilter, setTypeFilter] = useState<string | undefined>(undefined);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSpec, setEditingSpec] = useState<Spec | null>(null);
  const [refCheckMap, setRefCheckMap] = useState<Record<number, SpecRefCheck>>({});
  const [usageMap, setUsageMap] = useState<Record<number, SpecUsageResponse>>({});
  const [parsing, setParsing] = useState(false);
  const [form] = Form.useForm();
  const specType = Form.useWatch('type', form);
  const [tableKey, setTableKey] = useState(0);

  const [rules, setRules] = useState<SpecReplaceRule[]>([]);
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<SpecReplaceRule | null>(null);
  const [ruleForm] = Form.useForm();

  const fetchSpecs = async () => {
    setLoading(true);
    try {
      const data = await specApi.list(searchText || undefined, typeFilter);
      setSpecs((Array.isArray(data) ? data : []) as unknown as Spec[]);
    } catch {
      setSpecs([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchRules = async () => {
    try {
      const data = await replaceRuleApi.list();
      setRules((Array.isArray(data) ? data : []) as unknown as SpecReplaceRule[]);
    } catch {
      setRules([]);
    }
  };

  useEffect(() => { fetchSpecs(); }, [searchText, typeFilter]);
  useEffect(() => { fetchRules(); }, []);
  useEffect(() => {
    if (specType === 'CPU') {
      form.setFieldsValue({ card_model: undefined, card_count: undefined });
    }
  }, [specType, form]);

  const fetchSpecsAndResetSort = async () => {
    await fetchSpecs();
    setTableKey((prev) => prev + 1);
  };

  const checkRefs = async (id: number) => {
    try {
      const data = await specApi.refCheck(id);
      setRefCheckMap((prev) => ({ ...prev, [id]: data as unknown as SpecRefCheck }));
    } catch {}
  };

  const checkUsage = async (id: number) => {
    try {
      const data = await specApi.getUsage(id);
      setUsageMap((prev) => ({ ...prev, [id]: data as unknown as SpecUsageResponse }));
    } catch {}
  };

  const handleAutoParse = async () => {
    setParsing(true);
    try {
      const data = await specApi.autoParseAll();
      const result = data as any;
      message.success(`自动解析完成，更新 ${result?.updated_count || 0} 条规格`);
      fetchSpecsAndResetSort();
    } catch {
      message.error('自动解析失败');
    } finally {
      setParsing(false);
    }
  };

  const handleAdd = () => {
    setEditingSpec(null);
    form.resetFields();
    form.setFieldsValue({ type: 'CPU' });
    setModalOpen(true);
  };

  const handleEdit = (record: Spec) => {
    setEditingSpec(record);
    form.setFieldsValue({
      name: record.name,
      cpu_cores: record.cpu_cores,
      memory_gb: record.memory_gb,
      type: record.type,
      card_model: record.card_model || undefined,
      card_count: record.card_count ?? undefined,
      remark: record.remark || '',
    });
    setModalOpen(true);
  };

  const handleDelete = async (id: number) => {
    try {
      await specApi.delete(id);
      message.success('删除成功');
      fetchSpecsAndResetSort();
    } catch (e: any) {
      message.error(e?.response?.data?.message || '删除失败');
    }
  };

  const handleSubmit = async () => {
    const values = await form.validateFields();
    if (editingSpec) {
      await specApi.update(editingSpec.id, values);
      message.success('更新成功');
    } else {
      await specApi.create(values as SpecCreate);
      message.success('创建成功');
    }
    setModalOpen(false);
    fetchSpecsAndResetSort();
  };

  const handleAddRule = () => {
    setEditingRule(null);
    ruleForm.resetFields();
    ruleForm.setFieldsValue({ ratio: 1.0 });
    setRuleModalOpen(true);
  };

  const handleEditRule = (record: SpecReplaceRule) => {
    setEditingRule(record);
    ruleForm.setFieldsValue({
      original_spec: record.original_spec,
      replacement_spec: record.replacement_spec,
      ratio: record.ratio,
      business_id: record.business_id,
    });
    setRuleModalOpen(true);
  };

  const handleSaveRule = async () => {
    const values = await ruleForm.validateFields();
    if (editingRule) {
      await replaceRuleApi.update(editingRule.id, values);
      message.success('更新成功');
    } else {
      await replaceRuleApi.create(values as SpecReplaceRuleCreate);
      message.success('创建替换规则成功');
    }
    setRuleModalOpen(false);
    fetchRules();
  };

  const handleDeleteRule = async (id: number) => {
    await replaceRuleApi.delete(id);
    message.success('删除成功');
    fetchRules();
  };

  const handleTabChange = (key: string) => {
    setActiveTab(key);
    if (key === 'rules') {
      setSearchParams({ tab: 'rules' }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  const columns: ColumnsType<Spec> = [
    { title: '规格名称', dataIndex: 'name', key: 'name', width: 180, render: (s: string) => <span style={{ color: '#1890ff' }}>{s}</span> },
    { title: 'CPU核数', dataIndex: 'cpu_cores', key: 'cpu_cores', width: 100 },
    { title: '内存(GB)', dataIndex: 'memory_gb', key: 'memory_gb', width: 100 },
    {
      title: '类型', dataIndex: 'type', key: 'type', width: 80,
      sorter: typeSorter,
      sortDirections: ['ascend', 'descend'] as const,
      render: (t: string) => <Tag color={TYPE_COLOR_MAP[t] || 'default'}>{t}</Tag>,
    },
    {
      title: '卡型号', dataIndex: 'card_model', key: 'card_model', width: 140,
      render: (v: string | null) => v || <span style={{ color: '#ccc' }}>-</span>,
    },
    {
      title: '卡数量', dataIndex: 'card_count', key: 'card_count', width: 90,
      render: (v: number | null) => v != null ? v : <span style={{ color: '#ccc' }}>-</span>,
    },
    {
      title: '备注', dataIndex: 'remark', key: 'remark', ellipsis: true,
      render: (r: string | null) => r
        ? <Tooltip title={r}><span>{r}</span></Tooltip>
        : <span style={{ color: '#ccc' }}>-</span>,
    },
    {
      title: '操作', key: 'action', width: 150, fixed: 'right' as const,
      render: (_, record) => {
        const ref = refCheckMap[record.id];
        const usage = usageMap[record.id];
        const canDelete = ref?.can_delete !== false && (usage ? usage.node_pool_default_specs === 0 && usage.can_delete : true);
        const refTip = usage && usage.node_pool_default_specs > 0
          ? `该规格被 ${usage.node_pool_default_specs} 个节点池设为默认规格，无法删除`
          : ref && !ref.can_delete
            ? `被引用：${Object.entries(ref.references).filter(([, v]) => v > 0).map(([k, v]) => `${k}:${v}`).join(', ')}`
            : '';
        const handleDeleteClick = async () => {
          const [refData, usageData] = await Promise.all([specApi.refCheck(record.id), specApi.getUsage(record.id)]);
          const r = refData as unknown as SpecRefCheck;
          const u = usageData as unknown as SpecUsageResponse;
          setRefCheckMap((prev) => ({ ...prev, [record.id]: r }));
          setUsageMap((prev) => ({ ...prev, [record.id]: u }));
          const canDel = r.can_delete && u.node_pool_default_specs === 0 && u.can_delete;
          if (!canDel) {
            const tip = u.node_pool_default_specs > 0
              ? `该规格被 ${u.node_pool_default_specs} 个节点池设为默认规格，无法删除`
              : !r.can_delete
                ? `被引用：${Object.entries(r.references).filter(([, v]) => v > 0).map(([k, v]) => `${k}:${v}`).join(', ')}`
                : '';
            message.warning(tip || '该规格被引用，无法删除');
            return;
          }
          handleDelete(record.id);
        };
        return (
          <Space>
            <Button type="link" icon={<EditOutlined />} onClick={() => handleEdit(record)}>编辑</Button>
            <Button type="link" danger icon={<DeleteOutlined />} onClick={handleDeleteClick}>删除</Button>
          </Space>
        );
      },
    },
  ];

  const ruleColumns: ColumnsType<SpecReplaceRule> = [
    { title: '原规格', dataIndex: 'original_spec', key: 'original_spec', width: 150 },
    { title: '替换规格', dataIndex: 'replacement_spec', key: 'replacement_spec', width: 150 },
    { title: '替换比例', dataIndex: 'ratio', key: 'ratio', width: 100 },
    {
      title: '操作', key: 'action', width: 120, fixed: 'right' as const,
      render: (_, record) => (
        <Space>
          <Button type="link" icon={<EditOutlined />} onClick={() => handleEditRule(record)}>编辑</Button>
          <Popconfirm title="确认删除？" onConfirm={() => handleDeleteRule(record.id)}>
            <Button type="link" danger icon={<DeleteOutlined />}>删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const { columns: resizableColumns, components } = useResizableColumns<Spec>(columns);
  const { columns: resizableRuleColumns, components: ruleComponents } = useResizableColumns<SpecReplaceRule>(ruleColumns, 'spec-replace-rule-table');

  // #13: 计算传递链（传递闭包）
  const transitiveChains = useMemo(() => {
    // Build adjacency map
    const adj: Record<string, Array<{ to: string; ratio: number; direct: boolean; ruleId: number }>> = {};
    for (const r of rules) {
      if (!adj[r.original_spec]) adj[r.original_spec] = [];
      adj[r.original_spec].push({ to: r.replacement_spec, ratio: r.ratio, direct: true, ruleId: r.id });
    }

    // BFS to find all transitive paths (up to depth 3)
    const chains: Array<{ path: string[]; combinedRatio: number; steps: Array<{ from: string; to: string; ratio: number }> }> = [];
    const visited = new Set<string>();

    const bfs = (start: string, currentPath: string[], currentRatio: number, steps: Array<{ from: string; to: string; ratio: number }>) => {
      if (currentPath.length > 4) return; // max depth
      const edges = adj[currentPath[currentPath.length - 1]] || [];
      for (const edge of edges) {
        const key = `${start}->${edge.to}`;
        if (visited.has(key)) continue;
        visited.add(key);
        const newSteps = [...steps, { from: currentPath[currentPath.length - 1], to: edge.to, ratio: edge.ratio }];
        const newRatio = currentRatio * edge.ratio;
        if (currentPath.length >= 2) {
          chains.push({ path: [...currentPath, edge.to], combinedRatio: Math.round(newRatio * 100) / 100, steps: newSteps });
        }
        bfs(start, [...currentPath, edge.to], newRatio, newSteps);
      }
    };

    for (const spec of Object.keys(adj)) {
      bfs(spec, [spec], 1, []);
    }

    return chains;
  }, [rules]);

  // #13: 规则图谱ECharts配置
  const graphOption = useMemo(() => {
    if (rules.length === 0) return null;
    const nodeSet = new Set<string>();
    const links: Array<{ source: string; target: string; label: string }> = [];
    for (const r of rules) {
      nodeSet.add(r.original_spec);
      nodeSet.add(r.replacement_spec);
      links.push({ source: r.original_spec, target: r.replacement_spec, label: `${r.ratio}` });
    }
    const nodes = [...nodeSet].map((name) => ({ name, symbolSize: 28 }));

    return {
      title: { text: '规格替换规则图谱', left: 'center', textStyle: { fontSize: 13 } },
      tooltip: { formatter: (params: any) => params.dataType === 'node' ? params.name : `${params.data.source} → ${params.data.target} (${params.data.label})` },
      series: [{
        type: 'graph',
        layout: 'force',
        roam: true,
        draggable: true,
        force: { repulsion: 200, gravity: 0.1, edgeLength: [120, 200] },
        data: nodes,
        links: links.map((l) => ({ ...l, label: { show: true, fontSize: 10 } })),
        lineStyle: { color: '#1890ff', curveness: 0.2, width: 2 },
        label: { show: true, fontSize: 10 },
        edgeSymbol: ['none', 'arrow'],
        edgeSymbolSize: 8,
      }],
    };
  }, [rules]);

  const showCardFields = specType && specType !== 'CPU';

  return (
    <div>
      <Tabs
        activeKey={activeTab}
        onChange={handleTabChange}
        items={[
          {
            key: 'basic',
            label: '基础信息',
            children: (
              <div>
                <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Space>
                    <Input.Search
                      placeholder="搜索规格名称"
                      allowClear
                      style={{ width: 200 }}
                      onSearch={(v) => setSearchText(v)}
                    />
                    <Select
                      style={{ width: 120 }}
                      placeholder="类型过滤"
                      allowClear
                      value={typeFilter}
                      onChange={setTypeFilter}
                      options={TYPE_OPTIONS}
                    />
                  </Space>
                  <Space>
                    <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>新增规格</Button>
                    <Button icon={<SyncOutlined />} loading={parsing} onClick={handleAutoParse}>自动解析</Button>
                  </Space>
                </div>
                <Table
                  key={tableKey}
                  rowKey="id"
                  columns={resizableColumns}
                  components={components}
                  dataSource={specs}
                  loading={loading}
                  scroll={{ x: 'max-content' }}
                />
              </div>
            ),
          },
          {
            key: 'rules',
            label: '替换规则',
            children: (
              <div>
                <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'flex-end' }}>
                  <Button type="primary" icon={<PlusOutlined />} onClick={handleAddRule}>添加规则</Button>
                </div>
                <Table
                  rowKey="id"
                  columns={resizableRuleColumns}
                  components={ruleComponents}
                  dataSource={rules}
                  scroll={{ x: 'max-content' }}
                />

                {/* #13: 规则图谱 + 传递链分析 */}
                {rules.length > 0 && (
                  <Collapse
                    style={{ marginTop: 16 }}
                    items={[
                      {
                        key: 'graph',
                        label: <span><ApartmentOutlined style={{ marginRight: 6 }} />规则图谱与传递链分析</span>,
                        children: (
                          <div>
                            <Row gutter={16}>
                              <Col xs={24} md={12}>
                                <Card size="small" title="规则图谱" style={{ marginBottom: 12 }}>
                                  {graphOption
                                    ? <ReactECharts option={graphOption} style={{ height: 350 }} notMerge={true} lazyUpdate={true} />
                                    : <Empty description="暂无规则" />}
                                </Card>
                              </Col>
                              <Col xs={24} md={12}>
                                <Card size="small" title="传递链（间接替换路径）" style={{ marginBottom: 12 }}>
                                  {transitiveChains.length > 0 ? (
                                    <Table
                                      size="small"
                                      rowKey={(_, i) => `chain-${i}`}
                                      dataSource={transitiveChains}
                                      pagination={{ pageSize: 5, size: 'small' }}
                                      columns={[
                                        {
                                          title: '路径', key: 'path', width: 200, ellipsis: true,
                                          render: (_: any, r: typeof transitiveChains[0]) => (
                                            <Space size={[2, 2]}>
                                              {r.path.map((spec, i) => (
                                                <span key={i}>
                                                  {i > 0 && <span style={{ color: '#999', margin: '0 2px' }}>→</span>}
                                                  <Tag color={i === 0 ? 'blue' : i === r.path.length - 1 ? 'green' : 'default'}>{spec}</Tag>
                                                </span>
                                              ))}
                                            </Space>
                                          ),
                                        },
                                        {
                                          title: '综合比例', dataIndex: 'combinedRatio', key: 'ratio', width: 100,
                                          render: (v: number) => <span style={{ fontWeight: 600 }}>{v}</span>,
                                        },
                                        {
                                          title: '步骤', key: 'steps', width: 150, ellipsis: true,
                                          render: (_: any, r: typeof transitiveChains[0]) =>
                                            r.steps.map((s, i) => <span key={i} style={{ fontSize: 11 }}>{s.from}→{s.to}(x{s.ratio}){i < r.steps.length - 1 ? ', ' : ''}</span>),
                                        },
                                      ]}
                                    />
                                  ) : <Empty description="暂无传递链（需要至少两条规则形成链）" image={Empty.PRESENTED_IMAGE_SIMPLE} />}
                                </Card>
                              </Col>
                            </Row>
                          </div>
                        ),
                      },
                    ]}
                  />
                )}
              </div>
            ),
          },
        ]}
      />

      <Modal
        title={editingSpec ? '编辑规格' : '新增规格'}
        open={modalOpen}
        onOk={handleSubmit}
        onCancel={() => setModalOpen(false)}
        width={520}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="规格名称" rules={[{ required: true, message: '请输入规格名称' }]}>
            <Input placeholder="如 c7.4xlarge.4" onBlur={async () => {
              const name = form.getFieldValue('name');
              if (name && !editingSpec) {
                try {
                  const data = await specApi.parseSpecName(name);
                  const result = data as any;
                  if (result?.parsed) {
                    form.setFieldsValue({ cpu_cores: result.vcpu, memory_gb: result.memory_gib });
                  }
                } catch {}
              }
            }} />
          </Form.Item>
          <Space style={{ width: '100%' }} size={16}>
            <Form.Item name="cpu_cores" label="CPU核数" rules={[{ required: true }]} style={{ width: '48%' }} initialValue={0}>
              <InputNumber min={0} step={0.5} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="memory_gb" label="内存(GB)" rules={[{ required: true }]} style={{ width: '48%' }} initialValue={0}>
              <InputNumber min={0} step={0.5} style={{ width: '100%' }} />
            </Form.Item>
          </Space>
          <Form.Item name="type" label="类型" rules={[{ required: true, message: '请选择类型' }]} initialValue="CPU">
            <Select options={TYPE_OPTIONS} />
          </Form.Item>
          {showCardFields && (
            <>
              <Form.Item name="card_model" label="卡型号" rules={[{ required: true, message: '请输入卡型号' }]}>
                <Input placeholder="如 NVIDIA H100" maxLength={100} />
              </Form.Item>
              <Form.Item name="card_count" label="卡数量" rules={[{ required: true, message: '请输入卡数量' }]}>
                <InputNumber min={1} max={9999} step={1} style={{ width: '100%' }} />
              </Form.Item>
            </>
          )}
          <Form.Item name="remark" label="备注">
            <Input.TextArea rows={3} placeholder="可选备注信息" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal title={editingRule ? '编辑替换规则' : '添加替换规则'} open={ruleModalOpen} onOk={handleSaveRule} onCancel={() => setRuleModalOpen(false)} width={500}>
        <Form form={ruleForm} layout="vertical">
          <Form.Item name="original_spec" label="原规格" rules={[{ required: true }]}>
            <SpecSelect specs={specs} />
          </Form.Item>
          <Form.Item name="replacement_spec" label="替换规格" rules={[{ required: true }]}>
            <SpecSelect specs={specs} />
          </Form.Item>
          <Form.Item name="ratio" label="替换比例" rules={[{ required: true }]} initialValue={1.0}>
            <InputNumber min={0} step={0.1} style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default SpecList;

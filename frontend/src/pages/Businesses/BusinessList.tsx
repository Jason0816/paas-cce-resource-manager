import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Table, Button, Modal, Form, Input, InputNumber, Popconfirm, message, Space, Select, Card, Row, Col, Upload, Tabs, Tag, DatePicker, Checkbox, List, Badge, Spin, Empty, Drawer } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, BarChartOutlined, UploadOutlined, DownloadOutlined, CalculatorOutlined, LinkOutlined, SaveOutlined, AppstoreAddOutlined, UnorderedListOutlined } from '@ant-design/icons';
import { businessApi } from '../../api/businesses';
import { specApi } from '../../api/specs';
import { productionRateApi } from '../../api/productionRates';
import SpecSelect from '../../components/SpecSelect';
import SubProcessTree from '../../components/SubProcessTree';
import { Business, BusinessWithRequirements, BusinessRequirement, Spec, BusinessRequirementCreate, SubProcess, SubProcessCreate, SubProcessUpdate, SubProcessCascadeInfo, CsvImportResult, ProductionResourceRate, ProductionRateCreate, ProductionRateUpdate, LinkedResource, BatchRequirementCreate, BatchRequirementResult, RequirementTemplate } from '../../types';
import { useResizableColumns } from '../../hooks/useResizableColumns';
import { useTreeWidth } from '../../hooks/useTreeWidth';
import { useResponsive } from '../../hooks/useResponsive';
import { MobileCard, MobileCardList } from '../../components/MobileCardList';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import PageHeader from '../../components/PageHeader';
import type { ColumnsType } from 'antd/es/table';

const BusinessList: React.FC = () => {
  const navigate = useNavigate();
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [specs, setSpecs] = useState<Spec[]>([]);
  const [productionRates, setProductionRates] = useState<ProductionResourceRate[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBiz, setEditingBiz] = useState<Business | null>(null);
  const [form] = Form.useForm();
  const [reqsMap, setReqsMap] = useState<Record<number, BusinessRequirement[]>>({});
  const [reqModalOpen, setReqModalOpen] = useState(false);
  const [reqBizId, setReqBizId] = useState<number | null>(null);
  const [editingReq, setEditingReq] = useState<BusinessRequirement | null>(null);
  const [reqForm] = Form.useForm();

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [selectedType, setSelectedType] = useState<'business' | 'sub_process'>('business');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [spModalOpen, setSpModalOpen] = useState(false);
  const [editingSp, setEditingSp] = useState<SubProcess | null>(null);
  const [spBizId, setSpBizId] = useState<number | null>(null);
  const [spForm] = Form.useForm();
  const [currentSubProcessId, setCurrentSubProcessId] = useState<number | null>(null);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importResult, setImportResult] = useState<CsvImportResult | null>(null);
  const [importLoading, setImportLoading] = useState(false);
  const importFileRef = useRef<File | null>(null);

  const [reqTab, setReqTab] = useState<string>('manual');
  const [targetDate, setTargetDate] = useState<string | null>(null);

  const [rateModalOpen, setRateModalOpen] = useState(false);
  const [editingRate, setEditingRate] = useState<ProductionResourceRate | null>(null);
  const [rateForm] = Form.useForm();
  const [calcTargetOutput, setCalcTargetOutput] = useState<number>(0);
  const [calcSpec, setCalcSpec] = useState<string | null>(null);
  const [calcResult, setCalcResult] = useState<number | null>(null);

  // === 新功能状态 ===
  // C1: 关联资源
  const [linkedResources, setLinkedResources] = useState<LinkedResource[]>([]);
  const [linkedLoading, setLinkedLoading] = useState(false);
  const [linkedPanelOpen, setLinkedPanelOpen] = useState(false);

  // C2: 批量添加需求
  const [batchReqModalOpen, setBatchReqModalOpen] = useState(false);
  const [batchReqForm] = Form.useForm();
  const [batchSelectedSpIds, setBatchSelectedSpIds] = useState<number[]>([]);

  // C3: 需求模板
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [loadedTemplateItems, setLoadedTemplateItems] = useState<Array<{ spec: string; quantity: number }>>([]);

  // C4: 日期粒度
  const [dateGranularity, setDateGranularity] = useState<'day' | 'week' | 'month'>('day');

  const { treeWidth, startDrag } = useTreeWidth();
  const { isMobile } = useResponsive();
  // 窄屏：左侧业务目录改为抽屉，避免 300px 侧栏把详情区挤没
  const [treeDrawerOpen, setTreeDrawerOpen] = useState(false);

  const fetchAllData = async () => {
    setLoading(true);
    try {
      const [bizData, specData, rateData] = await Promise.all([
        businessApi.listWithRequirements(targetDate),
        specApi.list(),
        productionRateApi.list(),
      ]);
      const bizList = (Array.isArray(bizData) ? bizData : []) as unknown as BusinessWithRequirements[];
      setBusinesses(bizList);

      // Build reqsMap from the batch response
      const map: Record<number, BusinessRequirement[]> = {};
      for (const b of bizList) {
        const bizReqs = b.requirements || [];
        const spReqs = (b.sub_processes || []).flatMap((sp) => (sp.requirements || []).map((r) => ({ ...r, sub_process_id: sp.id })));
        map[b.id] = [...bizReqs, ...spReqs] as BusinessRequirement[];
      }
      setReqsMap(map);

      setSpecs((Array.isArray(specData) ? specData : []) as unknown as Spec[]);
      setProductionRates((Array.isArray(rateData) ? rateData : []) as unknown as ProductionResourceRate[]);
    } catch {
      setBusinesses([]);
      setReqsMap({});
      setSpecs([]);
      setProductionRates([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchAllData(); }, [targetDate]);

  useEffect(() => {
    if (businesses.length > 0 && !selectedKey) {
      // F: 会话保持 - 从sessionStorage恢复选中项
      const savedKey = sessionStorage.getItem('business-tree-selected-key');
      if (savedKey) {
        const match = savedKey.match(/^(business|subprocess)-(\d+)$/);
        if (match) {
          const type = match[1] === 'subprocess' ? 'sub_process' : 'business';
          const id = parseInt(match[2]);
          const exists = type === 'business'
            ? businesses.some((b) => b.id === id)
            : businesses.some((b) => b.sub_processes?.some((sp) => sp.id === id));
          if (exists) {
            setSelectedKey(savedKey);
            setSelectedType(type);
            setSelectedId(id);
            if (type === 'sub_process') setCurrentSubProcessId(id);
            return;
          }
        }
      }
      const firstBiz = businesses[0];
      const key = `business-${firstBiz.id}`;
      setSelectedKey(key);
      setSelectedType('business');
      setSelectedId(firstBiz.id);
    }
  }, [businesses, selectedKey]);

  const handleAdd = () => { setEditingBiz(null); form.resetFields(); setModalOpen(true); };
  const handleEdit = (record: Business) => { setEditingBiz(record); form.setFieldsValue(record); setModalOpen(true); };
  const handleDelete = async (id: number) => { await businessApi.delete(id); message.success('删除成功'); fetchAllData(); };

  const handleSubmit = async () => {
    const values = await form.validateFields();
    if (editingBiz) {
      await businessApi.update(editingBiz.id, values);
      message.success('更新成功');
    } else {
      await businessApi.create(values);
      message.success('创建成功');
    }
    setModalOpen(false);
    fetchAllData();
  };

  const handleTreeSelect = (key: string, type: 'business' | 'sub_process', id: number) => {
    setSelectedKey(key);
    setSelectedType(type);
    setSelectedId(id);
    if (type === 'sub_process') {
      setCurrentSubProcessId(id);
    } else {
      setCurrentSubProcessId(null);
    }
    // F: 会话保持 - 保存选中项
    try { sessionStorage.setItem('business-tree-selected-key', key); } catch {}
    // 窄屏下目录在抽屉里，选完即收起，直接看详情
    setTreeDrawerOpen(false);
  };

  const handleAddSubProcess = (businessId: number) => {
    setEditingSp(null);
    setSpBizId(businessId);
    spForm.resetFields();
    setSpModalOpen(true);
  };

  const handleEditSubProcess = (sp: SubProcess) => {
    setEditingSp(sp);
    setSpBizId(sp.business_id);
    spForm.setFieldsValue({ name: sp.name, description: sp.description });
    setSpModalOpen(true);
  };

  const handleDeleteSubProcess = async (sp: SubProcess) => {
    try {
      const info = await businessApi.getSubProcessCascadeInfo(sp.id) as unknown as SubProcessCascadeInfo;
      const hasCascade = info.requirement_count > 0 || info.tag_count > 0 || info.allocation_count > 0;
      Modal.confirm({
        title: '确认删除子流程？',
        content: hasCascade
          ? `该子流程关联 ${info.requirement_count} 条需求、${info.tag_count} 个标签、${info.allocation_count} 条分配记录，删除将级联清除。`
          : '删除后不可恢复',
        onOk: async () => {
          await businessApi.deleteSubProcess(sp.id);
          message.success('删除成功');
          if (selectedType === 'sub_process' && selectedId === sp.id) {
            setSelectedKey(`business-${sp.business_id}`);
            setSelectedType('business');
            setSelectedId(sp.business_id);
            setCurrentSubProcessId(null);
          }
          fetchAllData();
        },
      });
    } catch {
      Modal.confirm({
        title: '确认删除子流程？',
        content: '删除后不可恢复',
        onOk: async () => {
          await businessApi.deleteSubProcess(sp.id);
          message.success('删除成功');
          fetchAllData();
        },
      });
    }
  };

  const handleSpSubmit = async () => {
    const values = await spForm.validateFields();
    if (!spBizId) return;
    if (editingSp) {
      await businessApi.updateSubProcess(editingSp.id, values as SubProcessUpdate);
      message.success('更新成功');
    } else {
      await businessApi.createSubProcess(spBizId, values as SubProcessCreate);
      message.success('创建成功');
    }
    setSpModalOpen(false);
    fetchAllData();
  };

  const handleAddReq = (bizId: number) => {
    setReqBizId(bizId);
    setEditingReq(null);
    reqForm.resetFields();
    reqForm.setFieldsValue({ target_date: dayjs() });
    setReqModalOpen(true);
  };

  const handleEditReq = (bizId: number, req: BusinessRequirement) => {
    setReqBizId(bizId);
    setEditingReq(req);
    reqForm.setFieldsValue({ spec: req.spec, quantity: req.quantity, target_date: req.target_date ? dayjs(req.target_date) : null });
    setReqModalOpen(true);
  };

  const handleSaveReq = async () => {
    const values = await reqForm.validateFields();
    if (!reqBizId) return;
    const reqData: BusinessRequirementCreate = {
      spec: values.spec,
      quantity: values.quantity,
      sub_process_id: currentSubProcessId,
      target_date: values.target_date ? dayjs(values.target_date).format('YYYY-MM-DD') : null,
      source: 'manual',
    };
    if (editingReq) {
      await businessApi.updateRequirement(reqBizId, editingReq.id, reqData);
      message.success('更新需求成功');
    } else {
      await businessApi.createRequirement(reqBizId, reqData);
      message.success('添加需求成功');
    }
    setReqModalOpen(false);
    fetchAllData();
  };

  const handleDeleteReq = async (bizId: number, reqId: number) => {
    await businessApi.deleteRequirement(bizId, reqId);
    fetchAllData();
  };

  const handleDownloadTemplate = async () => {
    try {
      const blob = await businessApi.downloadImportTemplate() as any;
      const url = window.URL.createObjectURL(blob instanceof Blob ? blob : new Blob([blob]));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'requirement_template.csv';
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      message.error('下载模板失败');
    }
  };

  const handleImport = async () => {
    if (!importFileRef.current || !selectedBusiness) return;
    setImportLoading(true);
    try {
      const result = await businessApi.importRequirements(selectedBusiness.id, importFileRef.current, currentSubProcessId);
      setImportResult(result as unknown as CsvImportResult);
      fetchAllData();
    } catch (e: any) {
      message.error(e?.message || '导入失败');
    } finally {
      setImportLoading(false);
    }
  };

  const openImportModal = () => {
    setImportResult(null);
    importFileRef.current = null;
    setImportModalOpen(true);
  };

  const handleAddRate = () => {
    setEditingRate(null);
    rateForm.resetFields();
    setRateModalOpen(true);
  };

  const handleEditRate = (record: ProductionResourceRate) => {
    setEditingRate(record);
    rateForm.setFieldsValue({
      spec: record.spec,
      output_per_unit_per_day: record.output_per_unit_per_day,
      unit_type: record.unit_type,
      remark: record.remark || '',
    });
    setRateModalOpen(true);
  };

  const handleSaveRate = async () => {
    const values = await rateForm.validateFields();
    if (editingRate) {
      await productionRateApi.update(editingRate.id, values as ProductionRateUpdate);
      message.success('更新成功');
    } else {
      await productionRateApi.create(values as ProductionRateCreate);
      message.success('创建成功');
    }
    setRateModalOpen(false);
    fetchAllData();
  };

  const handleDeleteRate = async (id: number) => {
    await productionRateApi.delete(id);
    message.success('删除成功');
    fetchAllData();
  };

  const handleCalculate = () => {
    if (!calcSpec || calcTargetOutput <= 0) return;
    const rate = productionRates.find((r) => r.spec === calcSpec);
    if (rate && rate.output_per_unit_per_day > 0) {
      setCalcResult(Math.ceil(calcTargetOutput / rate.output_per_unit_per_day));
    } else {
      message.warning('未找到该规格的产量关系');
      setCalcResult(null);
    }
  };

  const handleGenerateCalcReq = async () => {
    if (!selectedBusiness || !calcSpec || calcResult === null || calcResult <= 0) return;
    const reqData: BusinessRequirementCreate = {
      spec: calcSpec,
      quantity: calcResult,
      sub_process_id: currentSubProcessId,
      target_date: targetDate || dayjs().format('YYYY-MM-DD'),
      source: 'calculated',
    };
    try {
      await businessApi.createRequirement(selectedBusiness.id, reqData);
      message.success('计算型需求已生成');
      fetchAllData();
    } catch {
      message.error('生成需求失败');
    }
  };

  const selectedBusiness = selectedType === 'business'
    ? businesses.find((b) => b.id === selectedId) || null
    : selectedId ? businesses.find((b) => {
        const sp = b.sub_processes?.find((s) => s.id === selectedId);
        return !!sp;
      }) || null : null;

  const selectedSubProcess = selectedType === 'sub_process' && selectedBusiness
    ? selectedBusiness.sub_processes?.find((s) => s.id === selectedId) || null
    : null;

  const allReqs = selectedBusiness
    ? (reqsMap[selectedBusiness.id] || []).filter((r) => {
        if (selectedType === 'business') return !r.sub_process_id;
        if (selectedType === 'sub_process') return r.sub_process_id === selectedId;
        return true;
      })
    : [];

  const manualReqs = allReqs.filter((r) => r.source === 'manual' || !r.source);
  const calculatedReqs = allReqs.filter((r) => r.source === 'calculated');

  // #7: 反向查找 - 计算未填写需求的子流程
  const noReqSubProcessIds = React.useMemo(() => {
    const ids = new Set<number>();
    for (const biz of businesses) {
      const bizReqs = reqsMap[biz.id] || [];
      const spIdsWithReqs = new Set(bizReqs.filter((r) => r.sub_process_id).map((r) => r.sub_process_id as number));
      for (const sp of biz.sub_processes || []) {
        if (!sp.is_deleted && !spIdsWithReqs.has(sp.id)) {
          ids.add(sp.id);
        }
      }
    }
    return ids;
  }, [businesses, reqsMap]);

  // #7: 反向查找 - 有需求但无标签关联的子流程（仅当linkedResources加载后）
  const orphanSubProcessIds = React.useMemo(() => {
    if (!linkedResources || linkedResources.length === 0) return new Set<number>();
    const taggedSpIds = new Set<number>();
    for (const lr of linkedResources) {
      for (const tag of lr.tags) {
        if (tag.sub_process_id) taggedSpIds.add(tag.sub_process_id);
      }
    }
    const orphanIds = new Set<number>();
    // 只检查当前选中的业务
    if (selectedBusiness) {
      const bizReqs = reqsMap[selectedBusiness.id] || [];
      const spIdsWithReqs = new Set(bizReqs.filter((r) => r.sub_process_id).map((r) => r.sub_process_id as number));
      for (const spId of spIdsWithReqs) {
        if (!taggedSpIds.has(spId)) {
          orphanIds.add(spId);
        }
      }
    }
    return orphanIds;
  }, [linkedResources, selectedBusiness, reqsMap]);

  // === C1: 加载关联资源 ===
  const fetchLinkedResources = useCallback(async () => {
    if (!selectedBusiness || selectedType !== 'business') return;
    setLinkedLoading(true);
    try {
      const data = await businessApi.getLinkedResources(selectedBusiness.id);
      setLinkedResources((data || []) as unknown as LinkedResource[]);
    } catch {
      setLinkedResources([]);
    } finally {
      setLinkedLoading(false);
    }
  }, [selectedBusiness?.id, selectedType]);

  useEffect(() => {
    if (linkedPanelOpen && selectedBusiness && selectedType === 'business') {
      fetchLinkedResources();
    }
  }, [linkedPanelOpen, selectedBusiness?.id, selectedType, fetchLinkedResources]);

  // === C2: 批量添加需求 ===
  const handleBatchAddReq = () => {
    if (!selectedBusiness) return;
    setBatchSelectedSpIds([]);
    batchReqForm.resetFields();
    batchReqForm.setFieldsValue({ target_date: dayjs(), source: 'manual' });
    setBatchReqModalOpen(true);
  };

  const handleBatchSaveReq = async () => {
    const values = await batchReqForm.validateFields();
    if (!selectedBusiness) return;
    if (batchSelectedSpIds.length === 0) {
      message.warning('请至少选择一个子流程');
      return;
    }
    const data: BatchRequirementCreate = {
      sub_process_ids: batchSelectedSpIds,
      spec: values.spec,
      quantity: values.quantity,
      target_date: values.target_date ? dayjs(values.target_date).format('YYYY-MM-DD') : null,
      source: values.source || 'manual',
    };
    try {
      const result = await businessApi.batchCreateRequirements(selectedBusiness.id, data) as unknown as BatchRequirementResult;
      message.success(result.message || `成功为 ${result.created_count} 个子流程创建需求`);
      setBatchReqModalOpen(false);
      fetchAllData();
    } catch (e: any) {
      message.error(e?.message || '批量添加失败');
    }
  };

  // === C3: 需求模板 ===
  const getTemplates = (): RequirementTemplate[] => {
    try {
      const raw = localStorage.getItem('requirement_templates');
      return raw ? JSON.parse(raw) : [];
    } catch { return []; }
  };

  const templates = getTemplates();

  const handleSaveTemplate = () => {
    const allManualReqs = selectedBusiness
      ? (reqsMap[selectedBusiness.id] || []).filter((r) => r.source === 'manual' || !r.source)
      : [];
    if (allManualReqs.length === 0) {
      message.warning('当前业务没有手动需求可保存为模板');
      return;
    }
    const specMap: Record<string, number> = {};
    allManualReqs.forEach((r) => { specMap[r.spec] = (specMap[r.spec] || 0) + r.quantity; });
    const items = Object.entries(specMap).map(([spec, quantity]) => ({ spec, quantity }));
    setLoadedTemplateItems(items);
    setTemplateName('');
    setTemplateModalOpen(true);
  };

  const handleConfirmSaveTemplate = () => {
    if (!templateName.trim()) {
      message.warning('请输入模板名称');
      return;
    }
    const existing = getTemplates();
    const idx = existing.findIndex((t) => t.name === templateName.trim());
    const newTemplate: RequirementTemplate = { name: templateName.trim(), items: loadedTemplateItems };
    if (idx >= 0) {
      existing[idx] = newTemplate;
    } else {
      existing.push(newTemplate);
    }
    localStorage.setItem('requirement_templates', JSON.stringify(existing));
    message.success('模板保存成功');
    setTemplateModalOpen(false);
  };

  const handleLoadTemplate = (template: RequirementTemplate) => {
    if (!selectedBusiness) return;
    setBatchSelectedSpIds([]);
    batchReqForm.resetFields();
    batchReqForm.setFieldsValue({
      spec: template.items[0]?.spec,
      quantity: template.items[0]?.quantity,
      target_date: dayjs(),
      source: 'manual',
    });
    setBatchReqModalOpen(true);
    message.info(`已加载模板"${template.name}"，请选择子流程后批量添加。多规格需多次执行。`);
  };

  const handleDeleteTemplate = (name: string) => {
    const existing = getTemplates().filter((t) => t.name !== name);
    localStorage.setItem('requirement_templates', JSON.stringify(existing));
    message.success('模板已删除');
  };

  const reqColumns: ColumnsType<BusinessRequirement> = [
    { title: '规格', dataIndex: 'spec', key: 'spec', width: 150, render: (s: string) => <span style={{ color: '#5E7CE0' }}>{s}</span> },
    { title: '数量', dataIndex: 'quantity', key: 'quantity', width: 80 },
    { title: '目标日期', dataIndex: 'target_date', key: 'target_date', width: 120, render: (d: string) => d || '-' },
    {
      title: '来源', dataIndex: 'source', key: 'source', width: 80,
      render: (s: string) => <Tag color={s === 'calculated' ? 'green' : 'blue'}>{s === 'calculated' ? '计算' : '手动'}</Tag>,
    },
    {
      title: '操作', key: 'action', width: 100, fixed: 'right' as const,
      render: (_, req) => (
        <Space>
          <Button type="link" size="small" icon={<EditOutlined />} onClick={() => handleEditReq(selectedBusiness!.id, req)}>编辑</Button>
          <Popconfirm title="确认删除？" onConfirm={() => handleDeleteReq(selectedBusiness!.id, req.id)}>
            <Button type="link" danger size="small" icon={<DeleteOutlined />}>删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const rateColumns: ColumnsType<ProductionResourceRate> = [
    { title: '规格', dataIndex: 'spec', key: 'spec', width: 150, render: (s: string) => <span style={{ color: '#5E7CE0' }}>{s}</span> },
    { title: '日产量/台', dataIndex: 'output_per_unit_per_day', key: 'output_per_unit_per_day', width: 120 },
    { title: '单位类型', dataIndex: 'unit_type', key: 'unit_type', width: 100 },
    { title: '备注', dataIndex: 'remark', key: 'remark', ellipsis: true, render: (r: string | null) => r || '-' },
    {
      title: '操作', key: 'action', width: 120, fixed: 'right' as const,
      render: (_, record) => (
        <Space>
          <Button type="link" size="small" icon={<EditOutlined />} onClick={() => handleEditRate(record)}>编辑</Button>
          <Popconfirm title="确认删除？" onConfirm={() => handleDeleteRate(record.id)}>
            <Button type="link" danger size="small" icon={<DeleteOutlined />}>删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const { columns: resizableReqColumns, components: reqComponents } = useResizableColumns<BusinessRequirement>(reqColumns, 'business-requirement-table');
  const { columns: resizableRateColumns, components: rateComponents } = useResizableColumns<ProductionResourceRate>(rateColumns, 'production-rate-table');

  const handleBizDetailUpdate = async (field: string, value: string) => {
    if (!selectedBusiness) return;
    try {
      await businessApi.update(selectedBusiness.id, { [field]: value });
      message.success('更新成功');
      fetchAllData();
    } catch {}
  };

  /** 需求列表 — 桌面用表格，窄屏用卡片 */
  const renderRequirementList = (data: BusinessRequirement[], emptyText = '暂无需求') => (
    isMobile ? (
      <MobileCardList
        dataSource={data}
        rowKey={(r) => r.id}
        pageSize={10}
        emptyText={emptyText}
        renderCard={(req) => (
          <MobileCard
            title={req.spec}
            tags={<Tag color={req.source === 'calculated' ? 'green' : 'blue'}>{req.source === 'calculated' ? '计算' : '手动'}</Tag>}
            fields={[
              { label: '数量', value: req.quantity },
              { label: '目标日期', value: req.target_date || '-' },
            ]}
            actions={(
              <>
                <Button type="link" size="small" icon={<EditOutlined />} onClick={() => handleEditReq(selectedBusiness!.id, req)}>编辑</Button>
                <Popconfirm title="确认删除？" onConfirm={() => handleDeleteReq(selectedBusiness!.id, req.id)}>
                  <Button type="link" danger size="small" icon={<DeleteOutlined />}>删除</Button>
                </Popconfirm>
              </>
            )}
          />
        )}
      />
    ) : (
      <Table
        rowKey="id"
        columns={resizableReqColumns}
        components={reqComponents}
        dataSource={data}
        pagination={false}
        size="small"
        scroll={{ x: 'max-content' }}
      />
    )
  );

  /** 产量关系列表 — 桌面用表格，窄屏用卡片 */
  const renderRateList = (data: ProductionResourceRate[]) => (
    isMobile ? (
      <MobileCardList
        dataSource={data}
        rowKey={(r) => r.id}
        pageSize={10}
        emptyText="暂无产量关系"
        renderCard={(record) => (
          <MobileCard
            title={record.spec}
            subtitle={record.unit_type ? `单位：${record.unit_type}` : undefined}
            fields={[
              { label: '日产量/台', value: record.output_per_unit_per_day },
              { label: '备注', value: record.remark || '-' },
            ]}
            actions={(
              <>
                <Button type="link" size="small" icon={<EditOutlined />} onClick={() => handleEditRate(record)}>编辑</Button>
                <Popconfirm title="确认删除？" onConfirm={() => handleDeleteRate(record.id)}>
                  <Button type="link" danger size="small" icon={<DeleteOutlined />}>删除</Button>
                </Popconfirm>
              </>
            )}
          />
        )}
      />
    ) : (
      <Table
        rowKey="id"
        columns={resizableRateColumns}
        components={rateComponents}
        dataSource={data}
        pagination={false}
        size="small"
        scroll={{ x: 'max-content' }}
      />
    )
  );

  /** 关联资源列表 — 桌面用表格，窄屏用卡片 */
  const renderLinkedResources = (data: LinkedResource[]) => (
    isMobile ? (
      <MobileCardList
        dataSource={data}
        rowKey={(r) => r.node_pool_id}
        pageSize={10}
        emptyText="该业务暂无关联的节点池资源"
        renderCard={(record) => (
          <MobileCard
            title={record.node_pool_name}
            subtitle={`${record.region_name} / ${record.cluster_name}`}
            fields={[
              { label: '规格', value: <Tag color="blue">{record.default_spec}</Tag> },
              { label: '节点数', value: record.current_count },
              {
                label: '标签',
                wide: true,
                value: record.tags.length > 0
                  ? <Space wrap size={[2, 2]}>{record.tags.map((t, i) => <Tag key={i} color="green">{t.sub_process_name || '业务级'}</Tag>)}</Space>
                  : '-',
              },
            ]}
            actions={<Button type="link" size="small" onClick={() => message.info('请到资源列表页面移除标签')}>移除标签</Button>}
          />
        )}
      />
    ) : (
      <Table
        size="small"
        rowKey="node_pool_id"
        dataSource={data}
        pagination={false}
        scroll={{ x: 'max-content' }}
        columns={[
          { title: 'Region', dataIndex: 'region_name', key: 'region', width: 100 },
          { title: '集群', dataIndex: 'cluster_name', key: 'cluster', width: 120 },
          { title: '节点池', dataIndex: 'node_pool_name', key: 'pool', width: 130 },
          { title: '规格', dataIndex: 'default_spec', key: 'spec', width: 130, render: (s: string) => <Tag color="blue">{s}</Tag> },
          { title: '节点数', dataIndex: 'current_count', key: 'count', width: 70 },
          {
            title: '标签', key: 'tags', width: 200,
            render: (_: unknown, record: LinkedResource) => (
              <Space wrap size={[2, 2]}>
                {record.tags.map((t, i) => (
                  <Tag key={i} color="green" closable onClose={async () => {
                    message.info('请到资源列表页面移除标签');
                  }}>
                    {t.sub_process_name ? `${t.sub_process_name}` : '业务级'}
                  </Tag>
                ))}
              </Space>
            ),
          },
        ]}
      />
    )
  );

  const handleSpDetailUpdate = async (field: string, value: string) => {
    if (!selectedSubProcess) return;
    try {
      await businessApi.updateSubProcess(selectedSubProcess.id, { [field]: value });
      message.success('更新成功');
      fetchAllData();
    } catch {}
  };

  return (
    <div>
    <PageHeader
      title="业务管理"
      description="管理业务线、子流程及其资源需求与产量关系"
    />
    <div style={{ display: 'flex', height: '100%', flexDirection: isMobile ? 'column' : 'row' }}>
      {isMobile ? (
        <>
          {/* 窄屏：当前选中项 + 唤出目录抽屉 */}
          <div className="huawei-filter-bar huawei-filter-row" style={{ marginBottom: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: '#101828' }}>
              {selectedSubProcess ? `${selectedBusiness?.name} / ${selectedSubProcess.name}` : (selectedBusiness?.name || '未选择业务')}
            </span>
            <Button icon={<UnorderedListOutlined />} size="small" onClick={() => setTreeDrawerOpen(true)}>
              业务目录
            </Button>
          </div>
          <Drawer
            placement="left"
            open={treeDrawerOpen}
            onClose={() => setTreeDrawerOpen(false)}
            width="86%"
            title="业务目录"
            styles={{ body: { padding: 12 } }}
          >
            <div style={{ marginBottom: 8, textAlign: 'right' }}>
              <Button type="primary" size="small" icon={<PlusOutlined />} onClick={handleAdd}>添加业务</Button>
            </div>
            <SubProcessTree
              businesses={businesses}
              selectedKey={selectedKey}
              onSelect={handleTreeSelect}
              onAddSubProcess={handleAddSubProcess}
              onEditSubProcess={handleEditSubProcess}
              onDeleteSubProcess={handleDeleteSubProcess}
              onReorder={fetchAllData}
              orphanSubProcessIds={orphanSubProcessIds}
              noReqSubProcessIds={noReqSubProcessIds}
            />
          </Drawer>
        </>
      ) : (
        <>
          <div style={{
            width: treeWidth, flexShrink: 0, overflow: 'auto',
            background: '#fff', borderRadius: 10, boxShadow: 'var(--dprm-shadow)',
            padding: '14px 14px 16px',
          }}>
            <div style={{ marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 15, fontWeight: 650, color: 'var(--dprm-text)' }}>业务目录</span>
              <Button type="primary" size="small" icon={<PlusOutlined />} onClick={handleAdd}>添加</Button>
            </div>
            <SubProcessTree
              businesses={businesses}
              selectedKey={selectedKey}
              onSelect={handleTreeSelect}
              onAddSubProcess={handleAddSubProcess}
              onEditSubProcess={handleEditSubProcess}
              onDeleteSubProcess={handleDeleteSubProcess}
              onReorder={fetchAllData}
              orphanSubProcessIds={orphanSubProcessIds}
              noReqSubProcessIds={noReqSubProcessIds}
            />
          </div>

          <div
            style={{ width: 4, margin: '0 10px', cursor: 'col-resize', background: 'transparent', flexShrink: 0, transition: 'background 0.2s' }}
            onMouseDown={startDrag}
            onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.background = '#5E7CE0'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.background = 'transparent'; }}
          />
        </>
      )}

      <div style={{ flex: 1, minWidth: 0, overflow: 'auto', paddingLeft: isMobile ? 0 : 16 }}>
        {selectedBusiness && selectedType === 'business' && (
          <Card title="业务详情" size="small" style={{ marginBottom: 16 }}
            extra={
              <Space>
                <Button type="link" icon={<EditOutlined />} onClick={() => handleEdit(selectedBusiness!)}>编辑</Button>
                <Button type="link" icon={<BarChartOutlined />} onClick={() => navigate(`/gap?businessId=${selectedBusiness.id}`)}>Gap分析</Button>
                <Button type="link" icon={<PlusOutlined />} onClick={() => handleAddReq(selectedBusiness.id)}>添加需求</Button>
                <Button type="link" icon={<PlusOutlined />} onClick={() => handleAddSubProcess(selectedBusiness.id)}>添加子流程</Button>
                <Popconfirm title="确认删除该业务？" onConfirm={() => handleDelete(selectedBusiness.id)}>
                  <Button type="link" danger icon={<DeleteOutlined />}>删除</Button>
                </Popconfirm>
              </Space>
            }
          >
            <Row gutter={16}>
              <Col xs={24} md={8}>
                <div style={{ marginBottom: 8 }}><strong>名称：</strong><Input value={selectedBusiness.name} bordered={false} style={{ width: '100%' }} onBlur={(e) => handleBizDetailUpdate('name', e.target.value)} onPressEnter={(e) => handleBizDetailUpdate('name', (e.target as HTMLInputElement).value)} /></div>
              </Col>
              <Col xs={24} md={8}>
                <div style={{ marginBottom: 8 }}><strong>负责人：</strong><Input value={selectedBusiness.owner || ''} bordered={false} style={{ width: '100%' }} onBlur={(e) => handleBizDetailUpdate('owner', e.target.value)} onPressEnter={(e) => handleBizDetailUpdate('owner', (e.target as HTMLInputElement).value)} /></div>
              </Col>
              <Col xs={24} md={8}>
                <div style={{ marginBottom: 8 }}><strong>描述：</strong><Input value={selectedBusiness.description || ''} bordered={false} style={{ width: '100%' }} onBlur={(e) => handleBizDetailUpdate('description', e.target.value)} /></div>
              </Col>
            </Row>
          </Card>
        )}

        {selectedSubProcess && selectedType === 'sub_process' && (
          <Card title="子流程详情" size="small" style={{ marginBottom: 16 }}
            extra={
              <Space>
                <Button type="link" icon={<PlusOutlined />} onClick={() => handleAddReq(selectedBusiness!.id)}>添加需求</Button>
                <Popconfirm title="确认删除该子流程？" onConfirm={() => handleDeleteSubProcess(selectedSubProcess)}>
                  <Button type="link" danger icon={<DeleteOutlined />}>删除</Button>
                </Popconfirm>
              </Space>
            }
          >
            <Row gutter={16}>
              <Col xs={24} md={12}>
                <div style={{ marginBottom: 8 }}><strong>名称：</strong><Input value={selectedSubProcess.name} bordered={false} style={{ width: '100%' }} onBlur={(e) => handleSpDetailUpdate('name', e.target.value)} onPressEnter={(e) => handleSpDetailUpdate('name', (e.target as HTMLInputElement).value)} /></div>
              </Col>
              <Col xs={24} md={12}>
                <div style={{ marginBottom: 8 }}><strong>描述：</strong><Input value={selectedSubProcess.description || ''} bordered={false} style={{ width: '100%' }} onBlur={(e) => handleSpDetailUpdate('description', e.target.value)} /></div>
              </Col>
            </Row>
          </Card>
        )}

        {/* C1: 关联资源面板 */}
        {selectedBusiness && selectedType === 'business' && (
          <Card
            title={<span><LinkOutlined style={{ marginRight: 6 }} />关联资源</span>}
            size="small"
            style={{ marginBottom: 16 }}
            extra={
              <Space>
                <Button size="small" type={linkedPanelOpen ? 'primary' : 'default'} onClick={() => { setLinkedPanelOpen(!linkedPanelOpen); }}>
                  {linkedPanelOpen ? '收起' : '展开'}
                </Button>
                <Button size="small" icon={<PlusOutlined />} onClick={() => navigate('/resources')}>添加标签</Button>
              </Space>
            }
          >
            {linkedPanelOpen && (
              linkedLoading ? <Spin size="small" /> :
                linkedResources.length === 0 ? <Empty description="该业务暂无关联的节点池资源" image={Empty.PRESENTED_IMAGE_SIMPLE} /> :
                  renderLinkedResources(linkedResources)
            )}
          </Card>
        )}

        {selectedBusiness && (
          <Card
            title={selectedType === 'business' ? '业务级资源需求' : '子流程级资源需求'}
            size="small"
            style={{ marginBottom: 16 }}
            extra={
              <Space wrap>
                <Select
                  size="small"
                  style={{ width: 70 }}
                  value={dateGranularity}
                  onChange={(v) => setDateGranularity(v)}
                  options={[
                    { label: '按天', value: 'day' },
                    { label: '按周', value: 'week' },
                    { label: '按月', value: 'month' },
                  ]}
                />
                <DatePicker
                  size="small"
                  placeholder="按目标日期过滤"
                  allowClear
                  picker={dateGranularity === 'week' ? 'week' : dateGranularity === 'month' ? 'month' : undefined}
                  value={targetDate ? dayjs(targetDate) : null}
                  onChange={(d) => setTargetDate(d ? d.format('YYYY-MM-DD') : null)}
                />
              </Space>
            }
          >
            <Tabs
              activeKey={reqTab}
              onChange={setReqTab}
              items={[
                {
                  key: 'manual',
                  label: '手动需求',
                  children: (
                    <div>
                      <div style={{ marginBottom: 8, textAlign: 'right' }}>
                        <Space wrap>
                          <Button size="small" type="dashed" icon={<PlusOutlined />} onClick={() => handleAddReq(selectedBusiness.id)}>添加需求</Button>
                          <Button size="small" type="dashed" icon={<AppstoreAddOutlined />} onClick={handleBatchAddReq}>批量添加</Button>
                          <Button size="small" icon={<UploadOutlined />} onClick={openImportModal}>CSV导入</Button>
                          <Select
                            size="small"
                            style={{ width: 130 }}
                            placeholder="从模板加载"
                            allowClear
                            value={undefined as string | undefined}
                            onChange={(val) => {
                              if (!val) return;
                              const t = templates.find((tp) => tp.name === val);
                              if (t) handleLoadTemplate(t);
                            }}
                            options={templates.map((t) => ({ label: t.name, value: t.name }))}
                            notFoundContent="暂无模板"
                          />
                          <Button size="small" icon={<SaveOutlined />} onClick={handleSaveTemplate}>存为模板</Button>
                          {templates.length > 0 && (
                            <Button size="small" danger onClick={() => {
                              Modal.confirm({
                                title: '管理模板',
                                content: (
                                  <List size="small" dataSource={templates} renderItem={(t) => (
                                    <List.Item actions={[<Button type="link" danger size="small" key="del" onClick={() => handleDeleteTemplate(t.name)}>删除</Button>]}>
                                      {t.name} ({t.items.length}条)
                                    </List.Item>
                                  )} />
                                ),
                              });
                            }}>管理</Button>
                          )}
                        </Space>
                      </div>
                      {renderRequirementList(manualReqs, '暂无手动需求')}
                    </div>
                  ),
                },
                {
                  key: 'calculated',
                  label: '产量计算',
                  children: (
                    <div>
                      <div style={{ marginBottom: 16 }}>
                        <Row gutter={16}>
                          <Col xs={24} md={12}>
                            <Card title="产量关系管理" size="small" extra={<Button size="small" type="dashed" icon={<PlusOutlined />} onClick={handleAddRate}>新增</Button>}>
                              {renderRateList(productionRates)}
                            </Card>
                          </Col>
                          <Col xs={24} md={12}>
                            <Card title="需求计算器" size="small">
                              <Space direction="vertical" style={{ width: '100%' }} size="middle">
                                <Row gutter={8}>
                                  <Col span={12}>
                                    <span style={{ fontSize: 12 }}>目标日产量：</span>
                                    <InputNumber min={1} value={calcTargetOutput} onChange={(v) => setCalcTargetOutput(v || 0)} style={{ width: '100%' }} />
                                  </Col>
                                  <Col span={12}>
                                    <span style={{ fontSize: 12 }}>规格：</span>
                                    <Select
                                      style={{ width: '100%' }}
                                      placeholder="选择规格"
                                      value={calcSpec}
                                      onChange={setCalcSpec}
                                      options={productionRates.map((r) => ({ label: r.spec, value: r.spec }))}
                                    />
                                  </Col>
                                </Row>
                                <Button type="primary" icon={<CalculatorOutlined />} onClick={handleCalculate} block>计算</Button>
                                {calcResult !== null && (
                                  <div>
                                    <div style={{ fontSize: 14, marginBottom: 8 }}>计算结果：需要 <strong style={{ color: '#5E7CE0' }}>{calcResult}</strong> 台</div>
                                    <Button type="primary" onClick={handleGenerateCalcReq} block>生成需求</Button>
                                  </div>
                                )}
                              </Space>
                            </Card>
                          </Col>
                        </Row>
                      </div>
                      <div>
                        <strong style={{ fontSize: 13 }}>计算型需求列表</strong>
                        <div style={{ marginTop: 8 }}>
                          {renderRequirementList(calculatedReqs, '暂无计算型需求')}
                        </div>
                      </div>
                    </div>
                  ),
                },
              ]}
            />
          </Card>
        )}

        {!selectedBusiness && <div style={{ padding: 40, textAlign: 'center', color: '#475467' }}>请从左侧目录选择业务或子流程</div>}
      </div>

      <Modal title={editingBiz ? '编辑业务' : '添加业务'} open={modalOpen} onOk={handleSubmit} onCancel={() => setModalOpen(false)}>
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="业务名称" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="owner" label="负责人">
            <Input />
          </Form.Item>
          <Form.Item name="description" label="描述">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal title={editingReq ? '编辑需求' : '添加需求'} open={reqModalOpen} onOk={handleSaveReq} onCancel={() => setReqModalOpen(false)} width={480}>
        <Form form={reqForm} layout="vertical">
          <Form.Item name="spec" label="规格" rules={[{ required: true, message: '请选择规格' }]}>
            <SpecSelect specs={specs} />
          </Form.Item>
          <Form.Item name="quantity" label="数量" rules={[{ required: true, message: '请输入数量' }]} initialValue={1}>
            <InputNumber min={1} step={1} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="target_date" label="目标日期">
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal title={editingSp ? '编辑子流程' : '添加子流程'} open={spModalOpen} onOk={handleSpSubmit} onCancel={() => setSpModalOpen(false)}>
        <Form form={spForm} layout="vertical">
          <Form.Item name="name" label="子流程名称" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="description" label="描述">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal title="批量导入需求" open={importModalOpen} onCancel={() => setImportModalOpen(false)} footer={importResult ? <Button onClick={() => setImportModalOpen(false)}>关闭</Button> : undefined} width={560}>
        {!importResult ? (
          <div>
            <div style={{ marginBottom: 12 }}>
              <Button type="link" icon={<DownloadOutlined />} onClick={handleDownloadTemplate}>下载CSV模板</Button>
            </div>
            <Upload
              accept=".csv"
              maxCount={1}
              beforeUpload={(file) => { importFileRef.current = file; return false; }}
              onRemove={() => { importFileRef.current = null; }}
            >
              <Button icon={<UploadOutlined />}>选择CSV文件</Button>
            </Upload>
            <div style={{ marginTop: 16, textAlign: 'right' }}>
              <Button type="primary" loading={importLoading} disabled={!importFileRef.current} onClick={handleImport}>开始导入</Button>
            </div>
          </div>
        ) : (
          <div>
            <p>导入完成：成功 {importResult.success_count} 条，失败 {importResult.fail_count} 条，跳过 {importResult.skip_count} 条</p>
            {importResult.errors.length > 0 && (
              <Table
                size="small"
                pagination={false}
                dataSource={importResult.errors}
                columns={[
                  { title: '行', dataIndex: 'row', key: 'row', width: 60 },
                  { title: '规格', dataIndex: 'spec', key: 'spec', width: 120 },
                  { title: '原因', dataIndex: 'reason', key: 'reason' },
                ]}
              />
            )}
          </div>
        )}
      </Modal>

      <Modal title={editingRate ? '编辑产量关系' : '新增产量关系'} open={rateModalOpen} onOk={handleSaveRate} onCancel={() => setRateModalOpen(false)} width={480}>
        <Form form={rateForm} layout="vertical">
          <Form.Item name="spec" label="规格" rules={[{ required: true, message: '请选择规格' }]}>
            <SpecSelect specs={specs} />
          </Form.Item>
          <Form.Item name="output_per_unit_per_day" label="日产量/台" rules={[{ required: true }]} initialValue={1}>
            <InputNumber min={0} step={0.1} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="unit_type" label="单位类型" initialValue="台">
            <Input style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="remark" label="备注">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>

      {/* C2: 批量添加需求模态框 */}
      <Modal title="批量添加需求" open={batchReqModalOpen} onOk={handleBatchSaveReq} onCancel={() => setBatchReqModalOpen(false)} width={520}>
        <Form form={batchReqForm} layout="vertical">
          <Form.Item label="选择子流程" required>
            <Checkbox.Group
              options={selectedBusiness?.sub_processes?.filter((sp) => !sp.is_deleted).map((sp) => ({ label: sp.name, value: sp.id })) || []}
              value={batchSelectedSpIds}
              onChange={(vals) => setBatchSelectedSpIds(vals as number[])}
            />
            <div style={{ fontSize: 11, color: '#475467', marginTop: 4 }}>
              已选 {batchSelectedSpIds.length} 个子流程
            </div>
          </Form.Item>
          <Form.Item name="spec" label="规格" rules={[{ required: true, message: '请选择规格' }]}>
            <SpecSelect specs={specs} />
          </Form.Item>
          <Form.Item name="quantity" label="数量" rules={[{ required: true, message: '请输入数量' }]} initialValue={1}>
            <InputNumber min={1} step={1} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="target_date" label="目标日期">
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>

      {/* C3: 保存模板模态框 */}
      <Modal title="保存需求模板" open={templateModalOpen} onOk={handleConfirmSaveTemplate} onCancel={() => setTemplateModalOpen(false)} width={400}>
        <Form layout="vertical">
          <Form.Item label="模板名称" required>
            <Input value={templateName} onChange={(e) => setTemplateName(e.target.value)} placeholder="如：标准GPU需求" />
          </Form.Item>
          <div style={{ marginBottom: 8 }}><strong>包含的需求条目：</strong></div>
          <Table
            size="small"
            rowKey="spec"
            dataSource={loadedTemplateItems}
            pagination={false}
            columns={[
              { title: '规格', dataIndex: 'spec', key: 'spec', render: (s: string) => <Tag color="blue">{s}</Tag> },
              { title: '数量', dataIndex: 'quantity', key: 'quantity' },
            ]}
          />
        </Form>
      </Modal>
    </div>
    </div>
  );
};

export default BusinessList;

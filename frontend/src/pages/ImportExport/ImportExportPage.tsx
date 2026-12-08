import React, { useState } from 'react';
import { Card, Upload, Select, Button, Radio, message, Result, Space, Row, Col, Checkbox, Table, Spin, Alert, Tabs, Tag, Statistic, Dropdown } from 'antd';
import { UploadOutlined, DownloadOutlined, EyeOutlined, DiffOutlined, FileAddOutlined } from '@ant-design/icons';
import { importExportApi, ImportDiffResult } from '../../api/importExport';
import { ImportResult } from '../../types';
import PageHeader from '../../components/PageHeader';

const MODULE_OPTIONS = [
  { label: '规格库', value: 'specs' },
  { label: '业务与需求', value: 'businesses' },
  { label: '供应数据', value: 'supplies' },
  { label: '资源列表', value: 'resources' },
  { label: '区域信息', value: 'regions' },
];

const ImportExportPage: React.FC = () => {
  const [exportModules, setExportModules] = useState<string[]>(['specs', 'businesses']);
  const [exportFormat, setExportFormat] = useState<string>('xlsx');
  const [exportLoading, setExportLoading] = useState(false);

  const [importFile, setImportFile] = useState<File | null>(null);
  const [importFormat, setImportFormat] = useState<string>('xlsx');
  const [importMode, setImportMode] = useState<string>('append');
  const [importDataType, setImportDataType] = useState<string>('all');
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [importLoading, setImportLoading] = useState(false);
  const [previewData, setPreviewData] = useState<any>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  // #12: 差异对比
  const [diffData, setDiffData] = useState<ImportDiffResult | null>(null);
  const [diffLoading, setDiffLoading] = useState(false);
  const [summaryExportLoading, setSummaryExportLoading] = useState(false);
  const [templateLoading, setTemplateLoading] = useState(false);

  const handleExport = async () => {
    if (exportModules.length === 0) {
      message.warning('请选择至少一个导出模块');
      return;
    }
    setExportLoading(true);
    try {
      const modules = exportModules.join(',');
      if (exportFormat === 'xlsx') {
        // 使用 fetch API 代替 axios，避免 blob 响应头处理问题
        const response = await fetch(`/api/export?data_type=all&format=xlsx&modules=${encodeURIComponent(modules)}`);
        if (!response.ok) throw new Error('导出失败');
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `cce_export_${modules.replace(/,/g, '_')}.xlsx`;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        const data = await importExportApi.exportData('all', exportFormat, modules);
        const content = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
        const blob = new Blob([content], { type: exportFormat === 'csv' ? 'text/csv' : 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `cce_export_${modules}.${exportFormat}`;
        a.click();
        URL.revokeObjectURL(url);
      }
      message.success('导出成功');
    } catch {
      message.error('导出失败');
    } finally {
      setExportLoading(false);
    }
  };

  const handleDownloadTemplate = async (type: string) => {
    setTemplateLoading(true);
    try {
      const format = importFormat;
      const data = await importExportApi.downloadTemplate(type, format);
      let blob: Blob;
      if (data instanceof Blob) {
        blob = data;
      } else {
        const content = typeof data === 'string' ? data : JSON.stringify(data);
        const mimeType = 'text/csv;charset=utf-8';
        blob = new Blob([content], { type: mimeType });
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `import_template_${type}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      message.success('模板下载成功');
    } catch {
      message.error('模板下载失败');
    } finally {
      setTemplateLoading(false);
    }
  };

  const handleFileUpload = (file: File) => {
    setImportFile(file);
    setImportResult(null);
    setPreviewData(null);
    setDiffData(null);
    return false;
  };

  const handleResourceDemandExport = async () => {
    setSummaryExportLoading(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      if (exportFormat === 'xlsx') {
        const blob = await importExportApi.exportResourceDemandSummaryXlsx();
        const url = URL.createObjectURL(blob as unknown as Blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `resource_demand_summary_${today}.xlsx`;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        const csvData = await importExportApi.exportResourceDemandSummary();
        const content = typeof csvData === 'string' ? csvData : JSON.stringify(csvData);
        const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `resource_demand_summary_${today}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      }
      message.success('资源与需求汇总导出成功');
    } catch {
      message.error('导出失败');
    } finally {
      setSummaryExportLoading(false);
    }
  };

  const handlePreview = async () => {
    if (!importFile) {
      message.warning('请先上传文件');
      return;
    }
    setPreviewLoading(true);
    try {
      const content = await readFileContent(importFile);
      const result = await importExportApi.previewImport(importDataType, importFormat, content);
      setPreviewData(result);
    } catch (e: any) {
      message.error(e?.message || '预览失败');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleImport = async () => {
    if (!importFile) {
      message.warning('请先上传文件');
      return;
    }
    setImportLoading(true);
    try {
      const content = await readFileContent(importFile);
      const result = await importExportApi.importData(importDataType, importFormat, content, importMode);
      setImportResult(result as unknown as ImportResult);
    } catch (e: any) {
      message.error(e?.message || '导入失败');
    } finally {
      setImportLoading(false);
    }
  };

  // #12: 差异对比
  const handleDiff = async () => {
    if (!importFile) {
      message.warning('请先上传文件');
      return;
    }
    setDiffLoading(true);
    setDiffData(null);
    try {
      const content = await readFileContent(importFile);
      const result = await importExportApi.diffImport(importDataType === 'all' ? 'specs' : importDataType, importFormat, content);
      setDiffData(result as unknown as ImportDiffResult);
    } catch (e: any) {
      message.error(e?.message || '差异分析失败');
    } finally {
      setDiffLoading(false);
    }
  };

  const readFileContent = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target?.result as string);
      reader.onerror = reject;
      if (file.name.endsWith('.xlsx')) {
        reader.readAsDataURL(file);
      } else {
        reader.readAsText(file);
      }
    });
  };

  const previewList = previewData
    ? (Array.isArray(previewData) ? previewData : (previewData as any).data || [previewData])
    : [];
  const previewColumns = previewList.length > 0
    ? Object.keys(previewList[0]).map((key) => ({
        title: key,
        dataIndex: key,
        key,
        width: 120,
        ellipsis: true,
      }))
    : [];

  return (
    <div>
      <PageHeader
        title="导入导出"
        description="导出数据至 Excel/JSON/CSV 格式，或从文件导入数据"
      />
      <Row gutter={16}>
        <Col xs={24} md={12}>
          <Card title="数据导出">
            <Space direction="vertical" style={{ width: '100%' }} size="middle">
              <div>
                <div style={{ marginBottom: 8 }}>选择导出模块：</div>
                <Checkbox.Group
                  options={MODULE_OPTIONS}
                  value={exportModules}
                  onChange={(v) => setExportModules(v as string[])}
                />
              </div>
              <div>
                <span>格式：</span>
                <Radio.Group value={exportFormat} onChange={(e) => setExportFormat(e.target.value)}>
                  <Radio value="xlsx">Excel</Radio>
                  <Radio value="json">JSON</Radio>
                  <Radio value="csv">CSV</Radio>
                </Radio.Group>
              </div>
              <Button type="primary" icon={<DownloadOutlined />} onClick={handleExport} loading={exportLoading} block>导出</Button>
              <Button icon={<DownloadOutlined />} onClick={handleResourceDemandExport} loading={summaryExportLoading} block>资源与需求汇总</Button>
            </Space>
          </Card>
        </Col>
        <Col xs={24} md={12}>
          <Card title="数据导入">
            <Space direction="vertical" style={{ width: '100%' }} size="middle">
              <Upload beforeUpload={handleFileUpload} showUploadList={!!importFile} maxCount={1} accept=".json,.csv,.xlsx">
                <Button icon={<UploadOutlined />}>选择文件</Button>
              </Upload>
              <div>
                <span>格式：</span>
                <Radio.Group value={importFormat} onChange={(e) => setImportFormat(e.target.value)}>
                  <Radio value="xlsx">Excel</Radio>
                  <Radio value="json">JSON</Radio>
                  <Radio value="csv">CSV</Radio>
                </Radio.Group>
              </div>
              <div>
                <div style={{ fontSize: 12, marginBottom: 4 }}>数据类型：</div>
                <Select
                  size="small"
                  style={{ width: '100%' }}
                  value={importDataType}
                  onChange={setImportDataType}
                  options={[
                    { label: '自动检测', value: 'all' },
                    { label: '规格库', value: 'specs' },
                    { label: '业务', value: 'businesses' },
                    { label: '需求', value: 'requirements' },
                    { label: '供应数据', value: 'supplies' },
                    { label: '资源列表', value: 'resources' },
                    { label: '区域信息', value: 'regions' },
                  ]}
                />
              </div>
              <div>
                <span>模式：</span>
                <Radio.Group value={importMode} onChange={(e) => setImportMode(e.target.value)}>
                  <Radio value="append">追加</Radio>
                  <Radio value="overwrite">覆盖</Radio>
                </Radio.Group>
              </div>
              <Space>
                <Button icon={<EyeOutlined />} onClick={handlePreview} loading={previewLoading} disabled={!importFile}>预览</Button>
                <Button icon={<DiffOutlined />} onClick={handleDiff} loading={diffLoading} disabled={!importFile}>差异对比</Button>
                <Button type="primary" onClick={handleImport} loading={importLoading} disabled={!importFile}>确认导入</Button>
              </Space>
              <Dropdown
                menu={{
                  items: [
                    { key: 'specs', label: '规格库' },
                    { key: 'businesses', label: '业务' },
                    { key: 'requirements', label: '需求' },
                    { key: 'supplies', label: '供应数据' },
                    { key: 'resources', label: '资源列表' },
                    { key: 'regions', label: '区域信息' },
                  ],
                  onClick: ({ key }) => handleDownloadTemplate(key),
                }}
              >
                <Button icon={<FileAddOutlined />} loading={templateLoading}>下载导入模板</Button>
              </Dropdown>
              {importResult && (
                <Result
                  status={importResult.fail_count === 0 ? 'success' : 'warning'}
                  title={`导入完成：成功 ${importResult.success_count} 条，失败 ${importResult.fail_count} 条`}
                  subTitle={importResult.errors.length > 0 ? importResult.errors.slice(0, 5).join('; ') : undefined}
                />
              )}
            </Space>
          </Card>
        </Col>
      </Row>

      {previewData && (
        <Card title="导入预览" style={{ marginTop: 16 }}>
          <Table
            size="small"
            pagination={{ pageSize: 10 }}
            dataSource={previewList}
            columns={previewColumns}
            scroll={{ x: 'max-content' }}
          />
        </Card>
      )}

      {/* #12: 差异对比结果 */}
      {diffData && (
        <Card title="差异对比结果" style={{ marginTop: 16 }}>
          <Row gutter={12} style={{ marginBottom: 16 }}>
            <Col xs={12} sm={6}>
              <Card size="small" style={{ borderColor: '#12B76A' }}>
                <Statistic title="新增" value={diffData.new_count} valueStyle={{ color: '#12B76A', fontSize: 24 }} />
              </Card>
            </Col>
            <Col xs={12} sm={6}>
              <Card size="small" style={{ borderColor: '#F79009' }}>
                <Statistic title="变更" value={diffData.changed_count} valueStyle={{ color: '#F79009', fontSize: 24 }} />
              </Card>
            </Col>
            <Col xs={12} sm={6}>
              <Card size="small" style={{ borderColor: '#5E7CE0' }}>
                <Statistic title="无变化" value={diffData.unchanged_count} valueStyle={{ color: '#5E7CE0', fontSize: 24 }} />
              </Card>
            </Col>
            <Col xs={12} sm={6}>
              <Card size="small">
                <Statistic title="总计" value={diffData.total} valueStyle={{ fontSize: 24 }} />
              </Card>
            </Col>
          </Row>
          {diffData.total > 0 && (
            <Tabs
              size="small"
              items={[
                {
                  key: 'new',
                  label: <span>新增 <Tag color="green">{diffData.new_count}</Tag></span>,
                  children: diffData.new_count > 0 ? (
                    <Table
                      size="small"
                      rowKey={(_, i) => `new-${i}`}
                      dataSource={diffData.new_items}
                      columns={[
                        { title: '名称', dataIndex: 'name', key: 'name', render: (v: string) => v || '-' },
                        { title: '数据', key: 'data', ellipsis: true, render: (_: any, r: any) => r.data ? JSON.stringify(r.data) : '-' },
                      ]}
                      pagination={{ pageSize: 10 }}
                    />
                  ) : <div style={{ color: '#475467', padding: 16, textAlign: 'center' }}>无新增记录</div>,
                },
                {
                  key: 'changed',
                  label: <span>变更 <Tag color="orange">{diffData.changed_count}</Tag></span>,
                  children: diffData.changed_count > 0 ? (
                    <Table
                      size="small"
                      rowKey="name"
                      dataSource={diffData.changed_items}
                      columns={[
                        { title: '名称', dataIndex: 'name', key: 'name' },
                        {
                          title: '变更详情', key: 'changes',
                          render: (_: any, r: any) => (
                            <Space wrap size={[2, 2]}>
                              {Object.entries(r.changes as Record<string, { old: any; new: any }>).map(([field, v]) => (
                                <Tag key={field}>{field}: {String(v.old)} → <span style={{ color: '#5E7CE0' }}>{String(v.new)}</span></Tag>
                              ))}
                            </Space>
                          ),
                        },
                      ]}
                      pagination={{ pageSize: 10 }}
                    />
                  ) : <div style={{ color: '#475467', padding: 16, textAlign: 'center' }}>无变更记录</div>,
                },
                {
                  key: 'unchanged',
                  label: <span>无变化 <Tag color="blue">{diffData.unchanged_count}</Tag></span>,
                  children: diffData.unchanged_count > 0 ? (
                    <Table
                      size="small"
                      rowKey={(_, i) => `unchanged-${i}`}
                      dataSource={diffData.unchanged_items}
                      columns={[
                        { title: '名称', dataIndex: 'name', key: 'name', render: (v: string) => v || '-' },
                      ]}
                      pagination={{ pageSize: 10 }}
                    />
                  ) : <div style={{ color: '#475467', padding: 16, textAlign: 'center' }}>无重复记录</div>,
                },
              ]}
            />
          )}
        </Card>
      )}
    </div>
  );
};

export default ImportExportPage;

/** 区域管理页面 */

import React, { useState, useEffect } from 'react';
import { Table, Button, Modal, Form, Input, Popconfirm, message, Space, Tooltip, Switch, Spin } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, SyncOutlined, SettingOutlined } from '@ant-design/icons';
import { regionApi } from '../../api/regions';
import { syncApi } from '../../api/sync';
import { syncScheduleApi } from '../../api/syncSchedules';
import EmptyGuide from '../../components/EmptyGuide';
import PageHeader from '../../components/PageHeader';
import { useRegion } from '../../contexts/RegionContext';
import { useResizableColumns } from '../../hooks/useResizableColumns';
import { Region, RegionCreate, RegionUpdate, SyncScheduleItem } from '../../types';
import type { ColumnsType } from 'antd/es/table';

const RegionList: React.FC = () => {
  const [regions, setRegions] = useState<Region[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRegion, setEditingRegion] = useState<Region | null>(null);
  const [syncingRegionId, setSyncingRegionId] = useState<number | null>(null);
  const [syncAllLoading, setSyncAllLoading] = useState(false);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [scheduleRegion, setScheduleRegion] = useState<Region | null>(null);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [scheduleForm] = Form.useForm();
  const [form] = Form.useForm();
  const { refreshRegions, setSelectedRegionId, selectedRegionId } = useRegion();

  const fetchRegions = async () => {
    setLoading(true);
    try {
      const data = await regionApi.list();
      setRegions((Array.isArray(data) ? data : []) as unknown as Region[]);
    } catch {
      setRegions([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchRegions(); }, []);

  const handleAdd = () => {
    setEditingRegion(null);
    form.resetFields();
    setModalOpen(true);
  };

  const handleEdit = (record: Region) => {
    setEditingRegion(record);
    form.setFieldsValue(record);
    setModalOpen(true);
  };

  const handleDelete = async (id: number) => {
    await regionApi.delete(id);
    message.success('删除成功');
    if (selectedRegionId === id) setSelectedRegionId(null);
    refreshRegions();
    fetchRegions();
  };

  const handleSubmit = async () => {
    const values = await form.validateFields();
    if (editingRegion) {
      await regionApi.update(editingRegion.id, values as RegionUpdate);
      message.success('更新成功');
    } else {
      await regionApi.create(values as RegionCreate);
      message.success('创建成功');
    }
    setModalOpen(false);
    refreshRegions();
    fetchRegions();
  };

  const handleSyncRegion = async (region: Region) => {
    setSyncingRegionId(region.id);
    try {
      const result = await syncApi.triggerRegion(region.id) as any;
      if (result && result.status === 'success') {
        message.success(`${region.name} 同步完成: ${result.clusters || 0}集群, ${result.node_pools || 0}节点池, ${result.nodes || 0}节点`);
      } else {
        message.success(`${region.name} 同步完成`);
      }
      refreshRegions();
    } catch {
      // 错误已在拦截器中处理
    } finally {
      setSyncingRegionId(null);
    }
  };

  const handleSyncAll = async () => {
    setSyncAllLoading(true);
    try {
      const result = await syncApi.trigger() as any;
      if (result && result.regions !== undefined) {
        message.success(`全部同步完成: ${result.regions}个Region, ${result.clusters}个集群, ${result.node_pools}个节点池, ${result.nodes}个节点`);
      } else {
        message.success('全部同步完成');
      }
      refreshRegions();
      fetchRegions();
    } catch {
      // 错误已在拦截器中处理
    } finally {
      setSyncAllLoading(false);
    }
  };

  const handleOpenSchedule = async (record: Region) => {
    setScheduleRegion(record);
    setScheduleLoading(true);
    try {
      const data = await syncScheduleApi.get(record.id) as unknown as SyncScheduleItem | null;
      scheduleForm.setFieldsValue({
        enabled: data?.enabled ?? false,
        cron_expression: data?.cron_expression || '0 */6 * * *',
      });
    } catch {
      scheduleForm.setFieldsValue({ enabled: false, cron_expression: '0 */6 * * *' });
    } finally {
      setScheduleLoading(false);
    }
    setScheduleModalOpen(true);
  };

  const handleScheduleSubmit = async () => {
    if (!scheduleRegion) return;
    const values = await scheduleForm.validateFields();
    try {
      await syncScheduleApi.upsert(scheduleRegion.id, {
        enabled: values.enabled,
        cron_expression: values.cron_expression,
      });
      message.success('同步设置已保存');
      setScheduleModalOpen(false);
    } catch {
      // 错误已在拦截器中处理
    }
  };

  const handleScheduleDelete = async () => {
    if (!scheduleRegion) return;
    try {
      await syncScheduleApi.delete(scheduleRegion.id);
      message.success('已删除定时同步配置');
      setScheduleModalOpen(false);
    } catch {
      // 错误已在拦截器中处理
    }
  };

  const columns: ColumnsType<Region> = [
    { title: '区域名称', dataIndex: 'name', key: 'name', width: 150 },
    { title: 'Region ID', dataIndex: 'region_id', key: 'region_id', width: 180 },
    { title: '描述', dataIndex: 'description', key: 'description', ellipsis: true },
    { title: '创建时间', dataIndex: 'created_at', key: 'created_at', width: 180, render: (v: string) => v ? new Date(v).toLocaleString() : '-' },
    {
      title: '操作', key: 'action', width: 360, fixed: 'right' as const,
      render: (_, record) => (
        <Space>
          <Tooltip title="从华为云CCE同步该区域资源">
            <Button
              type="link"
              icon={<SyncOutlined spin={syncingRegionId === record.id} />}
              loading={syncingRegionId === record.id}
              onClick={() => handleSyncRegion(record)}
            >
              同步
            </Button>
          </Tooltip>
          <Tooltip title="设置该区域的定时同步计划">
            <Button
              type="link"
              icon={<SettingOutlined />}
              onClick={() => handleOpenSchedule(record)}
            >
              定时同步
            </Button>
          </Tooltip>
          <Button type="link" icon={<EditOutlined />} onClick={() => handleEdit(record)}>编辑</Button>
          <Popconfirm title="确认删除？将级联删除该区域下所有资源" onConfirm={() => handleDelete(record.id)}>
            <Button type="link" danger icon={<DeleteOutlined />}>删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const { columns: resizableColumns, components } = useResizableColumns<Region>(columns);

  return (
    <div>
      <PageHeader
        title="区域管理"
        description="管理华为云CCE区域接入，同步集群和节点池资源"
        extra={
          <Space>
            <Tooltip title="同步所有Region的华为云CCE资源">
              <Button icon={<SyncOutlined spin={syncAllLoading} />} loading={syncAllLoading} onClick={handleSyncAll}>
                全部同步
              </Button>
            </Tooltip>
            <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>添加区域</Button>
          </Space>
        }
      />
      <Table rowKey="id" columns={resizableColumns} components={components} dataSource={regions} loading={loading} scroll={{ x: 'max-content' }}
        locale={{ emptyText: <EmptyGuide description="暂无区域" actionLabel="添加区域" onAction={handleAdd} /> }} />
      <Modal
        title={editingRegion ? '编辑区域' : '添加区域'}
        open={modalOpen}
        onOk={handleSubmit}
        onCancel={() => setModalOpen(false)}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="区域名称" rules={[{ required: true, message: '请输入区域名称' }]}>
            <Input placeholder="如：华北-北京四" />
          </Form.Item>
          <Form.Item name="region_id" label="Region ID" rules={[{ required: true, message: '请输入Region ID' }]}>
            <Input placeholder="如：cn-north-4" />
          </Form.Item>
          <Form.Item name="description" label="描述">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>

      {/* 定时同步设置 Modal */}
      <Modal
        title={`定时同步设置 - ${scheduleRegion?.name || ''}`}
        open={scheduleModalOpen}
        onOk={handleScheduleSubmit}
        onCancel={() => setScheduleModalOpen(false)}
        confirmLoading={scheduleLoading}
        footer={[
          <Button key="delete" danger onClick={handleScheduleDelete}>
            删除配置
          </Button>,
          <Button key="cancel" onClick={() => setScheduleModalOpen(false)}>
            取消
          </Button>,
          <Button key="submit" type="primary" onClick={handleScheduleSubmit}>
            保存
          </Button>,
        ]}
      >
        <Spin spinning={scheduleLoading}>
          <Form form={scheduleForm} layout="vertical">
            <Form.Item name="enabled" label="启用定时同步" valuePropName="checked">
              <Switch />
            </Form.Item>
            <Form.Item
              name="cron_expression"
              label="Cron 表达式"
              rules={[{ required: true, message: '请输入 Cron 表达式' }]}
              help="格式: 分 时 日 月 周。默认 0 */6 * * * 表示每6小时执行一次"
            >
              <Input placeholder="0 */6 * * *" />
            </Form.Item>
          </Form>
          <div style={{ fontSize: 12, color: '#8C8C8C', marginTop: 8 }}>
            <p><b>Cron 表达式参考：</b></p>
            <p>每1小时: <code>0 */1 * * *</code></p>
            <p>每6小时: <code>0 */6 * * *</code></p>
            <p>每天凌晨2点: <code>0 2 * * *</code></p>
            <p>每周一早上8点: <code>0 8 * * 1</code></p>
            <p>每天早8点和晚8点: <code>0 8,20 * * *</code></p>
          </div>
        </Spin>
      </Modal>
    </div>
  );
};

export default RegionList;

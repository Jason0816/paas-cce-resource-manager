import React, { useState, useEffect } from 'react';
import { Table, Button, Select, Popconfirm, message, Space, Tag } from 'antd';
import { UndoOutlined, DeleteOutlined } from '@ant-design/icons';
import { trashApi } from '../../api/trash';
import EmptyGuide from '../../components/EmptyGuide';
import PageHeader from '../../components/PageHeader';
import { TrashItem } from '../../types';
import { useResizableColumns } from '../../hooks/useResizableColumns';
import type { ColumnsType } from 'antd/es/table';

const ENTITY_TYPE_MAP: Record<string, string> = {
  business: '业务',
  sub_process: '子流程',
  requirement: '需求',
};

const TrashPage: React.FC = () => {
  const [items, setItems] = useState<TrashItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [typeFilter, setTypeFilter] = useState<string | undefined>(undefined);

  const fetchItems = async (type?: string) => {
    setLoading(true);
    try {
      const data = await trashApi.list(type);
      setItems((Array.isArray(data) ? data : []) as unknown as TrashItem[]);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchItems(); }, []);

  const handleFilterChange = (value: string | undefined) => {
    setTypeFilter(value);
    fetchItems(value);
  };

  const handleRestore = async (item: TrashItem) => {
    try {
      await trashApi.restore(item.entity_type, item.id);
      message.success('恢复成功');
      fetchItems(typeFilter);
    } catch (e: any) {
      message.error(e?.message || '恢复失败');
    }
  };

  const handlePermanentDelete = async (item: TrashItem) => {
    try {
      await trashApi.permanentDelete(item.entity_type, item.id);
      message.success('永久删除成功');
      fetchItems(typeFilter);
    } catch (e: any) {
      message.error(e?.message || '删除失败');
    }
  };

  const columns: ColumnsType<TrashItem> = [
    {
      title: '实体类型', dataIndex: 'entity_type', key: 'entity_type', width: 100,
      render: (type: string) => <Tag color={type === 'business' ? 'blue' : type === 'sub_process' ? 'green' : 'orange'}>{ENTITY_TYPE_MAP[type] || type}</Tag>,
    },
    { title: '名称', dataIndex: 'name', key: 'name', width: 200 },
    { title: '所属业务', dataIndex: 'parent_name', key: 'parent_name', width: 200, render: (v: string | null) => v || '-' },
    { title: '删除时间', dataIndex: 'deleted_at', key: 'deleted_at', width: 180, render: (v: string) => v ? new Date(v).toLocaleString() : '-' },
    { title: '级联信息', dataIndex: 'cascade_info', key: 'cascade_info', render: (v: string | null) => v || '-' },
    {
      title: '操作', key: 'action', width: 180, fixed: 'right' as const,
      render: (_, record) => (
        <Space>
          <Button type="link" icon={<UndoOutlined />} onClick={() => handleRestore(record)}>恢复</Button>
          <Popconfirm title="永久删除不可恢复，确认？" onConfirm={() => handlePermanentDelete(record)}>
            <Button type="link" danger icon={<DeleteOutlined />}>永久删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const { columns: resizableColumns, components } = useResizableColumns<TrashItem>(columns, 'trash-item-table');

  return (
    <div>
      <PageHeader
        title="回收站"
        description="已删除的业务、子流程和需求，支持恢复或永久删除"
        extra={
          <Select
            style={{ width: 200 }}
            placeholder="筛选实体类型"
            allowClear
            value={typeFilter}
            onChange={handleFilterChange}
            options={[
              { label: '全部', value: undefined },
              { label: '业务', value: 'business' },
              { label: '子流程', value: 'sub_process' },
              { label: '需求', value: 'requirement' },
            ]}
          />
        }
      />
      <Table
        rowKey={(r) => `${r.entity_type}-${r.id}`}
        columns={resizableColumns}
        components={components}
        dataSource={items}
        loading={loading}
        scroll={{ x: 'max-content' }}
        size="small"
        locale={{ emptyText: <EmptyGuide description="回收站为空" /> }}
      />
    </div>
  );
};

export default TrashPage;

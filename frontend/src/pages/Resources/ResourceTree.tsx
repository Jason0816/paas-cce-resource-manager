import React, { useState, useEffect, useCallback } from 'react';
import { Table, Tag, Button, Modal, Space, Checkbox, message, Empty, Spin, Segmented, Card, Collapse, Switch } from 'antd';
import { SettingOutlined, UnorderedListOutlined, ApartmentOutlined, DownOutlined, RightOutlined } from '@ant-design/icons';
import { clusterApi } from '../../api/clusters';
import { nodePoolApi } from '../../api/nodePools';
import { businessApi } from '../../api/businesses';
import { useRegion } from '../../contexts/RegionContext';
import BusinessTagSelect from '../../components/BusinessTagSelect';
import CollapsedTags from '../../components/CollapsedTags';
import RegionGuide from '../../components/RegionGuide';
import PageHeader from '../../components/PageHeader';
import DefaultSpecSelect from '../../components/DefaultSpecSelect';
import { Cluster, NodePool, Business, ClusterWithResources, SpecDetail, TagItem, BusinessViewResponse, BusinessViewGroup, BusinessViewSubProcessGroup, BusinessViewNodePool } from '../../types';
import { useResizableColumns } from '../../hooks/useResizableColumns';
import { useResponsive } from '../../hooks/useResponsive';
import { MobileCard, MobileCardList } from '../../components/MobileCardList';
import type { ColumnsType } from 'antd/es/table';

type ViewMode = 'physical' | 'business';

const ResourceTree: React.FC = () => {
  const { selectedRegionId, regions } = useRegion();
  const [viewMode, setViewMode] = useState<ViewMode>('physical');

  // 物理视图状态
  const [clusters, setClusters] = useState<Cluster[]>([]);
  const [nodePoolsMap, setNodePoolsMap] = useState<Record<number, NodePool[]>>({});
  const [loading, setLoading] = useState(false);

  // 业务视图状态
  const [businessViewData, setBusinessViewData] = useState<BusinessViewResponse | null>(null);
  const [businessViewLoading, setBusinessViewLoading] = useState(false);

  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [tagModalOpen, setTagModalOpen] = useState(false);
  const [editingPool, setEditingPool] = useState<NodePool | null>(null);
  const [selectedTags, setSelectedTags] = useState<TagItem[]>([]);
  const [batchPoolIds, setBatchPoolIds] = useState<number[]>([]);
  const [batchMode, setBatchMode] = useState(false);

  // 显示已删除资源开关
  const [showDeleted, setShowDeleted] = useState(false);
  const isMobile = useResponsive().isMobile;

  // F: 会话保持 - 展开行状态
  const [expandedRowKeys, setExpandedRowKeys] = useState<React.Key[]>(() => {
    try {
      const saved = sessionStorage.getItem(`resource-tree-expanded-${selectedRegionId}`);
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });

  const fetchData = useCallback(async () => {
    if (!selectedRegionId) return;
    setLoading(true);
    try {
      const data = await clusterApi.listResources(selectedRegionId, showDeleted);
      const clusterList = (Array.isArray(data) ? data : []) as unknown as ClusterWithResources[];
      setClusters(clusterList);
      const poolsMap: Record<number, NodePool[]> = {};
      for (const c of clusterList) {
        poolsMap[c.id] = c.node_pools || [];
      }
      setNodePoolsMap(poolsMap);
    } catch {
      setClusters([]);
    } finally {
      setLoading(false);
    }
  }, [selectedRegionId, showDeleted]);

  const fetchBusinessView = useCallback(async () => {
    setBusinessViewLoading(true);
    try {
      const data = await clusterApi.getBusinessView(selectedRegionId || undefined);
      setBusinessViewData(data as unknown as BusinessViewResponse);
    } catch {
      setBusinessViewData(null);
    } finally {
      setBusinessViewLoading(false);
    }
  }, [selectedRegionId]);

  useEffect(() => {
    businessApi.list().then((res: any) => {
      const data = Array.isArray(res) ? res : (res?.data ? (Array.isArray(res.data) ? res.data : []) : []);
      setBusinesses(data as unknown as Business[]);
    }).catch(() => { setBusinesses([]); });
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);
  useEffect(() => {
    if (viewMode === 'business') { fetchBusinessView(); }
  }, [viewMode, fetchBusinessView]);

  const parseTagsFromPool = (pool: NodePool): TagItem[] => {
    if (pool.tag_details && pool.tag_details.length > 0) {
      return pool.tag_details.map((td) => ({ business_id: td.business_id, sub_process_id: td.sub_process_id }));
    }
    return (pool.tags || []).map((tid) => ({ business_id: tid, sub_process_id: null }));
  };

  const getTagDisplayName = (tag: TagItem): string => {
    const biz = businesses.find((b) => b.id === tag.business_id);
    if (!biz) return `${tag.business_id}`;
    if (tag.sub_process_id) {
      const sp = biz.sub_processes?.find((s) => s.id === tag.sub_process_id);
      return sp ? `${biz.name} / ${sp.name}` : biz.name;
    }
    return biz.name;
  };

  /** 切换集群展开（与表格的展开行共用同一份状态，保持会话记忆） */
  const toggleClusterExpanded = (id: React.Key) => {
    setExpandedRowKeys((prev) => {
      const next = prev.includes(id) ? prev.filter((k) => k !== id) : [...prev, id];
      try { sessionStorage.setItem(`resource-tree-expanded-${selectedRegionId}`, JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const handleEditTags = (pool: NodePool) => {
    setEditingPool(pool);
    setSelectedTags(parseTagsFromPool(pool));
    setBatchMode(false);
    setTagModalOpen(true);
  };

  const handleBatchTags = () => {
    if (batchPoolIds.length === 0) {
      message.warning('请先选择节点池');
      return;
    }
    setEditingPool(null);
    setSelectedTags([]);
    setBatchMode(true);
    setTagModalOpen(true);
  };

  const handleSaveTags = async () => {
    if (batchMode) {
      await nodePoolApi.batchTags({ node_pool_ids: batchPoolIds, tags: selectedTags, mode: 'set' });
      message.success('批量设置标签成功');
      setBatchPoolIds([]);
    } else if (editingPool) {
      await nodePoolApi.updateTags(editingPool.id, { tags: selectedTags });
      message.success('标签设置成功');
    }
    setTagModalOpen(false);
    fetchData();
    if (viewMode === 'business') fetchBusinessView();
  };

  const handleDefaultSpecChange = async (poolId: number, newDefaultSpec: string) => {
    try {
      await nodePoolApi.updateDefaultSpec(poolId, newDefaultSpec);
      message.success('默认规格已更新');
      fetchData();
      if (viewMode === 'business') fetchBusinessView();
    } catch {}
  };

  // === 物理视图列定义 ===
  const clusterColumns: ColumnsType<Cluster> = [
    {
      title: '集群名称', dataIndex: 'name', key: 'name', width: 200, ellipsis: true,
      render: (name: string, record: Cluster) => (
        <span>
          <span style={record.is_deleted ? { textDecoration: 'line-through', color: '#98A2B3' } : undefined}>{name}</span>
          {record.is_deleted && <Tag color="error" style={{ marginLeft: 6, fontSize: 11 }}>已删除</Tag>}
        </span>
      ),
    },
    { title: '集群ID', dataIndex: 'cluster_id', key: 'cluster_id', width: 200, ellipsis: true },
    {
      title: '状态', dataIndex: 'status', key: 'status', width: 100,
      render: (s: string, record: Cluster) => record.is_deleted
        ? <Tag color="error">已删除</Tag>
        : <Tag color={s === 'Available' ? 'green' : 'orange'}>{s}</Tag>,
    },
    { title: '创建时间', dataIndex: 'created_at', key: 'created_at', width: 180, render: (v: string) => v ? new Date(v).toLocaleString() : '-' },
  ];

  const poolColumns = (clusterId: number): ColumnsType<NodePool> => [
    {
      title: <Checkbox
        checked={(() => { const pools = nodePoolsMap[clusterId] || []; return pools.length > 0 && pools.every((p) => batchPoolIds.includes(p.id)); })()}
        indeterminate={(() => { const pools = nodePoolsMap[clusterId] || []; const checked = pools.filter((p) => batchPoolIds.includes(p.id)).length; return checked > 0 && checked < pools.length; })()}
        onChange={(e) => {
          const pools = nodePoolsMap[clusterId] || [];
          if (e.target.checked) {
            setBatchPoolIds((prev) => [...new Set([...prev, ...pools.map((p) => p.id)])]);
          } else {
            setBatchPoolIds((prev) => prev.filter((id) => !pools.some((p) => p.id === id)));
          }
        }}
      />,
      key: 'selection', width: 40,
      render: (_, record) => (
        <Checkbox
          checked={batchPoolIds.includes(record.id)}
          onChange={(e) => {
            setBatchPoolIds((prev) =>
              e.target.checked ? [...prev, record.id] : prev.filter((id) => id !== record.id)
            );
          }}
        />
      ),
    },
    {
      title: '节点池名称', dataIndex: 'name', key: 'name', width: 180, ellipsis: true,
      render: (name: string, record: NodePool) => (
        <span>
          <span style={record.is_deleted ? { textDecoration: 'line-through', color: '#98A2B3' } : undefined}>{name}</span>
          {record.is_deleted && <Tag color="error" style={{ marginLeft: 4, fontSize: 11 }}>已删除</Tag>}
        </span>
      ),
    },
    { title: '节点池ID', dataIndex: 'node_pool_id', key: 'node_pool_id', width: 180, ellipsis: true },
    {
      title: '规格', dataIndex: 'specs', key: 'specs', width: 200,
      render: (specs: SpecDetail[], record: NodePool) => {
        const activeSpecs = (specs || []).filter((s) => s.count > 0);
        return (
          <Space direction="vertical" size={2}>
            {activeSpecs.length > 0 ? activeSpecs.map((s) => (
              <Tag key={s.spec} color={s.spec === record.default_spec ? 'blue' : 'default'}>
                {s.spec} ({s.count})
              </Tag>
            )) : <Tag color="blue">{record.spec}</Tag>}
          </Space>
        );
      },
    },
    {
      title: '默认规格', dataIndex: 'default_spec', key: 'default_spec', width: 150,
      render: (defaultSpec: string, record: NodePool) => {
        const currentValue = record.custom_default_spec || defaultSpec || record.spec;
        const poolSpecNames = new Set((record.specs || []).map((s) => s.spec));
        const isInvalid = !!currentValue && !poolSpecNames.has(currentValue);
        return (
          <DefaultSpecSelect
            value={currentValue}
            onChange={(val) => handleDefaultSpecChange(record.id, val || '')}
            isInvalid={isInvalid}
          />
        );
      },
    },
    { title: '当前/期望', key: 'count', width: 100, render: (_, r) => `${r.current_count} / ${r.desired_count}` },
    {
      title: '业务标签', dataIndex: 'tags', key: 'tags', width: 200,
      render: (_: any, record: NodePool) => {
        const tags = parseTagsFromPool(record);
        const tagNames = tags.map((t) => getTagDisplayName(t));
        return (
          <Space wrap>
            <CollapsedTags tags={tagNames} maxDisplay={2} />
            <Button type="link" size="small" icon={<SettingOutlined />} onClick={() => handleEditTags(record)} />
          </Space>
        );
      },
    },
  ];

  // === 业务视图列定义 ===
  const bizViewPoolColumns: ColumnsType<BusinessViewNodePool> = [
    { title: 'Region', dataIndex: 'region_name', key: 'region', width: 100 },
    { title: '集群', dataIndex: 'cluster_name', key: 'cluster', width: 130, ellipsis: true },
    { title: '节点池', dataIndex: 'node_pool_name', key: 'pool', width: 150, ellipsis: true },
    { title: '规格', dataIndex: 'default_spec', key: 'spec', width: 130, render: (s: string) => <Tag color="blue">{s}</Tag> },
    { title: '节点数', dataIndex: 'current_count', key: 'count', width: 80 },
  ];

  const bizGroupColumns: ColumnsType<BusinessViewGroup> = [
    { title: '业务名称', dataIndex: 'business_name', key: 'biz', width: 180, render: (name: string) => <span style={{ fontWeight: 500 }}>{name}</span> },
    {
      title: '节点池数', key: 'pool_count', width: 100,
      render: (_: any, r: BusinessViewGroup) => {
        const spCount = r.sub_processes?.reduce((s, sp) => s + sp.node_pools.length, 0) || 0;
        return (r.node_pools?.length || 0) + spCount;
      },
    },
    {
      title: '总节点数', key: 'total_nodes', width: 100,
      render: (_: any, r: BusinessViewGroup) => {
        const bizNodes = (r.node_pools || []).reduce((s, p) => s + p.current_count, 0);
        const spNodes = (r.sub_processes || []).reduce((s, sp) => s + sp.node_pools.reduce((ss, p) => ss + p.current_count, 0), 0);
        return bizNodes + spNodes;
      },
    },
  ];

  const untaggedColumns: ColumnsType<BusinessViewNodePool> = [
    { title: 'Region', dataIndex: 'region_name', key: 'region', width: 100 },
    { title: '集群', dataIndex: 'cluster_name', key: 'cluster', width: 130, ellipsis: true },
    { title: '节点池', dataIndex: 'node_pool_name', key: 'pool', width: 150, ellipsis: true },
    { title: '规格', dataIndex: 'default_spec', key: 'spec', width: 130, render: (s: string) => <Tag color="orange">{s}</Tag> },
    { title: '节点数', dataIndex: 'current_count', key: 'count', width: 80 },
  ];

  const { columns: resizableClusterColumns, components } = useResizableColumns<Cluster>(clusterColumns, 'resource-cluster-table');
  const { components: poolComponents } = useResizableColumns<NodePool>([], 'resource-node-pool-table');

  /** 节点池卡片 — 窄屏物理视图用 */
  const renderPoolCards = (pools: NodePool[]) => (
    <MobileCardList
      dataSource={pools}
      rowKey={(p) => p.id}
      pageSize={false}
      emptyText="该集群下暂无节点池"
      renderCard={(pool) => {
        const activeSpecs = (pool.specs || []).filter((s) => s.count > 0);
        const currentValue = pool.custom_default_spec || pool.default_spec || pool.spec;
        const poolSpecNames = new Set((pool.specs || []).map((s) => s.spec));
        const isInvalid = !!currentValue && !poolSpecNames.has(currentValue);
        const tagNames = parseTagsFromPool(pool).map((t) => getTagDisplayName(t));
        return (
          <MobileCard
            title={(
              <span style={pool.is_deleted ? { textDecoration: 'line-through', color: '#98A2B3' } : undefined}>
                {pool.name}
              </span>
            )}
            tags={(
              <Space size={4}>
                {pool.is_deleted && <Tag color="error" style={{ fontSize: 11 }}>已删除</Tag>}
                <Checkbox
                  checked={batchPoolIds.includes(pool.id)}
                  onChange={(e) => {
                    setBatchPoolIds((prev) => (e.target.checked ? [...prev, pool.id] : prev.filter((id) => id !== pool.id)));
                  }}
                >
                  <span style={{ fontSize: 11 }}>批量</span>
                </Checkbox>
              </Space>
            )}
            fields={[
              { label: '节点池ID', value: pool.node_pool_id, wide: true },
              {
                label: '规格',
                wide: true,
                value: activeSpecs.length > 0
                  ? (
                    <Space wrap size={[2, 2]}>
                      {activeSpecs.map((s) => (
                        <Tag key={s.spec} color={s.spec === pool.default_spec ? 'blue' : 'default'}>{s.spec} ({s.count})</Tag>
                      ))}
                    </Space>
                  )
                  : <Tag color="blue">{pool.spec}</Tag>,
              },
              {
                label: '默认规格',
                wide: true,
                value: (
                  <DefaultSpecSelect
                    value={currentValue}
                    onChange={(val) => handleDefaultSpecChange(pool.id, val || '')}
                    isInvalid={isInvalid}
                  />
                ),
              },
              { label: '当前/期望', value: `${pool.current_count} / ${pool.desired_count}` },
              {
                label: '业务标签',
                value: tagNames.length > 0 ? <CollapsedTags tags={tagNames} maxDisplay={3} /> : '-',
              },
            ]}
            actions={(
              <Button type="link" size="small" icon={<SettingOutlined />} onClick={() => handleEditTags(pool)}>
                设置标签
              </Button>
            )}
          />
        );
      }}
    />
  );

  /** 集群卡片 — 窄屏物理视图用（展开后是节点池卡片） */
  const renderClusterCards = () => (
    <MobileCardList
      dataSource={clusters}
      rowKey={(c) => c.id}
      pageSize={10}
      emptyText="暂无集群数据"
      renderCard={(cluster) => {
        const pools = nodePoolsMap[cluster.id] || [];
        const expanded = expandedRowKeys.includes(cluster.id);
        return (
          <MobileCard
            title={(
              <span style={cluster.is_deleted ? { textDecoration: 'line-through', color: '#98A2B3' } : undefined}>
                {cluster.name}
              </span>
            )}
            tags={cluster.is_deleted
              ? <Tag color="error">已删除</Tag>
              : <Tag color={cluster.status === 'Available' ? 'green' : 'orange'}>{cluster.status}</Tag>}
            fields={[
              { label: '集群ID', value: cluster.cluster_id, wide: true },
              { label: '创建时间', value: cluster.created_at ? new Date(cluster.created_at).toLocaleString() : '-', wide: true },
              { label: '节点池', value: `${pools.length} 个` },
            ]}
            actions={(
              <Button
                type="link"
                size="small"
                icon={expanded ? <DownOutlined /> : <RightOutlined />}
                onClick={() => toggleClusterExpanded(cluster.id)}
              >
                {expanded ? '收起节点池' : '查看节点池'}
              </Button>
            )}
          >
            {expanded && <div className="mobile-card-detail">{renderPoolCards(pools)}</div>}
          </MobileCard>
        );
      }}
    />
  );

  /** 业务视图里的节点池卡片（业务级 / 子流程级共用） */
  const renderBizPoolCards = (pools: BusinessViewNodePool[], emptyText = '暂无节点池') => (
    <MobileCardList
      dataSource={pools}
      rowKey={(p) => p.node_pool_id}
      pageSize={false}
      emptyText={emptyText}
      renderCard={(p) => (
        <MobileCard
          title={p.node_pool_name}
          subtitle={`${p.region_name} / ${p.cluster_name}`}
          fields={[
            { label: '规格', value: <Tag color="blue">{p.default_spec}</Tag> },
            { label: '节点数', value: p.current_count },
          ]}
        />
      )}
    />
  );

  // === 渲染物理视图 ===
  const renderPhysicalView = () => (
    <Spin spinning={loading}>
      {isMobile ? renderClusterCards() : (
        <Table
          rowKey="id"
          columns={resizableClusterColumns}
          components={components}
          dataSource={clusters}
          scroll={{ x: 'max-content' }}
          expandable={{
            expandedRowKeys,
            onExpandedRowsChange: (keys) => {
              const keyArr = [...keys];
              setExpandedRowKeys(keyArr);
              try { sessionStorage.setItem(`resource-tree-expanded-${selectedRegionId}`, JSON.stringify(keyArr)); } catch {}
            },
            expandedRowRender: (cluster) => (
              <Table
                rowKey="id"
                columns={poolColumns(cluster.id)}
                components={poolComponents}
                dataSource={nodePoolsMap[cluster.id] || []}
                pagination={false}
                size="small"
                scroll={{ x: 'max-content' }}
              />
            ),
          }}
        />
      )}
    </Spin>
  );

  // === 渲染业务视图 ===
  const renderBusinessView = () => {
    if (businessViewLoading) return <Spin spinning><div style={{ height: 200 }} /></Spin>;
    if (!businessViewData) return <Empty description="暂无业务视图数据" />;

    const { business_groups, untagged_node_pools } = businessViewData;

    return (
      <div>
        {business_groups.length === 0 && untagged_node_pools.length === 0 ? (
          <Empty description="暂无已打标签的节点池" />
        ) : (
          <>
            {business_groups.length > 0 && (
              <Card size="small" title={`已关联业务（${business_groups.length}）`} style={{ marginBottom: 12 }}>
                {isMobile ? (
                  <MobileCardList
                    dataSource={business_groups}
                    rowKey={(b) => b.business_id}
                    pageSize={10}
                    emptyText="暂无已关联业务的节点池"
                    renderCard={(biz) => {
                      const spPoolCount = (biz.sub_processes || []).reduce((s, sp) => s + sp.node_pools.length, 0);
                      const bizNodes = (biz.node_pools || []).reduce((s, p) => s + p.current_count, 0);
                      const spNodes = (biz.sub_processes || []).reduce((s, sp) => s + sp.node_pools.reduce((ss, p) => ss + p.current_count, 0), 0);
                      return (
                        <MobileCard
                          title={biz.business_name}
                          fields={[
                            { label: '节点池数', value: (biz.node_pools?.length || 0) + spPoolCount },
                            { label: '总节点数', value: bizNodes + spNodes },
                          ]}
                        >
                          {biz.node_pools && biz.node_pools.length > 0 && (
                            <div className="mobile-card-detail">
                              <div className="mobile-detail-title">业务级标签</div>
                              {renderBizPoolCards(biz.node_pools)}
                            </div>
                          )}
                          {biz.sub_processes && biz.sub_processes.length > 0 && biz.sub_processes.map((sp) => (
                            <div key={sp.sub_process_id} className="mobile-card-detail">
                              <div className="mobile-detail-title" style={{ color: '#5E7CE0' }}>子流程：{sp.sub_process_name}</div>
                              {renderBizPoolCards(sp.node_pools)}
                            </div>
                          ))}
                        </MobileCard>
                      );
                    }}
                  />
                ) : (
                  <Table
                    rowKey="business_id"
                    columns={bizGroupColumns}
                    dataSource={business_groups}
                    pagination={false}
                    size="small"
                    expandable={{
                      expandedRowRender: (biz) => (
                        <div style={{ paddingLeft: 24 }}>
                          {/* 业务级标签节点池 */}
                          {biz.node_pools && biz.node_pools.length > 0 && (
                            <div style={{ marginBottom: 8 }}>
                              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4, color: '#475467' }}>业务级标签</div>
                              <Table
                                rowKey="node_pool_id"
                                columns={bizViewPoolColumns}
                                dataSource={biz.node_pools}
                                pagination={false}
                                size="small"
                                scroll={{ x: 'max-content' }}
                              />
                            </div>
                          )}
                          {/* 子流程级标签节点池 */}
                          {biz.sub_processes && biz.sub_processes.length > 0 && biz.sub_processes.map((sp) => (
                            <div key={sp.sub_process_id} style={{ marginBottom: 8 }}>
                              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4, color: '#5E7CE0' }}>
                                子流程：{sp.sub_process_name}
                              </div>
                              <Table
                                rowKey="node_pool_id"
                                columns={bizViewPoolColumns}
                                dataSource={sp.node_pools}
                                pagination={false}
                                size="small"
                                scroll={{ x: 'max-content' }}
                              />
                            </div>
                          ))}
                        </div>
                      ),
                    }}
                  />
                )}
              </Card>
            )}

            {untagged_node_pools.length > 0 && (
              <Collapse
                ghost
                style={{ marginTop: 12 }}
                items={[{
                  key: 'untagged',
                  label: <span style={{ color: '#F79009' }}>未打标签节点池（{untagged_node_pools.length}）</span>,
                  children: isMobile ? (
                    renderBizPoolCards(untagged_node_pools, '暂无未打标签节点池')
                  ) : (
                    <Table
                      rowKey="node_pool_id"
                      columns={untaggedColumns}
                      dataSource={untagged_node_pools}
                      pagination={false}
                      size="small"
                      scroll={{ x: 'max-content' }}
                    />
                  ),
                }]}
              />
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <RegionGuide selectedRegionId={selectedRegionId}>
      <div>
        <PageHeader
          title="资源列表"
          description={regions.find((r) => r.id === selectedRegionId)?.name
            ? `当前区域：${regions.find((r) => r.id === selectedRegionId)?.name}`
            : '请从顶部选择区域'}
          tabs={[
            { key: 'physical', label: '物理视图' },
            { key: 'business', label: '业务视图' },
          ]}
          activeTab={viewMode}
          onTabChange={(val) => { setViewMode(val as ViewMode); setBatchPoolIds([]); }}
          extra={
            <Space>
              <span style={{ fontSize: 12, color: '#475467' }}>显示已删除</span>
              <Switch size="small" checked={showDeleted} onChange={(v) => { setShowDeleted(v); setBatchPoolIds([]); }} />
              {batchPoolIds.length > 0 && <span>已选 {batchPoolIds.length} 个节点池</span>}
              <Button type="primary" onClick={handleBatchTags} disabled={batchPoolIds.length === 0}>批量设置标签</Button>
            </Space>
          }
        />

        {viewMode === 'physical' ? renderPhysicalView() : renderBusinessView()}

        <Modal
          title={batchMode ? '批量设置标签' : `设置标签 - ${editingPool?.name || ''}`}
          open={tagModalOpen}
          onOk={handleSaveTags}
          onCancel={() => setTagModalOpen(false)}
        >
          <BusinessTagSelect value={selectedTags} onChange={setSelectedTags} businesses={businesses} />
        </Modal>
      </div>
    </RegionGuide>
  );
};

export default ResourceTree;

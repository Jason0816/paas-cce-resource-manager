import React, { useState } from 'react';
import { Tree, message, Spin, Tooltip } from 'antd';
import { ApartmentOutlined, ToolOutlined, WarningFilled } from '@ant-design/icons';
import type { TreeProps } from 'antd';
import { Business, SubProcess, ReorderItem } from '../types';
import { businessApi } from '../api/businesses';

interface TreeNodeData {
  key: string;
  title: React.ReactNode;
  icon: React.ReactNode;
  children?: TreeNodeData[];
  isLeaf?: boolean;
}

interface SubProcessTreeProps {
  businesses: Business[];
  selectedKey: string | null;
  onSelect: (key: string, type: 'business' | 'sub_process', id: number) => void;
  onAddSubProcess?: (businessId: number) => void;
  onEditSubProcess?: (sp: SubProcess) => void;
  onDeleteSubProcess?: (sp: SubProcess) => void;
  onReorder?: () => void;
  /** 有需求但无标签关联的子流程ID集合（#7 反向查找） */
  orphanSubProcessIds?: Set<number>;
  /** 未填写需求的子流程ID集合 */
  noReqSubProcessIds?: Set<number>;
}

const SubProcessTree: React.FC<SubProcessTreeProps> = ({
  businesses,
  selectedKey,
  onSelect,
  onAddSubProcess,
  onEditSubProcess,
  onDeleteSubProcess,
  onReorder,
  orphanSubProcessIds,
  noReqSubProcessIds,
}) => {
  const [dropLoading, setDropLoading] = useState(false);

  const buildTreeData = (): TreeNodeData[] => {
    return businesses.map((biz) => {
      const bizKey = `business-${biz.id}`;
      const children: TreeNodeData[] = (biz.sub_processes || []).map((sp) => {
        const spKey = `subprocess-${sp.id}`;
        const isOrphan = orphanSubProcessIds?.has(sp.id);
        const noReq = noReqSubProcessIds?.has(sp.id);
        return {
          key: spKey,
          title: (
            <span>
              {sp.name}
              {isOrphan && (
                <Tooltip title="该子流程有需求但无关联节点池标签">
                  <WarningFilled style={{ color: '#F79009', marginLeft: 6, fontSize: 12 }} />
                </Tooltip>
              )}
              {noReq && (
                <Tooltip title="该子流程未填写需求">
                  <WarningFilled style={{ color: '#98A2B3', marginLeft: 6, fontSize: 12 }} />
                </Tooltip>
              )}
            </span>
          ),
          icon: <ToolOutlined />,
          isLeaf: true,
        };
      });

      return {
        key: bizKey,
        title: <span style={{ fontWeight: 500 }}>{biz.name}</span>,
        icon: <ApartmentOutlined />,
        children,
      };
    });
  };

  const handleSelect: TreeProps['onSelect'] = (keys) => {
    if (keys.length === 0) return;
    const key = keys[0] as string;
    if (key.startsWith('business-')) {
      const id = parseInt(key.replace('business-', ''));
      onSelect(key, 'business', id);
    } else if (key.startsWith('subprocess-')) {
      const id = parseInt(key.replace('subprocess-', ''));
      onSelect(key, 'sub_process', id);
    }
  };

  const handleRightClick = ({ node }: { node: any }) => {
    const key = node.key as string;
    if (key.startsWith('business-') && onAddSubProcess) {
      const bizId = parseInt(key.replace('business-', ''));
      onAddSubProcess(bizId);
    } else if (key.startsWith('subprocess-')) {
      const spId = parseInt(key.replace('subprocess-', ''));
      for (const biz of businesses) {
        const sp = biz.sub_processes?.find((s) => s.id === spId);
        if (sp) {
          onEditSubProcess?.(sp);
          break;
        }
      }
    }
  };

  const allowDrop = ({ dragNode, dropNode, dropPosition }: { dragNode: any; dropNode: any; dropPosition: number }) => {
    const dragKey = dragNode.key as string;
    const dropKey = dropNode.key as string;
    if (dragKey.startsWith('business-')) {
      if (dropKey.startsWith('business-') && dropPosition === 0) {
        return false;
      }
      if (dropKey.startsWith('subprocess-')) {
        return false;
      }
    }
    return true;
  };

  const handleDrop = async (info: any) => {
    const dragKey = info.dragNode.key as string;
    const dropKey = info.node.key as string;
    const dropToGap = info.dropToGap as boolean;

    const isDragBusiness = dragKey.startsWith('business-');
    const isDropBusiness = dropKey.startsWith('business-');
    const dragId = isDragBusiness
      ? parseInt(dragKey.replace('business-', ''))
      : parseInt(dragKey.replace('subprocess-', ''));
    const dropId = isDropBusiness
      ? parseInt(dropKey.replace('business-', ''))
      : parseInt(dropKey.replace('subprocess-', ''));

    const dropPosArr = info.node.pos.split('-');
    const relativeDropPos = info.dropPosition - Number(dropPosArr[dropPosArr.length - 1]);

    let reorderItems: ReorderItem[] = [];

    if (isDragBusiness && isDropBusiness && dropToGap) {
      const reordered = businesses.filter((b) => b.id !== dragId);
      const dropIdx = reordered.findIndex((b) => b.id === dropId);
      const insertIdx = relativeDropPos === -1 ? dropIdx : dropIdx + 1;
      const dragBiz = businesses.find((b) => b.id === dragId)!;
      reordered.splice(insertIdx, 0, dragBiz);
      reorderItems = reordered.map((b, i) => ({
        id: b.id,
        type: 'business' as const,
        parent_id: null,
        sort_order: i,
      }));
    } else if (!isDragBusiness) {
      const sourceBiz = businesses.find((b) => b.sub_processes?.some((s) => s.id === dragId));
      if (!sourceBiz) return;
      const dragSp = sourceBiz.sub_processes!.find((s) => s.id === dragId)!;

      if (isDropBusiness && !dropToGap) {
        const targetBizId = dropId;
        const isSameParent = sourceBiz.id === targetBizId;
        if (isSameParent) return;

        const targetBiz = businesses.find((b) => b.id === targetBizId)!;
        const targetSps = [...targetBiz.sub_processes!, dragSp];
        const sourceSps = sourceBiz.sub_processes!.filter((s) => s.id !== dragId);

        reorderItems = [
          ...sourceSps.map((s, i) => ({
            id: s.id,
            type: 'sub_process' as const,
            parent_id: sourceBiz.id,
            sort_order: i,
          })),
          ...targetSps.map((s, i) => ({
            id: s.id,
            type: 'sub_process' as const,
            parent_id: targetBizId,
            sort_order: i,
          })),
        ];
      } else if (!isDropBusiness && dropToGap) {
        const targetBiz = businesses.find((b) => b.sub_processes?.some((s) => s.id === dropId));
        if (!targetBiz) return;
        const isSameParent = sourceBiz.id === targetBiz.id;

        let targetSps = isSameParent
          ? [...targetBiz.sub_processes!.filter((s) => s.id !== dragId)]
          : [...targetBiz.sub_processes!];

        const dropIdx = targetSps.findIndex((s) => s.id === dropId);
        const insertIdx = relativeDropPos === -1 ? dropIdx : dropIdx + 1;
        targetSps.splice(insertIdx, 0, dragSp);

        reorderItems = targetSps.map((s, i) => ({
          id: s.id,
          type: 'sub_process' as const,
          parent_id: targetBiz.id,
          sort_order: i,
        }));

        if (!isSameParent) {
          const sourceSps = sourceBiz.sub_processes!.filter((s) => s.id !== dragId);
          reorderItems = [
            ...sourceSps.map((s, i) => ({
              id: s.id,
              type: 'sub_process' as const,
              parent_id: sourceBiz.id,
              sort_order: i,
            })),
            ...reorderItems,
          ];
        }
      }
    }

    if (reorderItems.length === 0) return;

    setDropLoading(true);
    try {
      await businessApi.reorder(reorderItems);
      message.success('排序已更新');
      onReorder?.();
    } catch {
      message.error('排序更新失败');
    } finally {
      setDropLoading(false);
    }
  };

  return (
    <Spin spinning={dropLoading} size="small">
      <Tree
        treeData={buildTreeData()}
        selectedKeys={selectedKey ? [selectedKey] : []}
        onSelect={handleSelect}
        defaultExpandAll
        showIcon
        draggable
        allowDrop={allowDrop}
        onDrop={handleDrop}
        style={{ padding: '8px 0' }}
        onRightClick={handleRightClick}
      />
    </Spin>
  );
};

export default SubProcessTree;

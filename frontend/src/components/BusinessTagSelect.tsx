/** 业务标签多选框 - 支持子流程级联选择 */

import React from 'react';
import { Tag, Space } from 'antd';
import { TagItem, Business } from '../types';
import BusinessSubProcessCascader from './BusinessSubProcessCascader';

interface BusinessTagSelectProps {
  value?: TagItem[];
  onChange?: (tags: TagItem[]) => void;
  businesses: Business[];
}

const BusinessTagSelect: React.FC<BusinessTagSelectProps> = ({ value = [], onChange, businesses }) => {
  const getDisplayName = (tag: TagItem): string => {
    const biz = businesses.find((b) => b.id === tag.business_id);
    if (!biz) return `${tag.business_id}`;
    if (tag.sub_process_id) {
      const sp = biz.sub_processes?.find((s) => s.id === tag.sub_process_id);
      return sp ? `${biz.name} / ${sp.name}` : biz.name;
    }
    return biz.name;
  };

  const handleRemove = (tag: TagItem) => {
    onChange?.(value.filter((t) => !(t.business_id === tag.business_id && t.sub_process_id === tag.sub_process_id)));
  };

  const handleCascaderChange = (tag: TagItem | null) => {
    if (!tag) return;
    const exists = value.some(
      (t) => t.business_id === tag.business_id && t.sub_process_id === tag.sub_process_id
    );
    if (!exists) {
      onChange?.([...value, tag]);
    }
  };

  return (
    <div>
      <Space wrap style={{ marginBottom: 4 }}>
        {value.map((tag, idx) => (
          <Tag
            key={`${tag.business_id}-${tag.sub_process_id}-${idx}`}
            closable
            onClose={() => handleRemove(tag)}
          >
            {getDisplayName(tag)}
          </Tag>
        ))}
      </Space>
      <BusinessSubProcessCascader
        onChange={handleCascaderChange}
        placeholder="选择业务 / 子流程添加标签"
      />
    </div>
  );
};

export default BusinessTagSelect;

/** 全局Region选择器 */

import React from 'react';
import { Select, Empty, Spin } from 'antd';
import { useRegion } from '../contexts/RegionContext';

interface RegionSelectorProps {
  /** 窄屏模式：限宽 + 只显示区域名，避免撑爆 Header */
  compact?: boolean;
}

const RegionSelector: React.FC<RegionSelectorProps> = ({ compact = false }) => {
  const { regions, selectedRegionId, setSelectedRegionId, loading } = useRegion();

  if (loading) return <Spin size="small" />;

  if (regions.length === 0) {
    return <Empty description="请先添加区域" image={Empty.PRESENTED_IMAGE_SIMPLE} />;
  }

  return (
    <Select
      value={selectedRegionId}
      onChange={setSelectedRegionId}
      style={compact ? { width: '100%' } : { minWidth: 200 }}
      placeholder="选择区域"
      options={regions.map((r) => ({
        label: compact ? r.name : `${r.name} (${r.region_id})`,
        value: r.id,
      }))}
      allowClear
    />
  );
};

export default RegionSelector;

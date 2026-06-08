/** 全局Region选择器 */

import React from 'react';
import { Select, Empty, Spin } from 'antd';
import { useRegion } from '../contexts/RegionContext';

const RegionSelector: React.FC = () => {
  const { regions, selectedRegionId, setSelectedRegionId, loading } = useRegion();

  if (loading) return <Spin size="small" />;

  if (regions.length === 0) {
    return <Empty description="请先添加区域" image={Empty.PRESENTED_IMAGE_SIMPLE} />;
  }

  return (
    <Select
      value={selectedRegionId}
      onChange={setSelectedRegionId}
      style={{ minWidth: 200 }}
      placeholder="选择区域"
      options={regions.map((r) => ({ label: `${r.name} (${r.region_id})`, value: r.id }))}
      allowClear
    />
  );
};

export default RegionSelector;

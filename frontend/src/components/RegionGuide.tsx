import React from 'react';
import { Empty } from 'antd';

interface RegionGuideProps {
  selectedRegionId: number | null;
  message?: string;
  children: React.ReactNode;
}

const RegionGuide: React.FC<RegionGuideProps> = ({ selectedRegionId, message = '请先选择区域', children }) => {
  if (selectedRegionId === null) {
    return <Empty description={message} />;
  }
  return <>{children}</>;
};

export default RegionGuide;

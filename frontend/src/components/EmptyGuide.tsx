/** 统一的空状态引导组件 */

import React from 'react';
import { Empty, Button } from 'antd';
import type { EmptyProps } from 'antd';

interface EmptyGuideProps {
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  image?: EmptyProps['image'];
}

const EmptyGuide: React.FC<EmptyGuideProps> = ({
  description = '暂无数据',
  actionLabel,
  onAction,
  image = Empty.PRESENTED_IMAGE_SIMPLE,
}) => {
  return (
    <Empty
      description={description}
      image={image}
      style={{ padding: '60px 0' }}
    >
      {actionLabel && onAction && (
        <Button type="primary" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </Empty>
  );
};

export default EmptyGuide;

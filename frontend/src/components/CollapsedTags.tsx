import React from 'react';
import { Tag, Popover } from 'antd';

interface CollapsedTagsProps {
  tags: string[];
  maxDisplay?: number;
}

const CollapsedTags: React.FC<CollapsedTagsProps> = ({ tags, maxDisplay = 2 }) => {
  if (tags.length <= maxDisplay) {
    return (
      <>
        {tags.map((t, i) => (
          <Tag key={i}>{t}</Tag>
        ))}
      </>
    );
  }

  const displayTags = tags.slice(0, maxDisplay);
  const remainingCount = tags.length - maxDisplay;

  return (
    <>
      {displayTags.map((t, i) => (
        <Tag key={i}>{t}</Tag>
      ))}
      <Popover
        content={
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, maxWidth: 300 }}>
            {tags.map((t, i) => (
              <Tag key={i}>{t}</Tag>
            ))}
          </div>
        }
        trigger="hover"
      >
        <Tag style={{ cursor: 'pointer' }}>+{remainingCount}</Tag>
      </Popover>
    </>
  );
};

export default CollapsedTags;

import React, { useRef, useEffect, useState } from 'react';

interface ResizableTitleProps {
  onResize?: (e: React.MouseEvent, data: { size: { width: number } }) => void;
  width: number;
  [key: string]: any;
}

const ResizableTitle: React.FC<ResizableTitleProps> = (props) => {
  const { onResize, width, ...restProps } = props;
  const [dragging, setDragging] = useState(false);
  const startXRef = useRef(0);
  const startWidthRef = useRef(0);

  useEffect(() => {
    if (!dragging || !onResize) return;

    const onMouseMove = (e: MouseEvent) => {
      const diff = e.clientX - startXRef.current;
      const newWidth = Math.max(50, startWidthRef.current + diff);
      onResize(e as any, { size: { width: newWidth } });
    };

    const onMouseUp = () => setDragging(false);

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
    return () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };
  }, [dragging, onResize]);

  const onHandleMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    startXRef.current = e.clientX;
    startWidthRef.current = width;
    setDragging(true);
  };

  return (
    <th {...restProps} style={{ ...restProps.style, position: 'relative', userSelect: dragging ? 'none' : undefined }}>
      {restProps.children}
      {onResize && (
        <div
          onMouseDown={onHandleMouseDown}
          style={{
            position: 'absolute',
            right: 0,
            top: 0,
            bottom: 0,
            width: 8,
            cursor: 'col-resize',
            zIndex: 1,
          }}
        />
      )}
    </th>
  );
};

export default ResizableTitle;

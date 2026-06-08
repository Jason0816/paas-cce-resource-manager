import { useState, useEffect, useCallback, useRef } from 'react';

const STORAGE_KEY = 'biz-tree-width';
const DEFAULT_WIDTH = 300;
const MIN_WIDTH = 280;

export function useTreeWidth() {
  const [treeWidth, setTreeWidth] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = parseInt(saved, 10);
        if (!isNaN(parsed) && parsed >= MIN_WIDTH) return parsed;
      }
    } catch {}
    return DEFAULT_WIDTH;
  });
  const draggingRef = useRef(false);

  const startDrag = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    draggingRef.current = true;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';

    const startX = e.clientX;
    const startWidth = treeWidth;

    const onMouseMove = (ev: MouseEvent) => {
      if (!draggingRef.current) return;
      const delta = ev.clientX - startX;
      const newWidth = Math.max(MIN_WIDTH, startWidth + delta);
      setTreeWidth(newWidth);
    };

    const onMouseUp = () => {
      draggingRef.current = false;
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }, [treeWidth]);

  useEffect(() => {
    if (!draggingRef.current) {
      try {
        localStorage.setItem(STORAGE_KEY, String(treeWidth));
      } catch {}
    }
  }, [treeWidth]);

  return { treeWidth, startDrag };
}

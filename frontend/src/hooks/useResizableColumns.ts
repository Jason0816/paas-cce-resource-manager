import { useState, useCallback, useRef } from 'react';
import type { ColumnsType } from 'antd/es/table';
import ResizableTitle from '../components/ResizableTitle';

export const resizableComponents = { header: { cell: ResizableTitle } };

export function useResizableColumns<T = any>(defaultColumns: ColumnsType<T>, storageKey?: string) {
  const [widths, setWidths] = useState<Record<string, number>>(() => {
    const w: Record<string, number> = {};
    for (const col of defaultColumns) {
      if (col.key && col.width && typeof col.width === 'number') {
        w[col.key as string] = col.width;
      }
    }
    if (storageKey) {
      try {
        const saved = localStorage.getItem(`table-col-width:${storageKey}`);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (typeof parsed === 'object' && parsed !== null) {
            for (const [k, v] of Object.entries(parsed)) {
              if (typeof v === 'number' && v > 0) {
                w[k] = v;
              }
            }
          }
        }
      } catch {
        try { localStorage.removeItem(`table-col-width:${storageKey}`); } catch {}
      }
    }
    return w;
  });

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleResize = useCallback((key: string) => {
    return (_: any, data: { size: { width: number } }) => {
      setWidths((prev) => {
        const next = { ...prev, [key]: data.size.width };
        if (storageKey) {
          if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = setTimeout(() => {
            try {
              localStorage.setItem(`table-col-width:${storageKey}`, JSON.stringify(next));
            } catch {}
          }, 200);
        }
        return next;
      });
    };
  }, [storageKey]);

  const mergedColumns = defaultColumns.map((col) => {
    const key = col.key as string;
    const w = widths[key] ?? col.width;
    return {
      ...col,
      width: w,
      onHeaderCell: () => ({
        width: w,
        onResize: w ? handleResize(key) : undefined,
      }),
    };
  });

  return { columns: mergedColumns, components: resizableComponents };
}

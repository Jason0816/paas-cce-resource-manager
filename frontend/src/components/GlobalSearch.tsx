import React, { useState, useRef, useCallback } from 'react';
import { AutoComplete, Empty } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { searchApi } from '../api/search';
import { SearchGroup } from '../types';

interface GlobalSearchProps {
  /** 输入框宽度，窄屏下传 '100%' */
  width?: number | string;
}

const GlobalSearch: React.FC<GlobalSearchProps> = ({ width = 260 }) => {
  const navigate = useNavigate();
  const [options, setOptions] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleSearch = useCallback((keyword: string) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (!keyword.trim()) {
      setOptions([]);
      return;
    }
    timerRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const data = await searchApi.globalSearch(keyword.trim());
        const groups = (Array.isArray(data) ? data : []) as unknown as SearchGroup[];
        if (groups.length === 0) {
          setOptions([{ value: '', label: <Empty description="无搜索结果" image={Empty.PRESENTED_IMAGE_SIMPLE} />, disabled: true }]);
        } else {
          setOptions(
            groups.map((g) => ({
              label: g.label,
              options: g.items.map((item) => ({
                value: item.route,
                label: item.name,
              })),
            }))
          );
        }
      } catch {
        setOptions([]);
      } finally {
        setLoading(false);
      }
    }, 300);
  }, []);

  const handleSelect = useCallback((route: string) => {
    if (route) navigate(route);
    setOptions([]);
  }, [navigate]);

  return (
    <AutoComplete
      style={{ width }}
      options={options}
      onSearch={handleSearch}
      onSelect={handleSelect}
      placeholder="全局搜索..."
      suffixIcon={<SearchOutlined />}
      notFoundContent={loading ? '搜索中...' : null}
      allowClear
    />
  );
};

export default GlobalSearch;

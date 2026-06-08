/** 全局Region状态管理 */

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { Region } from '../types';
import { regionApi } from '../api/regions';
import { cachedRequest, invalidateCache } from '../utils/requestCache';

interface RegionContextType {
  regions: Region[];
  selectedRegionId: number | null;
  setSelectedRegionId: (id: number | null) => void;
  refreshRegions: () => void;
  loading: boolean;
}

const RegionContext = createContext<RegionContextType>({
  regions: [],
  selectedRegionId: null,
  setSelectedRegionId: () => {},
  refreshRegions: () => {},
  loading: false,
});

const REGION_CACHE_KEY = 'cache:region-list';

export const RegionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [regions, setRegions] = useState<Region[]>([]);
  const [selectedRegionId, setSelectedRegionId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const initializedRef = useRef(false);

  const refreshRegions = useCallback(async () => {
    setLoading(true);
    try {
      // #9: 使用缓存+去重，Region列表低频变更，TTL=5分钟
      const data = await cachedRequest(REGION_CACHE_KEY, () => regionApi.list(), 5 * 60 * 1000);
      const regionList = (Array.isArray(data) ? data : []) as unknown as Region[];
      setRegions(regionList);
      // 首次加载时自动选中第一个Region
      if (!initializedRef.current && regionList.length > 0) {
        setSelectedRegionId(regionList[0].id);
        initializedRef.current = true;
      }
    } catch {
      // 错误已在拦截器中处理，设置空列表防止崩溃
      setRegions([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshRegions();
  }, [refreshRegions]);

  // 强制刷新时清除缓存
  const forceRefresh = useCallback(async () => {
    invalidateCache(REGION_CACHE_KEY);
    await refreshRegions();
  }, [refreshRegions]);

  return (
    <RegionContext.Provider value={{ regions, selectedRegionId, setSelectedRegionId, refreshRegions: forceRefresh, loading }}>
      {children}
    </RegionContext.Provider>
  );
};

export const useRegion = () => useContext(RegionContext);

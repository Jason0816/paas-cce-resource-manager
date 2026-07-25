/** 同步历史 & 趋势数据 API */

import apiClient from './client';
import {
  RegionTrendItem,
  NodePoolTrendItem,
  NodePoolsTrendResponse,
  BusinessTrendItem,
  BusinessesTrendResponse,
  SpecsTrendResponse,
  SpecDistributionTrend,
} from '../types/sync';

export const syncHistoryApi = {
  /** 区域维度趋势 */
  getRegionTrend: (params: {
    region_id: number;
    start_time?: string;
    end_time?: string;
  }) => apiClient.get<RegionTrendItem[]>('/sync-history/region', { params }),

  /** 节点池汇总趋势（全量，按区域聚合） */
  getNodePoolsTrend: (params: {
    region_id: number;
    start_time?: string;
    end_time?: string;
  }) => apiClient.get<NodePoolsTrendResponse>('/sync-history/node-pools', { params }),

  /** 业务汇总趋势（全量，按区域聚合） */
  getBusinessesTrend: (params: {
    region_id: number;
    start_time?: string;
    end_time?: string;
  }) => apiClient.get<BusinessesTrendResponse>('/sync-history/businesses', { params }),

  /** 单节点池趋势（legacy，保留兼容） */
  getNodePoolTrend: (params: {
    region_id: number;
    node_pool_id?: number;
    start_time?: string;
    end_time?: string;
  }) => apiClient.get<NodePoolTrendItem[]>('/sync-history/node-pool', { params }),

  /** 单业务趋势（legacy，保留兼容） */
  getBusinessTrend: (params: {
    region_id: number;
    business_id: number;
    start_time?: string;
    end_time?: string;
  }) => apiClient.get<BusinessTrendItem[]>('/sync-history/business', { params }),

  /** 规格汇总趋势（全量，按区域聚合） */
  getSpecsTrend: (params: {
    region_id: number;
    start_time?: string;
    end_time?: string;
  }) => apiClient.get<SpecsTrendResponse>('/sync-history/specs', { params }),

  /** 规格分布明细 */
  getSpecDistribution: (params: {
    region_id: number;
    start_time?: string;
    end_time?: string;
  }) => apiClient.get<SpecDistributionTrend>('/sync-history/spec-distribution', { params }),
};

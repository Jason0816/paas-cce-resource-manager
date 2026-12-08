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
  TrendQueryParams,
} from '../types/sync';

export const syncHistoryApi = {
  /** 区域维度趋势 */
  getRegionTrend: (params: {
    region_id: number;
    start_time?: string;
    end_time?: string;
  }) => apiClient.get<RegionTrendItem[]>('/sync-history/region', { params }),

  /** 节点池汇总趋势（支持粒度聚合 / 过滤 / 排序 / 分页） */
  getNodePoolsTrend: (params: TrendQueryParams & { spec?: string; cluster?: string }) =>
    apiClient.get<NodePoolsTrendResponse>('/sync-history/node-pools', { params }),

  /** 业务汇总趋势（支持粒度聚合 / 过滤 / 排序 / 分页） */
  getBusinessesTrend: (params: TrendQueryParams & { business?: string; split_type?: boolean; resource_type?: 'ALL' | 'CPU' | 'AI' }) =>
    apiClient.get<BusinessesTrendResponse>('/sync-history/businesses', { params }),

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

  /** 规格汇总趋势（支持粒度聚合 / 过滤 / 排序 / 分页） */
  getSpecsTrend: (params: TrendQueryParams & { type?: string }) =>
    apiClient.get<SpecsTrendResponse>('/sync-history/specs', { params }),

  /** 规格分布明细 */
  getSpecDistribution: (params: {
    region_id: number;
    start_time?: string;
    end_time?: string;
  }) => apiClient.get<SpecDistributionTrend>('/sync-history/spec-distribution', { params }),
};

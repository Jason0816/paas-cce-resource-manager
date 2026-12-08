/** 同步 & 趋势相关类型定义 */

// ── SyncSchedule ──

export interface SyncScheduleItem {
  id: number | null;
  region_id: number;
  region_name: string;
  region_id_str: string;
  enabled: boolean;
  cron_expression: string;
  next_run_time: string | null;
  created_at: string | null;
  updated_at: string | null;
  is_unconfigured?: boolean;
}

export interface SyncScheduleUpsert {
  enabled: boolean;
  cron_expression: string;
}

// ── SyncSnapshot ──

export interface SyncSnapshot {
  id: number;
  region_id: number;
  sync_time: string;
  cluster_count: number;
  node_pool_count: number;
  node_count: number;
  spec_distribution: Record<string, number> | null;
  raw_summary: Record<string, number> | null;
  created_at: string | null;
}

// ── SyncSnapshotNodePool ──

export interface SyncSnapshotNodePool {
  id: number;
  snapshot_id: number;
  node_pool_id: number;
  node_pool_name: string;
  cluster_name: string;
  node_count: number;
  spec: string;
  business_ids: number[];
  created_at: string | null;
  sync_time?: string | null;
}

// ── Region Trend ──

export interface RegionTrendItem {
  id: number;
  region_id: number;
  sync_time: string;
  cluster_count: number;
  node_pool_count: number;
  node_count: number;
  spec_distribution: Record<string, number> | null;
  raw_summary: Record<string, number> | null;
  created_at: string | null;
}

// ── NodePool Trend (single, legacy) ──

export interface NodePoolTrendItem {
  id: number;
  snapshot_id: number;
  node_pool_id: number;
  node_pool_name: string;
  cluster_name: string;
  node_count: number;
  spec: string;
  business_ids: number[];
  sync_time: string | null;
}

// ── Business Trend (single, legacy) ──

export interface BusinessTrendItem {
  sync_time: string;
  total_node_count: number;
}

// ── Aggregate NodePool Trend ──

export interface NodePoolHistoryPoint {
  time: string;
  node_count: number;
}

export interface NodePoolTrendSummary {
  node_pool_id: number;
  node_pool_name: string;
  cluster_name: string;
  spec: string;
  history: NodePoolHistoryPoint[];
}

/**
 * 趋势接口公共的聚合/分页/筛选元信息
 * 后端对三个汇总维度统一返回这些字段
 */
export interface TrendMeta {
  /** 过滤后的总条数 */
  total?: number;
  /** 未过滤的总条数 */
  total_all?: number;
  /** 下拉选项（取自未过滤的全集，保证筛选后选项不消失） */
  facets?: {
    clusters?: string[];
    specs?: string[];
    types?: string[];
    businesses?: string[];
  };
  granularity?: TrendGranularity;
  page?: number;
  page_size?: number;
}

/** 时间粒度：raw=每次同步一个点，day/week/month=按周期取期末值 */
export type TrendGranularity = 'raw' | 'day' | 'week' | 'month';

/** 服务端排序字段 */
export type TrendSortKey = 'name' | 'cluster' | 'spec' | 'type' | 'business' | 'first' | 'last' | 'delta';

/** 趋势查询参数（三个汇总维度共用） */
export interface TrendQueryParams {
  region_id: number;
  start_time?: string;
  end_time?: string;
  granularity?: TrendGranularity;
  search?: string;
  change_type?: 'all' | 'expand' | 'shrink' | 'none';
  hide_idle?: boolean;
  gpu_only?: boolean;
  changed_only?: boolean;
  sort_key?: TrendSortKey;
  sort_order?: 'asc' | 'desc';
  page?: number;
  /** 0 表示不分页、返回全部（图表模式用） */
  page_size?: number;
}

export interface NodePoolsTrendResponse extends TrendMeta {
  time_points: string[];
  node_pools: NodePoolTrendSummary[];
}

// ── Aggregate Business Trend ──

export interface BusinessHistoryPoint {
  time: string;
  node_count: number;
}

/** 业务行的资源类型：ALL=未拆分，CPU=通算，AI=智算(GPU+NPU) */
export type ResourceType = 'ALL' | 'CPU' | 'AI';

/** 智算行下的单个规格明细 */
export interface BusinessSpecBreakdown {
  spec: string;
  card_model?: string | null;
  card_count?: number | null;
  history: BusinessHistoryPoint[];
  /** 该规格每个时间点的总卡数 */
  cards?: number[];
}

export interface BusinessTrendSummary {
  business_id: number;
  business_name: string;
  /** 资源类型（split_type=true 时每业务拆成 CPU/AI 两行） */
  resource_type?: ResourceType;
  history: BusinessHistoryPoint[];
  /** 智算行的总卡数，与 time_points 一一对应 */
  cards?: number[];
  /** 智算行的规格明细（展开后展示） */
  spec_breakdown?: BusinessSpecBreakdown[];
}

export interface BusinessesTrendResponse extends TrendMeta {
  time_points: string[];
  businesses: BusinessTrendSummary[];
}

// ── Spec Trend (aggregate) ──

export interface SpecHistoryPoint {
  time: string;
  node_count: number;
}

export interface SpecTrendSummary {
  spec: string;
  type: string;
  /** 卡型号（GPU/NPU 规格才有，来自规格库） */
  card_model?: string | null;
  /** 单台节点包含的卡数（GPU/NPU 规格才有） */
  card_count?: number | null;
  history: SpecHistoryPoint[];
}

export interface SpecsTrendResponse extends TrendMeta {
  time_points: string[];
  specs: SpecTrendSummary[];
}

// ── Spec Distribution ──

export interface SpecDistributionTrend {
  times: string[];
  series: Record<string, { time: string; value: number }[]>;
}

// ── Trend ──

export interface TrendPoint {
  time: string;
  value: number;
}

// ── Dimension ──

export type TrendDimension = 'region' | 'node_pools' | 'businesses' | 'specs';

export type ViewMode = 'chart' | 'table';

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

export interface NodePoolsTrendResponse {
  time_points: string[];
  node_pools: NodePoolTrendSummary[];
}

// ── Aggregate Business Trend ──

export interface BusinessHistoryPoint {
  time: string;
  node_count: number;
}

export interface BusinessTrendSummary {
  business_id: number;
  business_name: string;
  history: BusinessHistoryPoint[];
}

export interface BusinessesTrendResponse {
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

export interface SpecsTrendResponse {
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

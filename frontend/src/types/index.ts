/** TypeScript类型定义 */

// Region
export interface Region {
  id: number;
  name: string;
  region_id: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface RegionCreate {
  name: string;
  region_id: string;
  description?: string;
}

export interface RegionUpdate {
  name?: string;
  region_id?: string;
  description?: string;
}

// Cluster
export interface Cluster {
  id: number;
  name: string;
  cluster_id: string;
  status: string;
  created_at: string | null;
  region_id: number;
  is_deleted: boolean;
  deleted_at: string | null;
}

export interface ClusterWithResources extends Cluster {
  node_pools: NodePoolWithNodes[];
}

export interface NodePoolWithNodes extends NodePool {
  nodes: Node[];
}

// NodePool
export interface SpecDetail {
  spec: string;
  count: number;
}

export interface TagItem {
  business_id: number;
  sub_process_id: number | null;
}

export interface NodePoolTagResponse {
  id: number;
  business_id: number;
  sub_process_id: number | null;
  business_name: string;
  sub_process_name: string | null;
}

export interface CascadeChildOption {
  value: number;
  label: string;
}

export interface CascadeOption {
  value: number;
  label: string;
  children: CascadeChildOption[];
}

export interface NodePool {
  id: number;
  name: string;
  node_pool_id: string;
  spec: string;
  specs: SpecDetail[];
  default_spec: string;
  custom_default_spec: string | null;
  is_default_spec_invalid: boolean;
  current_count: number;
  desired_count: number;
  cluster_id: number;
  tags: number[];
  tag_details?: NodePoolTagResponse[];
  is_deleted: boolean;
  deleted_at: string | null;
}

export interface NodePoolTagUpdate {
  tags: TagItem[];
}

export interface BatchTagUpdate {
  node_pool_ids: number[];
  tags: TagItem[];
  mode: 'set' | 'append';
}

// Node
export interface Node {
  id: number;
  name: string;
  node_id: string;
  spec: string;
  status: string;
  private_ip: string | null;
  node_pool_id: number;
}

// SubProcess
export interface SubProcess {
  id: number;
  business_id: number;
  name: string;
  description: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
  is_deleted: boolean;
  deleted_at: string | null;
}

export interface SubProcessCreate {
  name: string;
  description?: string;
}

export interface SubProcessUpdate {
  name?: string;
  description?: string;
}

export interface SubProcessMoveRequest {
  target_business_id: number;
}

export interface SubProcessCascadeInfo {
  requirement_count: number;
  tag_count: number;
  allocation_count: number;
}

// Business
export interface Business {
  id: number;
  name: string;
  owner: string | null;
  description: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
  sub_processes: SubProcess[];
  is_deleted: boolean;
  deleted_at: string | null;
}

export interface SubProcessWithReqs extends SubProcess {
  requirements: BusinessRequirement[];
}

export interface BusinessWithRequirements extends Business {
  requirements: BusinessRequirement[];
  sub_processes: SubProcessWithReqs[];
}

export interface BusinessCreate {
  name: string;
  owner?: string;
  description?: string;
}

export interface BusinessUpdate {
  name?: string;
  owner?: string;
  description?: string;
}

// BusinessRequirement
export interface BusinessRequirement {
  id: number;
  business_id: number;
  spec: string;
  quantity: number;
  sub_process_id: number | null;
  target_date: string;
  source: 'manual' | 'calculated';
  is_deleted: boolean;
  deleted_at: string | null;
}

export interface BusinessRequirementCreate {
  spec: string;
  quantity: number;
  sub_process_id?: number | null;
  target_date?: string | null;
  source?: 'manual' | 'calculated';
}

export interface BusinessRequirementUpdate {
  spec?: string;
  quantity?: number;
  sub_process_id?: number | null;
  target_date?: string | null;
}

export interface CalculateRequirementRequest {
  rate_id: number;
  target_output_per_day: number;
  target_date?: string | null;
}

// Spec
export interface Spec {
  id: number;
  name: string;
  cpu_cores: number;
  memory_gb: number;
  type: string;
  card_model: string | null;
  card_count: number | null;
  remark: string | null;
}

export interface SpecCreate {
  name: string;
  cpu_cores: number;
  memory_gb: number;
  type?: string;
  card_model?: string | null;
  card_count?: number | null;
  remark?: string | null;
}

export interface SpecRefCheck {
  can_delete: boolean;
  references: Record<string, number>;
  node_pool_default_specs?: number;
}

export interface SpecUsageResponse {
  references: Record<string, number>;
  node_pool_default_specs: number;
  can_delete: boolean;
}

// SpecReplaceRule
export interface SpecReplaceRule {
  id: number;
  original_spec: string;
  replacement_spec: string;
  ratio: number;
  business_id: number | null;
}

export interface SpecReplaceRuleCreate {
  original_spec: string;
  replacement_spec: string;
  ratio: number;
  business_id?: number | null;
}

// Supply
export interface Supply {
  id: number;
  region_id: number;
  region_name: string;
  spec: string;
  available_quantity: number;
  supply_date: string;
  created_at: string;
  updated_at: string;
}

export interface SupplyCreate {
  region_id: number;
  spec: string;
  available_quantity: number;
  supply_date?: string | null;
  sync_to_spec_library?: boolean;
}

export interface SupplyUpdate {
  region_id?: number;
  spec?: string;
  available_quantity?: number;
  supply_date?: string | null;
}

// SupplyAllocation
export interface AllocationItem {
  supply_id: number;
  quantity: number;
  sub_process_id?: number | null;
}

export interface AllocationCreate {
  allocations: AllocationItem[];
}

export interface AllocationResponse {
  id: number;
  supply_id: number;
  spec: string;
  region_name: string;
  allocated_quantity: number;
  supply_available_quantity: number;
  requirement_source: string | null;
}

export interface SupplyAllocationDetail {
  supply_id: number;
  spec: string;
  region_name: string;
  allocated_quantity: number;
  sub_process_id?: number | null;
}

// Gap分析
export interface ReplacementOption {
  replacement_spec: string;
  available_count: number;
  ratio: number;
  equivalent_count: number;
}

export interface SpecGap {
  spec: string;
  demand: number;
  allocated: number;
  gap: number;
  replacement_available: ReplacementOption[];
}

export interface RegionAllocationDetail {
  region_id: number;
  region_name: string;
  allocations: Record<string, number>;
}

export interface BusinessGapResult {
  business_id: number;
  business_name: string;
  total_demand: number;
  total_allocated: number;
  satisfaction_rate: number;
  spec_gaps: SpecGap[];
  region_details: RegionAllocationDetail[];
  mode: string;
  source: string | null;
  supply_allocations: SupplyAllocationDetail[];
}

export interface SubProcessGapResult {
  sub_process_id: number;
  sub_process_name: string;
  total_demand: number;
  total_allocated: number;
  satisfaction_rate: number;
  spec_gaps: SpecGap[];
  region_details: RegionAllocationDetail[];
  supply_allocations: SupplyAllocationDetail[];
}

export interface BusinessSubProcessGapResult {
  business_id: number;
  business_name: string;
  mode: string;
  granularity: string;
  business_level_gap: BusinessGapResult | null;
  sub_process_gaps: SubProcessGapResult[];
}

// Dashboard
export interface SpecDemandItem {
  spec: string;
  quantity: number;
}

export interface SatisfactionItem {
  business_id: number;
  business_name: string;
  satisfaction_rate: number;
  total_gap: number;
  gap_specs: string[];
  supply_satisfaction_rate?: number | null;
}

export interface SpecGapSummary {
  spec: string;
  total_demand: number;
  total_allocated: number;
  total_supply: number;
  gap: number;
}

export interface SpecTypeSummary {
  type: string;
  demand_count: number;
  allocated_count: number;
  demand_cpu: number;
  demand_memory: number;
}

export interface BusinessReqDistribution {
  business_id: number;
  business_name: string;
  specs: SpecDemandItem[];
}

export interface RegionNodeDistribution {
  region_id: number;
  region_name: string;
  node_count: number;
}

export interface RegionSupplyDistribution {
  region_id: number;
  region_name: string;
  cpu_supply: number;
  gpu_supply: number;
  npu_supply: number;
}

export interface UrgentGapItem {
  business_id: number;
  business_name: string;
  spec: string;
  gap: number;
  replacement_options: string;
}

export interface CardsSummary {
  total_regions: number;
  total_clusters: number;
  total_node_pools: number;
  total_nodes: number;
  total_businesses: number;
  businesses_with_sub_process: number;
  total_requirement_specs: number;
  manual_requirement_count: number;
  calculated_requirement_count: number;
  requirement_count: number;
  overall_satisfaction_rate: number;
  total_supply_quantity: number;
  supply_by_type: Record<string, number>;
  total_cpu_demand: number;
  total_cpu_allocated: number;
  total_memory_demand: number;
  total_memory_allocated: number;
  total_gap_count: number;
  max_gap_spec: string;
  max_gap_count: number;
}

export interface BusinessResourceSatisfactionItem {
  business_id: number;
  business_name: string;
  demands: Record<string, number>;
  allocated: Record<string, number>;
  supply: Record<string, number>;
  satisfaction_rate: number;
}

export interface GapTrendPoint {
  date: string;
  demand: number;
  allocated: number;
  gap: number;
  supply: number;
}

export interface GapDetailRow {
  business_id: number;
  business_name: string;
  spec: string;
  demand: number;
  allocated: number;
  gap: number;
  replacement_summary: string;
}

export interface DashboardSummary {
  cards: CardsSummary;
  business_satisfaction: BusinessResourceSatisfactionItem[];
  gap_trend: GapTrendPoint[];
  satisfaction_ranking: SatisfactionItem[];
  gap_details: GapDetailRow[];
  business_requirement_distribution: BusinessReqDistribution[];
  spec_gap_comparison: SpecGapSummary[];
  region_node_distribution: RegionNodeDistribution[];
  region_supply_distribution: RegionSupplyDistribution[];
  spec_type_summary: SpecTypeSummary[];
  urgent_gap_list: UrgentGapItem[];
}

// AuditLog
export interface AuditLog {
  id: number;
  operation: string;
  target_type: string;
  target_id: number | null;
  detail: string | null;
  timestamp: string;
}

// Import/Export
export interface ImportResult {
  success_count: number;
  fail_count: number;
  errors: string[];
}

// Reorder
export interface ReorderItem {
  id: number;
  type: 'business' | 'sub_process';
  parent_id: number | null;
  sort_order: number;
}

export interface ReorderRequest {
  items: ReorderItem[];
}

export interface ReorderResult {
  updated_count: number;
  reassigned_count: number;
}

export interface PromoteResponse {
  new_business: Business;
  migrated_counts: SubProcessCascadeInfo;
}

export interface DemoteResponse {
  new_sub_process: SubProcess;
  migrated_counts: SubProcessCascadeInfo;
}

// Search
export interface SearchItem {
  id: number;
  name: string;
  route: string;
}

export interface SearchGroup {
  type: string;
  label: string;
  items: SearchItem[];
}

export interface GlobalSearchResult {
  groups: SearchGroup[];
}

// Trash
export interface TrashItem {
  id: number;
  entity_type: string;
  name: string;
  parent_name: string | null;
  deleted_at: string;
  cascade_info: string | null;
}

// CSV Import
export interface ImportErrorItem {
  row: number;
  spec: string;
  reason: string;
}

export interface CsvImportResult {
  success_count: number;
  fail_count: number;
  skip_count: number;
  errors: ImportErrorItem[];
}

// ProductionResourceRate
export interface ProductionResourceRate {
  id: number;
  business_id: number | null;
  spec: string;
  output_per_unit_per_day: number;
  unit_type: string;
  remark: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductionRateCreate {
  business_id?: number | null;
  spec: string;
  output_per_unit_per_day: number;
  unit_type?: string;
  remark?: string | null;
}

export interface ProductionRateUpdate {
  spec?: string;
  output_per_unit_per_day?: number;
  unit_type?: string;
  remark?: string | null;
}

// Gap By Source
export interface GapAllBySourceResponse {
  manual_gaps: (BusinessGapResult | BusinessSubProcessGapResult)[];
  calculated_gaps: (BusinessGapResult | BusinessSubProcessGapResult)[];
}

// Pending Tasks (Dashboard Workbench)
export interface LowSatisfactionBiz {
  business_id: number;
  business_name: string;
  satisfaction_rate: number;
}

export interface SpWithoutReq {
  business_id: number;
  business_name: string;
  sub_process_id: number;
  sub_process_name: string;
}

export interface PendingTasks {
  low_satisfaction_businesses: LowSatisfactionBiz[];
  untagged_node_pools_count: number;
  subprocesses_without_requirements: SpWithoutReq[];
  total_warnings: number;
}

// Linked Resources
export interface LinkedResourceTag {
  business_id: number;
  sub_process_id: number | null;
  sub_process_name: string | null;
}

export interface LinkedResource {
  node_pool_id: number;
  node_pool_name: string;
  spec: string;
  default_spec: string;
  current_count: number;
  cluster_id: number;
  cluster_name: string;
  region_id: number;
  region_name: string;
  tags: LinkedResourceTag[];
}

// Batch Requirements
export interface BatchRequirementCreate {
  sub_process_ids: number[];
  spec: string;
  quantity: number;
  target_date?: string | null;
  source?: string;
}

export interface BatchRequirementResult {
  created_count: number;
  failed_sub_process_ids: number[];
  message: string;
}

// Supply Impact Preview
export interface SupplyImpactPreviewRequest {
  region_id: number;
  spec: string;
  available_quantity: number;
}

export interface SupplyImpactPreviewSourceItem {
  current_gap: number;
  gap_after_supply: number;
  improvement: number;
}

export interface SupplyImpactPreviewItem {
  business_id: number;
  business_name: string;
  manual: SupplyImpactPreviewSourceItem;
  calculated: SupplyImpactPreviewSourceItem;
  current_gap: number;
  gap_after_supply: number;
  improvement: number;
}

// Requirement Templates
export interface RequirementTemplate {
  name: string;
  items: Array<{ spec: string; quantity: number }>;
}

// Business View (资源业务视图)
export interface BusinessViewNodePool {
  node_pool_id: number;
  node_pool_name: string;
  spec: string;
  default_spec: string;
  current_count: number;
  cluster_id: number;
  cluster_name: string;
  region_id: number;
  region_name: string;
}

export interface BusinessViewSubProcessGroup {
  sub_process_id: number;
  sub_process_name: string;
  node_pools: BusinessViewNodePool[];
}

export interface BusinessViewGroup {
  business_id: number;
  business_name: string;
  node_pools: BusinessViewNodePool[];
  sub_processes: BusinessViewSubProcessGroup[];
}

export interface BusinessViewResponse {
  business_groups: BusinessViewGroup[];
  untagged_node_pools: BusinessViewNodePool[];
}

// Sync & Trend (详见 types/sync.ts)
export type {
  SyncScheduleItem,
  SyncScheduleUpsert,
  SyncSnapshot,
  SyncSnapshotNodePool,
  RegionTrendItem,
  NodePoolTrendItem,
  NodePoolTrendSummary,
  NodePoolsTrendResponse,
  BusinessTrendItem,
  BusinessTrendSummary,
  BusinessesTrendResponse,
  SpecDistributionTrend,
  TrendPoint,
  TrendDimension,
  ViewMode,
} from './sync';

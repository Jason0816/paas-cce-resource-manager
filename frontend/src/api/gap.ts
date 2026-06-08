/** Gap分析 API */

import apiClient from './client';
import { BusinessGapResult, BusinessSubProcessGapResult, AllocationCreate, GapAllBySourceResponse } from '../types';

export const gapApi = {
  getBusinessGap: (businessId: number, regionId?: number, mode?: string, granularity?: string, source?: string | null, targetDate?: string | null) =>
    apiClient.get<BusinessGapResult | BusinessSubProcessGapResult>(`/businesses/${businessId}/gap`, { params: { region_id: regionId, mode, granularity, source, target_date: targetDate }, timeout: 60000 }),
  getAll: (regionId?: number, mode?: string, granularity?: string, source?: string | null, targetDate?: string | null) =>
    apiClient.get<BusinessGapResult[] | BusinessSubProcessGapResult[] | GapAllBySourceResponse>('/gap/all', { params: { region_id: regionId, mode, granularity, source, target_date: targetDate }, timeout: 60000 }),
  getAllocations: (businessId: number) =>
    apiClient.get(`/businesses/${businessId}/allocations`, { timeout: 30000 }),
  saveAllocations: (businessId: number, data: AllocationCreate) =>
    apiClient.post(`/businesses/${businessId}/allocations`, data),
  deleteAllocation: (businessId: number, allocationId: number) =>
    apiClient.delete(`/businesses/${businessId}/allocations/${allocationId}`),
  autoAllocate: (dryRun?: boolean, targetDate?: string | null) =>
    apiClient.post('/gap/auto-allocate', null, { params: { dry_run: dryRun ?? false, target_date: targetDate }, timeout: 60000 }),
};

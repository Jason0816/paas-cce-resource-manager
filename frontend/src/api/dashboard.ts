/** Dashboard API */

import apiClient from './client';
import { DashboardSummary, PendingTasks } from '../types';

export const dashboardApi = {
  getSummary: (regionId?: number, source?: string, targetDate?: string | null, includeSupply?: boolean) =>
    apiClient.get<DashboardSummary>('/dashboard/summary', { params: { region_id: regionId, source: source || 'manual', target_date: targetDate, include_supply: includeSupply ?? false }, timeout: 30000 }),
  getPendingTasks: () =>
    apiClient.get<PendingTasks>('/dashboard/pending-tasks', { timeout: 30000 }),
};

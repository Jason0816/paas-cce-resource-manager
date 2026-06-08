/** 审计日志 API */

import apiClient from './client';
import { AuditLog } from '../types';

export interface AuditLogPageResult {
  items: AuditLog[];
  total: number;
  page: number;
  page_size: number;
}

export interface AuditStatItem {
  operation: string;
  count: number;
}

export const auditLogApi = {
  list: (page: number = 1, pageSize: number = 20, operation?: string, targetType?: string, startTime?: string, endTime?: string) =>
    apiClient.get<AuditLogPageResult>('/audit-logs', {
      params: {
        page,
        page_size: pageSize,
        operation: operation || undefined,
        target_type: targetType || undefined,
        start_time: startTime || undefined,
        end_time: endTime || undefined,
      },
    }),
  getStats: () => apiClient.get<AuditStatItem[]>('/audit-logs/stats'),
};

/** 定时同步配置 API */

import apiClient from './client';
import { SyncScheduleItem, SyncScheduleUpsert } from '../types';

export const syncScheduleApi = {
  /** 获取所有区域的定时同步配置列表 */
  list: () => apiClient.get<SyncScheduleItem[]>('/sync-schedules'),

  /** 获取单个区域配置 */
  get: (regionId: number) => apiClient.get<SyncScheduleItem | null>(`/sync-schedules/${regionId}`),

  /** 创建或更新配置 */
  upsert: (regionId: number, data: SyncScheduleUpsert) =>
    apiClient.post<SyncScheduleItem>(`/sync-schedules/${regionId}`, data),

  /** 删除配置 */
  delete: (regionId: number) => apiClient.delete(`/sync-schedules/${regionId}`),

  /** 手动触发一次同步 */
  trigger: (regionId: number) => apiClient.post(`/sync-schedules/${regionId}/trigger`),
};

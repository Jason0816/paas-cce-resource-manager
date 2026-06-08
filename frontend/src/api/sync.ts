/** 华为云CCE数据同步API */

import apiClient from './client';

export const syncApi = {
  /** 触发全量同步 */
  trigger: () => apiClient.post('/sync'),
  /** 触发单Region同步 */
  triggerRegion: (regionId: number) => apiClient.post(`/sync/region/${regionId}`),
  /** 获取同步配置状态 */
  status: () => apiClient.get('/sync/status'),
};

/** 供应管理 API */

import apiClient from './client';
import { Supply, SupplyCreate, SupplyUpdate, SupplyImpactPreviewRequest, SupplyImpactPreviewItem } from '../types';

export const supplyApi = {
  list: (regionId?: number, page?: number, pageSize?: number) =>
    apiClient.get('/supplies', { params: { region_id: regionId, page, page_size: pageSize } }),
  create: (data: SupplyCreate) => apiClient.post('/supplies', data),
  update: (id: number, data: SupplyUpdate) => apiClient.put(`/supplies/${id}`, data),
  delete: (id: number) => apiClient.delete(`/supplies/${id}`),
  getSpecOptions: () => apiClient.get<string[]>('/supplies/spec-options'),
  previewImpact: (data: SupplyImpactPreviewRequest) =>
    apiClient.post<SupplyImpactPreviewItem[]>('/supplies/preview-impact', data, { timeout: 60000 }),
};

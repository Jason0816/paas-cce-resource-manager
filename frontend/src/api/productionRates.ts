/** ProductionResourceRate API */

import apiClient from './client';
import { ProductionResourceRate, ProductionRateCreate, ProductionRateUpdate } from '../types';

export const productionRateApi = {
  list: (businessId?: number | null) =>
    apiClient.get<ProductionResourceRate[]>('/production-resource-rates', { params: businessId ? { business_id: businessId } : {} }),
  get: (id: number) => apiClient.get<ProductionResourceRate>(`/production-resource-rates/${id}`),
  create: (data: ProductionRateCreate) => apiClient.post<ProductionResourceRate>('/production-resource-rates', data),
  update: (id: number, data: ProductionRateUpdate) => apiClient.put<ProductionResourceRate>(`/production-resource-rates/${id}`, data),
  delete: (id: number) => apiClient.delete(`/production-resource-rates/${id}`),
};

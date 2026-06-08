/** Spec API */

import apiClient from './client';
import { Spec, SpecCreate, SpecRefCheck, SpecUsageResponse } from '../types';

export const specApi = {
  list: (search?: string, type?: string) =>
    apiClient.get<Spec[]>('/specs', { params: { search, type } }),
  get: (id: number) => apiClient.get<Spec>(`/specs/${id}`),
  create: (data: SpecCreate) => apiClient.post<Spec>('/specs', data),
  update: (id: number, data: Partial<SpecCreate>) => apiClient.put<Spec>(`/specs/${id}`, data),
  delete: (id: number) => apiClient.delete(`/specs/${id}`),
  refCheck: (id: number) => apiClient.get<SpecRefCheck>(`/specs/${id}/ref-check`),
  getUsage: (id: number) => apiClient.get<SpecUsageResponse>(`/specs/${id}/usage`),
  parseSpecName: (name: string) => apiClient.post('/specs/parse-spec-name', { name }),
  autoParseAll: () => apiClient.post('/specs/auto-parse-all'),
};

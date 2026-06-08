/** Region API */

import apiClient from './client';
import { Region, RegionCreate, RegionUpdate } from '../types';

export const regionApi = {
  list: () => apiClient.get<Region[]>('/regions'),
  create: (data: RegionCreate) => apiClient.post<Region>('/regions', data),
  update: (id: number, data: RegionUpdate) => apiClient.put<Region>(`/regions/${id}`, data),
  delete: (id: number) => apiClient.delete(`/regions/${id}`),
};

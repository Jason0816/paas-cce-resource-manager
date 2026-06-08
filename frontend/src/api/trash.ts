import apiClient from './client';
import { TrashItem } from '../types';

export const trashApi = {
  list: (type?: string) =>
    apiClient.get<TrashItem[]>('/trash', { params: type ? { type } : {} }),
  restore: (entityType: string, id: number) =>
    apiClient.post(`/trash/${entityType}/${id}/restore`),
  permanentDelete: (entityType: string, id: number) =>
    apiClient.delete(`/trash/${entityType}/${id}`),
};

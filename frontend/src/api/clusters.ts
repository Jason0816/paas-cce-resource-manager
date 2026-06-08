/** Cluster API */

import apiClient from './client';
import { Cluster, ClusterWithResources, BusinessViewResponse } from '../types';

export const clusterApi = {
  list: (regionId: number) => apiClient.get<Cluster[]>(`/regions/${regionId}/clusters`),
  listResources: (regionId: number) => apiClient.get<ClusterWithResources[]>(`/regions/${regionId}/resources`),
  getBusinessView: (regionId?: number) =>
    apiClient.get<BusinessViewResponse>('/resources/business-view', { params: { ...(regionId !== undefined ? { region_id: regionId } : {}) } }),
};

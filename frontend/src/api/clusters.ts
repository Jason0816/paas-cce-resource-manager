/** Cluster API */

import apiClient from './client';
import { Cluster, ClusterWithResources, BusinessViewResponse } from '../types';

export const clusterApi = {
  list: (regionId: number, includeDeleted = false) => apiClient.get<Cluster[]>(`/regions/${regionId}/clusters`, { params: { include_deleted: includeDeleted } }),
  listResources: (regionId: number, includeDeleted = false) => apiClient.get<ClusterWithResources[]>(`/regions/${regionId}/resources`, { params: { include_deleted: includeDeleted } }),
  getBusinessView: (regionId?: number) =>
    apiClient.get<BusinessViewResponse>('/resources/business-view', { params: { ...(regionId !== undefined ? { region_id: regionId } : {}) } }),
};

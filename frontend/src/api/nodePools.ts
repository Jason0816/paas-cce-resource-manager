/** NodePool API */

import apiClient from './client';
import { NodePool, NodePoolTagUpdate, BatchTagUpdate } from '../types';

export const nodePoolApi = {
  list: (clusterId: number) => apiClient.get<NodePool[]>(`/clusters/${clusterId}/node-pools`),
  updateTags: (poolId: number, data: NodePoolTagUpdate) => apiClient.put<NodePool>(`/node-pools/${poolId}/tags`, data),
  batchTags: (data: BatchTagUpdate) => apiClient.post('/node-pools/batch-tags', data),
  updateDefaultSpec: (poolId: number, defaultSpec: string) => apiClient.put<NodePool>(`/node-pools/${poolId}/default-spec`, { default_spec: defaultSpec }),
};

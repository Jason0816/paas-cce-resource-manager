/** Node API */

import apiClient from './client';
import { Node } from '../types';

export const nodeApi = {
  list: (nodePoolId: number) => apiClient.get<Node[]>(`/node-pools/${nodePoolId}/nodes`),
};

/** 替换规则 API */

import apiClient from './client';
import { SpecReplaceRule, SpecReplaceRuleCreate } from '../types';

export const replaceRuleApi = {
  list: (businessId?: number) => apiClient.get<SpecReplaceRule[]>('/spec-replace-rules', { params: { business_id: businessId } }),
  create: (data: SpecReplaceRuleCreate) => apiClient.post<SpecReplaceRule>('/spec-replace-rules', data),
  update: (id: number, data: Partial<SpecReplaceRuleCreate>) => apiClient.put<SpecReplaceRule>(`/spec-replace-rules/${id}`, data),
  delete: (id: number) => apiClient.delete(`/spec-replace-rules/${id}`),
};

/** Business API */

import apiClient from './client';
import { Business, BusinessCreate, BusinessUpdate, BusinessRequirement, BusinessRequirementCreate, BusinessRequirementUpdate, SubProcess, SubProcessCreate, SubProcessUpdate, SubProcessCascadeInfo, CascadeOption, ReorderItem, ReorderResult, PromoteResponse, DemoteResponse, CsvImportResult, CalculateRequirementRequest, BusinessWithRequirements, LinkedResource, BatchRequirementCreate, BatchRequirementResult } from '../types';

export const businessApi = {
  list: () => apiClient.get<Business[]>('/businesses'),
  listWithRequirements: (targetDate?: string | null, source?: string | null) =>
    apiClient.get<BusinessWithRequirements[]>('/businesses/with-requirements', {
      params: {
        ...(targetDate ? { target_date: targetDate } : {}),
        ...(source ? { source } : {}),
      }
    }),
  create: (data: BusinessCreate) => apiClient.post<Business>('/businesses', data),
  update: (id: number, data: BusinessUpdate) => apiClient.put<Business>(`/businesses/${id}`, data),
  delete: (id: number) => apiClient.delete(`/businesses/${id}`),
  listRequirements: (businessId: number, subProcessId?: number | null, targetDate?: string | null, source?: string | null) =>
    apiClient.get<BusinessRequirement[]>(`/businesses/${businessId}/requirements`, {
      params: {
        ...(subProcessId !== undefined && subProcessId !== null ? { sub_process_id: subProcessId } : {}),
        ...(targetDate ? { target_date: targetDate } : {}),
        ...(source ? { source } : {}),
      }
    }),
  createRequirement: (businessId: number, data: BusinessRequirementCreate) => apiClient.post<BusinessRequirement>(`/businesses/${businessId}/requirements`, data),
  updateRequirement: (businessId: number, reqId: number, data: BusinessRequirementCreate | BusinessRequirementUpdate) => apiClient.put<BusinessRequirement>(`/businesses/${businessId}/requirements/${reqId}`, data),
  deleteRequirement: (businessId: number, reqId: number) => apiClient.delete(`/businesses/${businessId}/requirements/${reqId}`),
  getTargetDates: (businessId: number) => apiClient.get<string[]>(`/businesses/${businessId}/target-dates`),
  calculateRequirement: (businessId: number, data: CalculateRequirementRequest) => apiClient.post<BusinessRequirement>(`/businesses/${businessId}/calculate-requirement`, data),
  getCascadeOptions: () => apiClient.get<CascadeOption[]>('/businesses/cascade-options'),
  listSubProcesses: (businessId: number) => apiClient.get<SubProcess[]>(`/businesses/${businessId}/sub-processes`),
  createSubProcess: (businessId: number, data: SubProcessCreate) => apiClient.post<SubProcess>(`/businesses/${businessId}/sub-processes`, data),
  updateSubProcess: (id: number, data: SubProcessUpdate) => apiClient.put<SubProcess>(`/sub-processes/${id}`, data),
  deleteSubProcess: (id: number) => apiClient.delete(`/sub-processes/${id}`),
  moveSubProcess: (id: number, targetBusinessId: number) => apiClient.post<SubProcess>(`/sub-processes/${id}/move`, { target_business_id: targetBusinessId }),
  getSubProcessCascadeInfo: (id: number) => apiClient.get<SubProcessCascadeInfo>(`/sub-processes/${id}/cascade-info`),
  reorder: (items: ReorderItem[]) => apiClient.put<ReorderResult>('/businesses/reorder', { items }),
  promoteSubProcess: (id: number) => apiClient.post<PromoteResponse>(`/sub-processes/${id}/promote`),
  demoteBusiness: (id: number, targetBusinessId: number) => apiClient.post<DemoteResponse>(`/businesses/${id}/demote`, null, { params: { target_business_id: targetBusinessId } }),
  downloadImportTemplate: () =>
    apiClient.get('/businesses/requirements/import-template', { responseType: 'blob' }),
  importRequirements: (businessId: number, file: File, subProcessId?: number | null) => {
    const formData = new FormData();
    formData.append('file', file);
    const params = subProcessId !== undefined && subProcessId !== null ? { sub_process_id: subProcessId } : {};
    return apiClient.post<CsvImportResult>(`/businesses/${businessId}/requirements/import`, formData, { params, headers: { 'Content-Type': 'multipart/form-data' } });
  },
  getLinkedResources: (businessId: number) =>
    apiClient.get<LinkedResource[]>(`/businesses/${businessId}/linked-resources`),
  batchCreateRequirements: (businessId: number, data: BatchRequirementCreate) =>
    apiClient.post<BatchRequirementResult>(`/businesses/${businessId}/requirements/batch`, data),
};

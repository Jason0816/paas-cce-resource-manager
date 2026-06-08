/** 导入导出 API */

import apiClient from './client';
import { ImportResult } from '../types';

export interface ImportDiffResult {
  total: number;
  new_count: number;
  changed_count: number;
  unchanged_count: number;
  new_items: Array<{ name?: string; data?: any }>;
  changed_items: Array<{ name: string; changes: Record<string, { old: any; new: any }> }>;
  unchanged_items: Array<{ name?: string }>;
}

export const importExportApi = {
  importData: (dataType: string, format: string, content: string, mode: string = 'append') =>
    apiClient.post<ImportResult>('/import', { data_type: dataType, format, content, mode }),
  exportData: (dataType: string, format: string = 'json', modules?: string) =>
    apiClient.get('/export', { params: { data_type: dataType, format, modules } }),
  exportDataBlob: (dataType: string, format: string, modules?: string) =>
    apiClient.get('/export', { params: { data_type: dataType, format, modules }, responseType: 'blob', timeout: 60000 }),
  previewImport: (dataType: string, format: string, content: string) =>
    apiClient.post('/import/preview', { data_type: dataType, format, content }),
  diffImport: (dataType: string, format: string, content: string) =>
    apiClient.post<ImportDiffResult>('/import/diff', { data_type: dataType, format, content }),
  exportResourceDemandSummary: () =>
    apiClient.get<string>('/export/resource-demand-summary', { timeout: 60000 }),
  exportResourceDemandSummaryXlsx: () =>
    apiClient.get('/export/resource-demand-summary', { params: { format: 'xlsx' }, responseType: 'blob', timeout: 60000 }),
  downloadTemplate: (type: string, format: string = 'csv') =>
    apiClient.get('/export/template', { params: { type, format }, responseType: format === 'xlsx' ? 'blob' : undefined, timeout: 30000 }),
};

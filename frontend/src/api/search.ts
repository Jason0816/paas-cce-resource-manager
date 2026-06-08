import apiClient from './client';
import { SearchGroup } from '../types';

export const searchApi = {
  globalSearch: (keyword: string) =>
    apiClient.get<SearchGroup[]>('/search', { params: { keyword } }),
};

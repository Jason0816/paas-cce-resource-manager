/** Axios实例配置 */

import axios from 'axios';
import { message } from 'antd';

const apiClient = axios.create({
  baseURL: '/api',
  timeout: 30000,
});

// 响应拦截器：解包 { code, data, message } 结构
apiClient.interceptors.response.use(
  (response) => {
    const res = response.data;
    if (res && typeof res === 'object' && 'code' in res) {
      if (res.code !== 0) {
        message.error(res.message || '请求失败');
        return Promise.reject(new Error(res.message));
      }
      return res.data;
    }
    return response.data;
  },
  (error) => {
    // 网络错误时不弹消息（避免后端未启动时大量弹窗）
    if (error.code === 'ERR_NETWORK' || error.code === 'ECONNREFUSED') {
      console.error('API连接失败，请确认后端服务已启动');
    } else {
      message.error(error.message || '网络错误');
    }
    return Promise.reject(error);
  }
);

export default apiClient;

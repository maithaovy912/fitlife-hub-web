import axios from 'axios';
import { matchPath } from 'react-router-dom';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');

      if (!matchPath('/login', window.location.pathname)) {
        window.location.replace('/login');
      }
    }

    const responseData = error.response?.data;
    if (responseData && typeof responseData === 'object') {
      return Promise.reject({ ...responseData, status: error.response.status });
    }
    return Promise.reject({
      message: error.message ?? 'Không thể kết nối máy chủ.',
      status: error.response?.status,
    });
  },
);

export function getErrorMessage(error, fallback) {
  return error?.message || error?.data?.message || fallback;
}

export default api;

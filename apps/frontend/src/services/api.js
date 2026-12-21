import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api/v1';
const REFRESH_STORAGE_KEY = 'relayops_refresh';

let accessToken = localStorage.getItem('relayops_token') || null;
let refreshPromise = null;
let onUnauthorizedCallback = null;

export function setAccessToken(token) {
  accessToken = token;
  if (token) {
    localStorage.setItem('relayops_token', token);
  } else {
    localStorage.removeItem('relayops_token');
    localStorage.removeItem(REFRESH_STORAGE_KEY);
  }
}

export function getAccessToken() {
  return accessToken;
}

export function setRefreshToken(token) {
  if (token) {
    localStorage.setItem(REFRESH_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(REFRESH_STORAGE_KEY);
  }
}

export function getRefreshToken() {
  return localStorage.getItem(REFRESH_STORAGE_KEY);
}

export function resolveApiOrigin() {
  if (API_BASE_URL.startsWith('http')) {
    try {
      return new URL(API_BASE_URL).origin;
    } catch {
      return window.location.origin;
    }
  }
  return window.location.origin;
}

export function setOnUnauthorized(cb) {
  onUnauthorizedCallback = cb;
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const isAuthEndpoint =
      original?.url?.includes('/auth/login') ||
      original?.url?.includes('/auth/register') ||
      original?.url?.includes('/auth/refresh');

    if (error.response?.status === 401 && !original?._retry && !isAuthEndpoint) {
      original._retry = true;
      try {
        if (!refreshPromise) {
          refreshPromise = axios
            .post(
              `${API_BASE_URL}/auth/refresh`,
              { refreshToken: getRefreshToken() || undefined },
              { withCredentials: true },
            )
            .then((res) => {
              const newToken = res.data?.data?.accessToken;
              if (!newToken) throw new Error('No token returned');
              setAccessToken(newToken);
              setRefreshToken(res.data?.data?.refreshToken);
              return newToken;
            })
            .finally(() => {
              refreshPromise = null;
            });
        }
        const newToken = await refreshPromise;
        original.headers.Authorization = `Bearer ${newToken}`;
        return api(original);
      } catch (refreshErr) {
        setAccessToken(null);
        onUnauthorizedCallback?.();
        return Promise.reject(refreshErr);
      }
    }

    return Promise.reject(error);
  },
);


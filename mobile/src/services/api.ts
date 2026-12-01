import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { config } from '../config/constants';
import { authStorage } from './authStorage';

// Client for Node.js Auth & OTP microservice
export const authApi = axios.create({
  baseURL: config.authBaseUrl,
  timeout: 60000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Client for FastAPI Main backend
export const mainApi = axios.create({
  baseURL: config.apiBaseUrl,
  timeout: 60000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to attach JWT token
const attachTokenInterceptor = async (reqConfig: InternalAxiosRequestConfig) => {
  const token = await authStorage.getAccessToken();
  if (token && reqConfig.headers) {
    reqConfig.headers.Authorization = `Bearer ${token}`;
  }
  return reqConfig;
};

// Render free tier sleeps. The first call often dies before a response (Axios "Network Error").
const attachWakeRetry = (client: typeof authApi) => {
  client.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
      const reqConfig = error.config as InternalAxiosRequestConfig & { _wakeRetry?: boolean };
      const status = error.response?.status;
      const noResponse = !error.response && (error.code === 'ERR_NETWORK' || error.code === 'ECONNABORTED' || error.message === 'Network Error');
      const waking = status === 502 || status === 503 || status === 504;
      if (reqConfig && !reqConfig._wakeRetry && (noResponse || waking)) {
        reqConfig._wakeRetry = true;
        await new Promise<void>((resolve) => setTimeout(() => resolve(), 2000));
        return client(reqConfig);
      }
      return Promise.reject(error);
    }
  );
};

attachWakeRetry(authApi);

authApi.interceptors.request.use(
  async (reqConfig) => {
    reqConfig.baseURL = config.authBaseUrl;
    return attachTokenInterceptor(reqConfig);
  },
  (error) => Promise.reject(error)
);
mainApi.interceptors.request.use(
  async (reqConfig) => {
    reqConfig.baseURL = config.apiBaseUrl;
    return attachTokenInterceptor(reqConfig);
  },
  (error) => Promise.reject(error)
);

// Response interceptor with token refresh rotation
let isRefreshing = false;
let failedQueue: Array<{ resolve: (token: string) => void; reject: (err: any) => void }> = [];

const processQueue = (error: any, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else if (token) {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

attachWakeRetry(mainApi);

mainApi.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    if (error.response?.status === 401 && !originalRequest._retry) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({
            resolve: (token: string) => {
              if (originalRequest.headers) {
                originalRequest.headers.Authorization = `Bearer ${token}`;
              }
              resolve(mainApi(originalRequest));
            },
            reject: (err: any) => reject(err),
          });
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshToken = await authStorage.getRefreshToken();
        if (!refreshToken) {
          throw new Error('No refresh token available');
        }

        const res = await axios.post(`${config.authBaseUrl}/refresh`, {
          refresh_token: refreshToken,
        });

        const { access_token, refresh_token: newRefreshToken } = res.data;
        await authStorage.setTokens(access_token, newRefreshToken);

        processQueue(null, access_token);
        if (originalRequest.headers) {
          originalRequest.headers.Authorization = `Bearer ${access_token}`;
        }
        return mainApi(originalRequest);
      } catch (refreshErr) {
        processQueue(refreshErr, null);
        await authStorage.clear();
        return Promise.reject(refreshErr);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

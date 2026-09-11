import {
  AxiosHeaders,
  type AxiosError,
  type InternalAxiosRequestConfig,
} from 'axios';
import { apiClient } from '../../../../shared/http/api-client';
import { renewSession } from '../api/session.api';
import { useSessionStore } from '../model/session.store';

interface RetriableRequest extends InternalAxiosRequestConfig {
  _retriedAfterRefresh?: boolean;
}

const PUBLIC_AUTH_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
]);

export function installSessionInterceptors(): () => void {
  const requestInterceptor = apiClient.interceptors.request.use((config) => {
    const accessToken = useSessionStore.getState().accessToken;
    if (accessToken) {
      const headers = AxiosHeaders.from(config.headers);
      headers.set('Authorization', `Bearer ${accessToken}`);
      config.headers = headers;
    }
    return config;
  });

  const responseInterceptor = apiClient.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
      const request = error.config as RetriableRequest | undefined;
      const ignoresRenewal = request?.url
        ? PUBLIC_AUTH_PATHS.has(request.url)
        : false;

      if (error.response?.status !== 401 || !request || ignoresRenewal) {
        return Promise.reject(error);
      }

      if (request._retriedAfterRefresh) {
        useSessionStore.getState().clear();
        return Promise.reject(error);
      }

      request._retriedAfterRefresh = true;

      try {
        const authentication = await renewSession();
        const headers = AxiosHeaders.from(request.headers);
        headers.set('Authorization', `Bearer ${authentication.accessToken}`);
        request.headers = headers;
        return await apiClient.request(request);
      } catch (renewalError) {
        useSessionStore.getState().clear();
        return Promise.reject(renewalError);
      }
    },
  );

  return () => {
    apiClient.interceptors.request.eject(requestInterceptor);
    apiClient.interceptors.response.eject(responseInterceptor);
  };
}

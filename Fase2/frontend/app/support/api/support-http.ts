import axios, { type AxiosRequestConfig, type AxiosResponse } from 'axios';

interface SupportRequestInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

export interface SupportHttpResponse<T = unknown> {
  ok: boolean;
  status: number;
  json(): Promise<T>;
}

export async function supportRequest<T = unknown>(
  url: string,
  options: SupportRequestInit = {},
): Promise<SupportHttpResponse<T>> {
  const config: AxiosRequestConfig = {
    url,
    method: options.method ?? 'GET',
    headers: options.headers,
    data: options.body ? JSON.parse(options.body) : undefined,
    validateStatus: () => true,
    withCredentials: true,
  };
  const response: AxiosResponse<T> = await axios.request<T>(config);

  return {
    ok: response.status >= 200 && response.status < 300,
    status: response.status,
    json: async () => response.data,
  };
}

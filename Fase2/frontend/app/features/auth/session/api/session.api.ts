import axios from 'axios';
import { useSessionStore } from '../model/session.store';
import type { AuthenticationResponse } from '../model/session.types';

const sessionClient = axios.create({
  baseURL: '/api',
  timeout: 15_000,
  withCredentials: true,
  headers: { Accept: 'application/json' },
});

let pendingRenewal: Promise<AuthenticationResponse> | null = null;

export async function renewSession(): Promise<AuthenticationResponse> {
  if (!pendingRenewal) {
    pendingRenewal = sessionClient
      .post<AuthenticationResponse>('/auth/refresh')

      .then(({ data, status }) => {
        if (status === 204) {
          throw new Error('No hay una sesión activa.');
        }
        useSessionStore.getState().establish(data);
        return data;
      })
      .finally(() => {
        pendingRenewal = null;
      });
  }

  return pendingRenewal;
}

export async function revokeSession(): Promise<void> {
  await sessionClient.post('/auth/logout');
}

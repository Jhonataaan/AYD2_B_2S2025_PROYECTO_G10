import { apiClient } from '../../../../shared/http/api-client';
import type { AuthenticationResponse } from '../../session/model/session.types';
import type {
  LoginCredentials,
  RegisterClientInput,
} from '../model/authentication.types';

export async function authenticate(
  credentials: LoginCredentials,
): Promise<AuthenticationResponse> {
  const { data } = await apiClient.post<AuthenticationResponse>(
    '/auth/login',
    credentials,
  );
  return data;
}

export async function registerClient(
  input: RegisterClientInput,
): Promise<AuthenticationResponse> {
  const { data } = await apiClient.post<AuthenticationResponse>(
    '/auth/register',
    input,
  );
  return data;
}

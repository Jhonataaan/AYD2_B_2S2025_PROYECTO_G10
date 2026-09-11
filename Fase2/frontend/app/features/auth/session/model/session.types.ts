import type { Role } from '../../authorization/roles';

export type Channel = 'WEB' | 'CALL_CENTER' | 'INTERNAL';

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  roles: Role[];
  channel: Channel;
  customerId?: string;
}

export interface AuthenticationResponse {
  accessToken: string;
  expiresIn: number;
  user: AuthenticatedUser;
}

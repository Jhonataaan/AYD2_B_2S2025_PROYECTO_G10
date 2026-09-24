import type { ChannelName, RoleName } from './auth.constants.js';

export interface AuthTokenPayload {
  sub: string;
  email: string;
  fullName: string;
  roles: RoleName[];
  channel: ChannelName;
  customerId?: string;
  tokenType: 'access';
  jti: string;
  iat?: number;
  exp?: number;
  iss?: string;
  aud?: string | string[];
}

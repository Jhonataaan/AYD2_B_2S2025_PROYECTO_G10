export type IdentityRole =
  | 'CLIENT'
  | 'CALL_CENTER'
  | 'INVENTORY'
  | 'LOGISTICS'
  | 'FINANCE'
  | 'ADMIN';

export type IdentityChannel = 'WEB' | 'CALL_CENTER' | 'INTERNAL';

export interface IdentityAccount {
  id: string;
  email: string;
  fullName: string;
  roles: IdentityRole[];
  channel: IdentityChannel;
  customerId?: string;
  passwordHash: string;
  isActive: boolean;
}

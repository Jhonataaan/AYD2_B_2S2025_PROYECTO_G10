import type { Role } from './roles';

const ROLE_HOME: Record<Role, string> = {
  CLIENT: '/products',
  CALL_CENTER: '/support/customers',
  INVENTORY: '/operations/inventory',
  LOGISTICS: '/operations',
  FINANCE: '/finance/audit',
  ADMIN: '/admin/simulators',
};

const ROLE_PRIORITY: Role[] = [
  'ADMIN',
  'FINANCE',
  'LOGISTICS',
  'INVENTORY',
  'CALL_CENTER',
  'CLIENT',
];

export function getRoleHomePath(roles: Role[]): string {
  const primaryRole = ROLE_PRIORITY.find((role) => roles.includes(role));
  return primaryRole ? ROLE_HOME[primaryRole] : '/forbidden';
}

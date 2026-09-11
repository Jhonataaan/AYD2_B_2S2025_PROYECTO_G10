export const ROLES = [
  'CLIENT',
  'CALL_CENTER',
  'INVENTORY',
  'LOGISTICS',
  'FINANCE',
  'ADMIN',
] as const;

export type Role = (typeof ROLES)[number];

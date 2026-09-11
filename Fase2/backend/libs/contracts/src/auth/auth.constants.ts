export const ROLES = {
  CLIENT: 'CLIENT',
  CALL_CENTER: 'CALL_CENTER',
  INVENTORY: 'INVENTORY',
  LOGISTICS: 'LOGISTICS',
  FINANCE: 'FINANCE',
  ADMIN: 'ADMIN',
} as const;

export type RoleName = (typeof ROLES)[keyof typeof ROLES];

export const CHANNELS = {
  WEB: 'WEB',
  CALL_CENTER: 'CALL_CENTER',
  INTERNAL: 'INTERNAL',
} as const;

export type ChannelName = (typeof CHANNELS)[keyof typeof CHANNELS];

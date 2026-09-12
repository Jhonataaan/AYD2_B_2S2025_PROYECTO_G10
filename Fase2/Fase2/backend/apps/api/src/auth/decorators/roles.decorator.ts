import { SetMetadata } from '@nestjs/common';
import type { RoleName } from '@sgo/contracts';

export const REQUIRED_ROLES = 'auth:required-roles';

export const Roles = (...roles: RoleName[]) =>
  SetMetadata(REQUIRED_ROLES, roles);

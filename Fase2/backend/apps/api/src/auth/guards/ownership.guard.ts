import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ROLES } from '@sgo/contracts';
import type { AuthenticatedRequest } from './jwt-auth.guard.js';

const PRIVILEGED_ROLES: readonly string[] = [
  ROLES.ADMIN,
  ROLES.CALL_CENTER,
  ROLES.FINANCE,
  ROLES.LOGISTICS,
];

@Injectable()
export class OwnershipGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('Usuario no autenticado');
    }

    // Privileged roles can access any customer's resources
    const isPrivileged = user.roles.some((role) => PRIVILEGED_ROLES.includes(role));

    if (isPrivileged) {
      return true;
    }

    // Check customerId in params, query, or body
    const params = request.params as Record<string, string | undefined>;
    const query = request.query as Record<string, string | undefined>;
    const body = (request.body ?? {}) as Record<string, string | undefined>;

    const targetCustomerId = params.customerId ?? query.customerId ?? body.customerId;
    const targetUserId = params.userId ?? query.userId ?? body.userId;

    if (targetCustomerId && user.customerId && targetCustomerId !== user.customerId) {
      throw new ForbiddenException('Aislamiento violado: no puede acceder a recursos de otro cliente');
    }

    if (targetUserId && user.id && targetUserId !== user.id) {
      throw new ForbiddenException('Aislamiento violado: no puede acceder a recursos de otro usuario');
    }

    return true;
  }
}

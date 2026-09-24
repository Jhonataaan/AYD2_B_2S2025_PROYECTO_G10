import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { AuthUserContext } from '@sgo/contracts';
import type { Request } from 'express';

type CustomerScopedRequest = Request & {
  user?: AuthUserContext;
  body?: Record<string, unknown>;
};

@Injectable()
export class OwnershipGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<CustomerScopedRequest>();
    const authenticatedCustomerId = request.user?.customerId;
    const requestedCustomerId = this.requestedCustomerId(request);

    if (!authenticatedCustomerId) {
      throw new ForbiddenException('La cuenta no está asociada a un cliente.');
    }
    if (
      requestedCustomerId &&
      requestedCustomerId !== authenticatedCustomerId
    ) {
      throw new ForbiddenException(
        'No puedes acceder a información de otro cliente.',
      );
    }
    return true;
  }

  private requestedCustomerId(
    request: CustomerScopedRequest,
  ): string | undefined {
    const candidate =
      request.params?.customerId ??
      request.query?.customerId ??
      request.body?.customerId;
    return typeof candidate === 'string' && candidate.trim()
      ? candidate.trim()
      : undefined;
  }
}

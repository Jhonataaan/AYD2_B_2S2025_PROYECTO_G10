import { ForbiddenException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { AuthUserContext } from '@sgo/contracts';
import { OwnershipGuard } from './ownership.guard.js';

describe('OwnershipGuard', () => {
  const guard = new OwnershipGuard();

  function context(
    user: AuthUserContext,
    customerId?: string,
  ): ExecutionContext {
    return {
      switchToHttp: () => ({
        getRequest: () => ({
          user,
          params: { customerId },
          query: {},
          body: {},
        }),
      }),
    } as unknown as ExecutionContext;
  }

  it('allows a client to access its own resource', () => {
    const user: AuthUserContext = {
      id: 'user-1',
      email: 'client@example.com',
      fullName: 'Client',
      roles: ['CLIENT'],
      channel: 'WEB',
      customerId: 'customer-1',
    };

    expect(guard.canActivate(context(user, 'customer-1'))).toBe(true);
  });

  it('does not grant implicit bypasses to privileged roles', () => {
    const admin: AuthUserContext = {
      id: 'admin-1',
      email: 'admin@example.com',
      fullName: 'Admin',
      roles: ['ADMIN'],
      channel: 'INTERNAL',
    };

    expect(() => guard.canActivate(context(admin, 'customer-1'))).toThrow(
      ForbiddenException,
    );
  });

  it('rejects cross-customer access', () => {
    const user: AuthUserContext = {
      id: 'user-1',
      email: 'client@example.com',
      fullName: 'Client',
      roles: ['CLIENT'],
      channel: 'WEB',
      customerId: 'customer-1',
    };

    expect(() => guard.canActivate(context(user, 'customer-2'))).toThrow(
      ForbiddenException,
    );
  });
});

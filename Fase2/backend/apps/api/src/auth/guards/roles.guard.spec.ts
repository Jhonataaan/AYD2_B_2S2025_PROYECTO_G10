import { ForbiddenException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthUserContext, RoleName } from '@sgo/contracts';
import { RolesGuard } from './roles.guard.js';

describe('RolesGuard', () => {
  const reflector = { getAllAndOverride: vi.fn() };
  const guard = new RolesGuard(reflector as unknown as Reflector);

  function context(user?: AuthUserContext): ExecutionContext {
    return {
      getHandler: () => 'handler',
      getClass: () => 'controller',
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    } as unknown as ExecutionContext;
  }

  beforeEach(() => vi.clearAllMocks());

  it('allows routes without a declared role requirement', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    expect(guard.canActivate(context())).toBe(true);
  });

  it('allows a user holding at least one required role', () => {
    reflector.getAllAndOverride.mockReturnValue([
      'INVENTORY',
      'LOGISTICS',
    ] satisfies RoleName[]);

    expect(
      guard.canActivate(
        context({
          id: 'user-1',
          email: 'inventory@example.com',
          fullName: 'Inventory operator',
          roles: ['INVENTORY'],
          channel: 'INTERNAL',
        }),
      ),
    ).toBe(true);
  });

  it('rejects a user without the required role', () => {
    reflector.getAllAndOverride.mockReturnValue(['ADMIN'] satisfies RoleName[]);

    expect(() =>
      guard.canActivate(
        context({
          id: 'user-1',
          email: 'client@example.com',
          fullName: 'Client',
          roles: ['CLIENT'],
          channel: 'WEB',
        }),
      ),
    ).toThrow(ForbiddenException);
  });
});

import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { OwnershipGuard } from './ownership.guard.js';

describe('OwnershipGuard', () => {
  let guard: OwnershipGuard;

  beforeEach(() => {
    guard = new OwnershipGuard();
  });

  function createMockContext(user: any, params: any = {}, query: any = {}, body: any = {}): ExecutionContext {
    return {
      switchToHttp: () => ({
        getRequest: () => ({
          user,
          params,
          query,
          body,
        }),
      }),
    } as unknown as ExecutionContext;
  }

  it('should allow privileged roles to access any customer resource', () => {
    const adminUser = { id: 'u-admin', roles: ['ADMIN'], customerId: undefined };
    const context = createMockContext(adminUser, { customerId: 'c-customer-123' });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('should allow CLIENT to access their own customer resource', () => {
    const clientUser = { id: 'u-1', roles: ['CLIENT'], customerId: 'c-100' };
    const context = createMockContext(clientUser, { customerId: 'c-100' });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('should reject CLIENT attempting to access another customer resource (cross-client access)', () => {
    const clientUser = { id: 'u-1', roles: ['CLIENT'], customerId: 'c-100' };
    const context = createMockContext(clientUser, { customerId: 'c-999' });
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });
});

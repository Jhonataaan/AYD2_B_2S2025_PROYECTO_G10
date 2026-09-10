import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { AuthService } from './auth.service.js';
import type { JwtService } from './security/jwt.service.js';
import { hashPassword } from './security/password-hasher.js';

describe('AuthService', () => {
  let service: AuthService;
  let mockDataSource: { query: ReturnType<typeof vi.fn>; createQueryRunner: ReturnType<typeof vi.fn> };
  let mockJwtService: { sign: ReturnType<typeof vi.fn>; verify: ReturnType<typeof vi.fn> };
  let mockQueryRunner: {
    connect: ReturnType<typeof vi.fn>;
    startTransaction: ReturnType<typeof vi.fn>;
    commitTransaction: ReturnType<typeof vi.fn>;
    rollbackTransaction: ReturnType<typeof vi.fn>;
    release: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
  };

  const testPassword = 'MegaStore2026!';
  const testHash = hashPassword(testPassword);

  beforeEach(() => {
    mockQueryRunner = {
      connect: vi.fn().mockResolvedValue(undefined),
      startTransaction: vi.fn().mockResolvedValue(undefined),
      commitTransaction: vi.fn().mockResolvedValue(undefined),
      rollbackTransaction: vi.fn().mockResolvedValue(undefined),
      release: vi.fn().mockResolvedValue(undefined),
      query: vi.fn().mockImplementation((sql: string) => {
        if (sql.includes('INSERT INTO "identity"."users"')) {
          return Promise.resolve([{ id: 'new-user-123' }]);
        }
        if (sql.includes('INSERT INTO "identity"."customers"')) {
          return Promise.resolve([{ id: 'new-cust-123' }]);
        }
        return Promise.resolve([]);
      }),
    };

    mockDataSource = {
      query: vi.fn(),
      createQueryRunner: vi.fn().mockReturnValue(mockQueryRunner),
    };

    mockJwtService = {
      sign: vi.fn().mockReturnValue('mock-jwt-token'),
      verify: vi.fn(),
    };

    service = new AuthService(
      mockDataSource as unknown as DataSource,
      mockJwtService as unknown as JwtService,
    );
  });

  it('should successfully login a user with correct credentials', async () => {
    mockDataSource.query.mockImplementation((sql: string) => {
      if (sql.includes('SELECT')) {
        return Promise.resolve([
          {
            id: 'u-1',
            email: 'cliente@megastore.com',
            identifier: '202010001',
            password_hash: testHash,
            full_name: 'Ana Morales',
            is_active: true,
            channel: 'WEB',
            customer_id: 'c-1',
            roles: ['CLIENT'],
          },
        ]);
      }
      return Promise.resolve([]);
    });

    const result = await service.login({
      usernameOrEmail: 'cliente@megastore.com',
      password: testPassword,
    });

    expect(result.accessToken).toBe('mock-jwt-token');
    expect(result.refreshToken).toBeDefined();
    expect(result.user.email).toBe('cliente@megastore.com');
    expect(result.user.roles).toEqual(['CLIENT']);
    expect(result.user.channel).toBe('WEB');
    expect(result.user.customerId).toBe('c-1');
  });

  it('should throw UnauthorizedException on wrong password', async () => {
    mockDataSource.query.mockResolvedValue([
      {
        id: 'u-1',
        email: 'cliente@megastore.com',
        identifier: '202010001',
        password_hash: testHash,
        full_name: 'Ana Morales',
        is_active: true,
        channel: 'WEB',
        customer_id: 'c-1',
        roles: ['CLIENT'],
      },
    ]);

    await expect(
      service.login({
        usernameOrEmail: 'cliente@megastore.com',
        password: 'IncorrectPassword',
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('should throw UnauthorizedException if user not found', async () => {
    mockDataSource.query.mockResolvedValue([]);

    await expect(
      service.login({
        usernameOrEmail: 'nonexistent@megastore.com',
        password: testPassword,
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('should successfully register a new customer', async () => {
    mockDataSource.query.mockImplementation((sql: string) => {
      if (sql.includes('SELECT "id" FROM "identity"."users"')) {
        return Promise.resolve([]); // email not taken
      }
      return Promise.resolve([]);
    });

    const result = await service.register({
      fullName: 'María González',
      email: 'maria@megastore.com',
      password: 'MegaStore2026!',
      nit: '1234567-8',
      phone: '+502 5555-1234',
    });

    expect(result.accessToken).toBe('mock-jwt-token');
    expect(result.user.email).toBe('maria@megastore.com');
    expect(result.user.roles).toEqual(['CLIENT']);
    expect(result.user.channel).toBe('WEB');
    expect(result.user.customerId).toBe('new-cust-123');
    expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
  });

  it('should throw ConflictException if email is already registered', async () => {
    mockDataSource.query.mockResolvedValue([{ id: 'existing-id' }]);

    await expect(
      service.register({
        fullName: 'Duplicated User',
        email: 'cliente@megastore.com',
        password: 'MegaStore2026!',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('should refresh access token with valid refresh token', async () => {
    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + 5);

    mockDataSource.query.mockImplementation((sql: string) => {
      if (sql.includes('FROM "identity"."sessions"')) {
        return Promise.resolve([
          {
            session_id: 's-1',
            user_id: 'u-1',
            expires_at: futureDate,
            revoked_at: null,
          },
        ]);
      }
      if (sql.includes('FROM "identity"."users"')) {
        return Promise.resolve([
          {
            id: 'u-1',
            email: 'cliente@megastore.com',
            identifier: '202010001',
            password_hash: testHash,
            full_name: 'Ana Morales',
            is_active: true,
            channel: 'WEB',
            customer_id: 'c-1',
            roles: ['CLIENT'],
          },
        ]);
      }
      return Promise.resolve([]);
    });

    const result = await service.refresh('raw-valid-token');
    expect(result.accessToken).toBe('mock-jwt-token');
    expect(result.user.email).toBe('cliente@megastore.com');
  });

  it('should reject revoked refresh token', async () => {
    mockDataSource.query.mockResolvedValue([
      {
        session_id: 's-1',
        user_id: 'u-1',
        expires_at: new Date(),
        revoked_at: new Date(),
      },
    ]);

    await expect(service.refresh('revoked-token')).rejects.toThrow(
      UnauthorizedException,
    );
  });
});

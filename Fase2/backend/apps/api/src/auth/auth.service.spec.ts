import { UnauthorizedException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { AuthService } from './auth.service.js';
import type { JwtService } from './security/jwt.service.js';
import { hashPassword } from './security/password-hasher.js';

describe('AuthService', () => {
  let service: AuthService;
  let mockDataSource: { query: ReturnType<typeof vi.fn> };
  let mockJwtService: { sign: ReturnType<typeof vi.fn>; verify: ReturnType<typeof vi.fn> };

  const testPassword = 'MegaStore2026!';
  const testHash = hashPassword(testPassword);

  beforeEach(() => {
    mockDataSource = { query: vi.fn() };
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

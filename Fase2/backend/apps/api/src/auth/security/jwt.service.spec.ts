import { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AuthTokenPayload } from '@sgo/contracts';
import { JwtService } from './jwt.service.js';

describe('JwtService', () => {
  let service: JwtService;

  beforeEach(() => {
    const configService = new ConfigService({
      JWT_SECRET: 'test-secret-key-1234567890',
    });
    service = new JwtService(configService);
  });

  it('should sign and verify a valid JWT token', () => {
    const payload: Omit<AuthTokenPayload, 'iat' | 'exp'> = {
      sub: 'u-123',
      email: 'test@megastore.com',
      fullName: 'Test User',
      roles: ['CLIENT'],
      channel: 'WEB',
      customerId: 'c-123',
    };

    const token = service.sign(payload, 300);
    expect(typeof token).toBe('string');
    expect(token.split('.')).toHaveLength(3);

    const verified = service.verify(token);
    expect(verified).not.toBeNull();
    expect(verified?.sub).toBe('u-123');
    expect(verified?.email).toBe('test@megastore.com');
    expect(verified?.roles).toEqual(['CLIENT']);
    expect(verified?.channel).toBe('WEB');
    expect(verified?.customerId).toBe('c-123');
  });

  it('should reject a tampered token', () => {
    const token = service.sign({
      sub: 'u-123',
      email: 'test@megastore.com',
      fullName: 'Test User',
      roles: ['CLIENT'],
      channel: 'WEB',
    });

    const parts = token.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({ sub: 'u-hacked', roles: ['ADMIN'] }),
    ).toString('base64url');
    const tamperedToken = `${parts[0]}.${tamperedPayload}.${parts[2]}`;

    expect(service.verify(tamperedToken)).toBeNull();
  });

  it('should reject an expired token', () => {
    const token = service.sign(
      {
        sub: 'u-123',
        email: 'test@megastore.com',
        fullName: 'Test User',
        roles: ['CLIENT'],
        channel: 'WEB',
      },
      -10, // expired 10 seconds ago
    );

    expect(service.verify(token)).toBeNull();
  });
});

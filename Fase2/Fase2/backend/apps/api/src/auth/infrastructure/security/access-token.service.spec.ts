import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AccessTokenService } from './access-token.service.js';

describe('AccessTokenService', () => {
  const jwtService = new JwtService({
    secret:
      'a-secure-test-secret-with-at-least-sixty-four-characters-1234567890',
    signOptions: { issuer: 'sgo-logic', audience: 'sgo-web' },
    verifyOptions: { issuer: 'sgo-logic', audience: 'sgo-web' },
  });
  const config = {
    getOrThrow: vi.fn((key: string) => {
      if (key === 'JWT_ACCESS_TTL_SECONDS') return 900;
      throw new Error(`Unexpected config key: ${key}`);
    }),
  };
  const service = new AccessTokenService(
    jwtService,
    config as unknown as ConfigService,
  );

  it('issues and verifies an access token with the expected identity claims', async () => {
    const issued = await service.issue({
      id: '3cb8f421-f8f5-4a62-a939-3bbf88cf6084',
      email: 'client@example.com',
      fullName: 'Client Example',
      roles: ['CLIENT'],
      channel: 'WEB',
      customerId: '031b97ee-606d-42a6-b806-0b72efe54a88',
    });

    const user = await service.verify(issued.token);

    expect(issued.expiresIn).toBe(900);
    expect(user).toEqual({
      id: '3cb8f421-f8f5-4a62-a939-3bbf88cf6084',
      email: 'client@example.com',
      fullName: 'Client Example',
      roles: ['CLIENT'],
      channel: 'WEB',
      customerId: '031b97ee-606d-42a6-b806-0b72efe54a88',
    });
  });

  it('rejects a JWT that is not explicitly an access token', async () => {
    const token = await jwtService.signAsync({
      sub: '3cb8f421-f8f5-4a62-a939-3bbf88cf6084',
      tokenType: 'refresh',
    });

    await expect(service.verify(token)).rejects.toThrow(
      'Invalid access token payload.',
    );
  });
});

import { ConfigService } from '@nestjs/config';
import type { IdentityAccount } from './domain/identity-account.js';
import { IdentityAlreadyExistsError } from './domain/identity.errors.js';
import {
  InvalidSessionError,
  ReusedRefreshTokenError,
} from './domain/session.errors.js';
import { AuthService } from './auth.service.js';
import { IdentityRepository } from './infrastructure/persistence/identity.repository.js';
import { SessionRepository } from './infrastructure/persistence/session.repository.js';
import { AccessTokenService } from './infrastructure/security/access-token.service.js';
import { PasswordHasher } from './infrastructure/security/password-hasher.js';
import { RefreshTokenService } from './infrastructure/security/refresh-token.service.js';

describe('AuthService', () => {
  const account: IdentityAccount = {
    id: '10a4f690-e876-4eeb-9970-54a4bc320b3c',
    email: 'client@example.com',
    fullName: 'Client Example',
    roles: ['CLIENT'],
    channel: 'WEB',
    customerId: 'bb710ef8-f14e-4383-8e33-15d732e0715b',
    passwordHash: 'argon-hash',
    isActive: true,
  };

  const identities = {
    createClient: vi.fn(),
    findAccountByIdentifier: vi.fn(),
    findAccountById: vi.fn(),
    toSummary: vi.fn((value: IdentityAccount) => {
      const {
        passwordHash: _passwordHash,
        isActive: _isActive,
        ...summary
      } = value;
      return summary;
    }),
  };
  const sessions = {
    create: vi.fn(),
    rotate: vi.fn(),
    revokeByTokenHash: vi.fn(),
  };
  const passwordHasher = { hash: vi.fn(), verify: vi.fn() };
  const refreshTokens = {
    generate: vi.fn(),
    hash: vi.fn((value: string) => `hash:${value}`),
  };
  const accessTokens = {
    issue: vi.fn(),
  };
  const config = {
    getOrThrow: vi.fn((key: string) => {
      if (key === 'AUTH_REFRESH_TTL_DAYS') return 7;
      throw new Error(`Unexpected config key: ${key}`);
    }),
  };

  const service = new AuthService(
    identities as unknown as IdentityRepository,
    sessions as unknown as SessionRepository,
    passwordHasher as unknown as PasswordHasher,
    refreshTokens as unknown as RefreshTokenService,
    accessTokens as unknown as AccessTokenService,
    config as unknown as ConfigService,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    identities.toSummary.mockImplementation((value: IdentityAccount) => {
      const {
        passwordHash: _passwordHash,
        isActive: _isActive,
        ...summary
      } = value;
      return summary;
    });
    accessTokens.issue.mockResolvedValue({
      token: 'access-token',
      expiresIn: 900,
    });
  });

  it('creates a persisted refresh session and returns only the access token to the client', async () => {
    identities.findAccountByIdentifier.mockResolvedValue(account);
    passwordHasher.verify.mockResolvedValue(true);
    refreshTokens.generate.mockReturnValue('refresh-token');

    const result = await service.login(
      { identifier: 'CLIENT@example.com', password: 'valid-password' },
      { userAgent: 'vitest', ipAddress: '127.0.0.1' },
    );

    expect(sessions.create).toHaveBeenCalledWith(
      account.id,
      'hash:refresh-token',
      expect.any(Date),
      { userAgent: 'vitest', ipAddress: '127.0.0.1' },
    );
    expect(result.refreshToken).toBe('refresh-token');
    expect(result.response).toMatchObject({
      accessToken: 'access-token',
      expiresIn: 900,
      user: { id: account.id, roles: ['CLIENT'] },
    });
    expect(result.response).not.toHaveProperty('refreshToken');
  });

  it('returns the same generic error for an unknown account and a wrong password', async () => {
    identities.findAccountByIdentifier.mockResolvedValue(null);
    await expect(
      service.login(
        { identifier: 'missing', password: 'invalid-password' },
        {},
      ),
    ).rejects.toMatchObject({
      status: 401,
      message: 'Credenciales incorrectas.',
    });

    identities.findAccountByIdentifier.mockResolvedValue(account);
    passwordHasher.verify.mockResolvedValue(false);
    await expect(
      service.login(
        { identifier: account.email, password: 'invalid-password' },
        {},
      ),
    ).rejects.toMatchObject({
      status: 401,
      message: 'Credenciales incorrectas.',
    });
  });

  it('registers a client and starts its session', async () => {
    passwordHasher.hash.mockResolvedValue('new-argon-hash');
    identities.createClient.mockResolvedValue(account);
    refreshTokens.generate.mockReturnValue('new-refresh-token');

    const result = await service.registerClient(
      {
        fullName: 'Client Example',
        email: 'CLIENT@example.com',
        password: 'a-valid-password',
        nit: 'CF',
      },
      { userAgent: 'vitest', ipAddress: '127.0.0.1' },
    );

    expect(passwordHasher.hash).toHaveBeenCalledWith('a-valid-password');
    expect(identities.createClient).toHaveBeenCalledWith({
      fullName: 'Client Example',
      email: 'CLIENT@example.com',
      passwordHash: 'new-argon-hash',
      nit: 'CF',
      cui: undefined,
      phone: undefined,
      address: undefined,
    });
    expect(result.response.user.roles).toEqual(['CLIENT']);
    expect(result.refreshToken).toBe('new-refresh-token');
  });

  it('reports duplicate client identity data as a conflict', async () => {
    passwordHasher.hash.mockResolvedValue('new-argon-hash');
    identities.createClient.mockRejectedValue(
      new IdentityAlreadyExistsError(),
    );

    await expect(
      service.registerClient(
        {
          fullName: 'Existing Client',
          email: 'client@example.com',
          password: 'a-valid-password',
        },
        {},
      ),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('rotates the refresh token before issuing another access token', async () => {
    refreshTokens.generate.mockReturnValue('next-refresh-token');
    sessions.rotate.mockResolvedValue({ userId: account.id });
    identities.findAccountById.mockResolvedValue(account);

    const result = await service.refresh('current-refresh-token', {});

    expect(sessions.rotate).toHaveBeenCalledWith(
      'hash:current-refresh-token',
      'hash:next-refresh-token',
      expect.any(Date),
      {},
    );
    expect(result.refreshToken).toBe('next-refresh-token');
  });

  it('reports refresh-token reuse as an unauthorized session', async () => {
    refreshTokens.generate.mockReturnValue('next-refresh-token');
    sessions.rotate.mockRejectedValue(new ReusedRefreshTokenError());

    await expect(service.refresh('replayed-token', {})).rejects.toMatchObject({
      status: 401,
      message: 'La sesión fue revocada porque se reutilizó un token anterior.',
    });
  });

  it('reports unknown or expired refresh sessions as unauthorized', async () => {
    refreshTokens.generate.mockReturnValue('next-refresh-token');
    sessions.rotate.mockRejectedValue(new InvalidSessionError());

    await expect(service.refresh('invalid-token', {})).rejects.toMatchObject({
      status: 401,
      message: 'La sesión es inválida o expiró.',
    });
  });

  it('makes logout idempotent and revokes a supplied refresh token', async () => {
    await service.logout();
    expect(sessions.revokeByTokenHash).not.toHaveBeenCalled();

    await service.logout('refresh-token');
    expect(sessions.revokeByTokenHash).toHaveBeenCalledWith(
      'hash:refresh-token',
    );
  });
});

import {
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PasswordHasher } from '@sgo/security';
import type {
  AuthenticationResponseDto,
  UserSummaryDto,
} from '@sgo/contracts';
import type { LoginInput } from './application/inputs/login.input.js';
import type { RegisterClientInput } from './application/inputs/register-client.input.js';
import {
  IDENTITY_REPOSITORY,
  type IdentityRepositoryPort,
} from './application/ports/identity-repository.port.js';
import {
  SESSION_REPOSITORY,
  type SessionMetadata,
  type SessionRepositoryPort,
} from './application/ports/session-repository.port.js';
import type { IdentityAccount } from './domain/identity-account.js';
import { IdentityAlreadyExistsError } from './domain/identity.errors.js';
import {
  InvalidSessionError,
  ReusedRefreshTokenError,
} from './domain/session.errors.js';
import { AccessTokenService } from './infrastructure/security/access-token.service.js';
import { RefreshTokenService } from './infrastructure/security/refresh-token.service.js';

export interface AuthenticationResult {
  response: AuthenticationResponseDto;
  refreshToken: string;
}

@Injectable()
export class AuthService {
  private readonly refreshTtlDays: number;

  constructor(
    @Inject(IDENTITY_REPOSITORY)
    private readonly identities: IdentityRepositoryPort,
    @Inject(SESSION_REPOSITORY)
    private readonly sessions: SessionRepositoryPort,
    private readonly passwordHasher: PasswordHasher,
    private readonly refreshTokens: RefreshTokenService,
    private readonly accessTokens: AccessTokenService,
    configService: ConfigService,
  ) {
    this.refreshTtlDays = configService.getOrThrow<number>(
      'AUTH_REFRESH_TTL_DAYS',
    );
  }

  async login(
    dto: LoginInput,
    metadata: SessionMetadata,
  ): Promise<AuthenticationResult> {
    const account = await this.identities.findAccountByIdentifier(
      dto.identifier,
    );
    const passwordMatches = account
      ? await this.verifyPasswordSafely(account.passwordHash, dto.password)
      : false;

    if (
      !account ||
      !account.isActive ||
      !passwordMatches ||
      account.roles.length === 0
    ) {
      throw this.invalidCredentials();
    }

    return this.startSession(account, metadata);
  }

  async registerClient(
    dto: RegisterClientInput,
    metadata: SessionMetadata,
  ): Promise<AuthenticationResult> {
    const passwordHash = await this.passwordHasher.hash(dto.password);

    try {
      const account = await this.identities.createClient({
        email: dto.email,
        fullName: dto.fullName,
        passwordHash,
        nit: dto.nit,
        cui: dto.cui,
        phone: dto.phone,
        address: dto.address,
      });
      return this.startSession(account, metadata);
    } catch (error) {
      if (error instanceof IdentityAlreadyExistsError) {
        throw new ConflictException(
          'Ya existe una cuenta con el correo o CUI proporcionado.',
        );
      }
      throw error;
    }
  }

  async refresh(
    currentRefreshToken: string,
    metadata: SessionMetadata,
  ): Promise<AuthenticationResult> {
    const nextRefreshToken = this.refreshTokens.generate();

    try {
      const rotation = await this.sessions.rotate(
        this.refreshTokens.hash(currentRefreshToken),
        this.refreshTokens.hash(nextRefreshToken),
        this.refreshExpiration(),
        metadata,
      );
      const account = await this.identities.findAccountById(rotation.userId);

      if (!account || !account.isActive || account.roles.length === 0) {
        await this.sessions.revokeByTokenHash(
          this.refreshTokens.hash(nextRefreshToken),
        );
        throw new UnauthorizedException('La cuenta ya no está disponible.');
      }

      return {
        response: await this.authenticationResponse(
          this.toSummary(account),
        ),
        refreshToken: nextRefreshToken,
      };
    } catch (error) {
      if (error instanceof ReusedRefreshTokenError) {
        throw new UnauthorizedException(
          'La sesión fue revocada porque se reutilizó un token anterior.',
        );
      }
      if (error instanceof InvalidSessionError) {
        throw new UnauthorizedException('La sesión es inválida o expiró.');
      }
      throw error;
    }
  }

  async logout(refreshToken?: string): Promise<void> {
    if (!refreshToken) {
      return;
    }
    await this.sessions.revokeByTokenHash(
      this.refreshTokens.hash(refreshToken),
    );
  }

  async getCurrentUser(userId: string): Promise<UserSummaryDto> {
    const account = await this.identities.findAccountById(userId);
    if (!account || !account.isActive) {
      throw new UnauthorizedException('La cuenta ya no está disponible.');
    }
    return this.toSummary(account);
  }

  private async authenticationResponse(
    user: UserSummaryDto,
  ): Promise<AuthenticationResponseDto> {
    const accessToken = await this.accessTokens.issue(user);
    return {
      accessToken: accessToken.token,
      expiresIn: accessToken.expiresIn,
      user,
    };
  }

  private async startSession(
    account: IdentityAccount,
    metadata: SessionMetadata,
  ): Promise<AuthenticationResult> {
    const refreshToken = this.refreshTokens.generate();
    await this.sessions.create(
      account.id,
      this.refreshTokens.hash(refreshToken),
      this.refreshExpiration(),
      metadata,
    );

    return {
      response: await this.authenticationResponse(
        this.toSummary(account),
      ),
      refreshToken,
    };
  }

  private refreshExpiration(): Date {
    return new Date(Date.now() + this.refreshTtlDays * 24 * 60 * 60 * 1_000);
  }

  private toSummary(account: IdentityAccount): UserSummaryDto {
    return {
      id: account.id,
      email: account.email,
      fullName: account.fullName,
      roles: account.roles,
      channel: account.channel,
      customerId: account.customerId,
    };
  }

  private async verifyPasswordSafely(
    passwordHash: string,
    password: string,
  ): Promise<boolean> {
    try {
      return await this.passwordHasher.verify(passwordHash, password);
    } catch {
      return false;
    }
  }

  private invalidCredentials(): UnauthorizedException {
    return new UnauthorizedException('Credenciales incorrectas.');
  }
}

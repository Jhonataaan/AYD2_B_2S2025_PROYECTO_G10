import { createHash, randomBytes } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import type {
  ChannelName,
  LoginRequestDto,
  LoginResponseDto,
  RegisterCustomerDto,
  RoleName,
  UserSummaryDto,
} from '@sgo/contracts';
import { ROLES } from '@sgo/contracts';
import { JwtService } from './security/jwt.service.js';
import { hashPassword, verifyPassword } from './security/password-hasher.js';

interface UserDbRow {
  id: string;
  email: string;
  identifier: string | null;
  password_hash: string;
  full_name: string;
  is_active: boolean;
  channel: ChannelName;
  customer_id: string | null;
  roles: RoleName[];
}

@Injectable()
export class AuthService {
  private readonly ACCESS_TOKEN_TTL_SECONDS = 900; // 15 minutos
  private readonly REFRESH_TOKEN_TTL_DAYS = 7;

  constructor(
    private readonly dataSource: DataSource,
    private readonly jwtService: JwtService,
  ) {}

  async register(
    dto: RegisterCustomerDto,
    userAgent?: string,
    ipAddress?: string,
  ): Promise<LoginResponseDto> {
    const normalizedEmail = dto.email.trim().toLowerCase();

    // Check if email already exists
    const existing = await this.dataSource.query(
      `SELECT "id" FROM "identity"."users" WHERE LOWER("email") = $1 LIMIT 1;`,
      [normalizedEmail],
    );

    if (existing && existing.length > 0) {
      throw new ConflictException('El correo electrónico ya se encuentra registrado.');
    }

    const passwordHash = hashPassword(dto.password);

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    let userId: string;
    let customerId: string;

    try {
      // 1. Insert user
      const userRes = await queryRunner.query(
        `INSERT INTO "identity"."users" ("email", "password_hash", "full_name", "channel", "is_active")
         VALUES ($1, $2, $3, $4, true)
         RETURNING "id";`,
        [normalizedEmail, passwordHash, dto.fullName.trim(), 'WEB'],
      );
      userId = userRes[0].id;

      // 2. Insert user_role as CLIENT (strictly CLIENT)
      await queryRunner.query(
        `INSERT INTO "identity"."user_roles" ("user_id", "role_id")
         VALUES ($1, $2);`,
        [userId, ROLES.CLIENT],
      );

      // 3. Insert customer profile
      const custRes = await queryRunner.query(
        `INSERT INTO "identity"."customers" ("user_id", "nit", "cui", "phone", "address")
         VALUES ($1, $2, $3, $4, $5)
         RETURNING "id";`,
        [
          userId,
          dto.nit?.trim() || 'CF',
          dto.cui?.trim() || null,
          dto.phone?.trim() || null,
          dto.address?.trim() || null,
        ],
      );
      customerId = custRes[0].id;

      await queryRunner.commitTransaction();
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }

    const userSummary: UserSummaryDto = {
      id: userId,
      email: normalizedEmail,
      fullName: dto.fullName.trim(),
      roles: [ROLES.CLIENT],
      channel: 'WEB',
      customerId,
    };

    const accessToken = this.jwtService.sign(
      {
        sub: userId,
        email: normalizedEmail,
        fullName: dto.fullName.trim(),
        roles: [ROLES.CLIENT],
        channel: 'WEB',
        customerId,
      },
      this.ACCESS_TOKEN_TTL_SECONDS,
    );

    const rawRefreshToken = randomBytes(32).toString('hex');
    const refreshTokenHash = this.hashRefreshToken(rawRefreshToken);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + this.REFRESH_TOKEN_TTL_DAYS);

    await this.dataSource.query(
      `INSERT INTO "identity"."sessions" ("user_id", "refresh_token_hash", "user_agent", "ip_address", "expires_at")
       VALUES ($1, $2, $3, $4, $5);`,
      [userId, refreshTokenHash, userAgent ?? null, ipAddress ?? null, expiresAt],
    );

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      expiresIn: this.ACCESS_TOKEN_TTL_SECONDS,
      user: userSummary,
    };
  }

  async login(
    dto: LoginRequestDto,
    userAgent?: string,
    ipAddress?: string,
  ): Promise<LoginResponseDto> {
    const user = await this.findUserByCredentials(dto.usernameOrEmail);

    if (!user || !user.is_active) {
      throw new UnauthorizedException('Credenciales incorrectas o usuario inactivo');
    }

    const isPasswordValid = verifyPassword(dto.password, user.password_hash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Credenciales incorrectas');
    }

    const userSummary: UserSummaryDto = {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      roles: user.roles,
      channel: user.channel,
      customerId: user.customer_id ?? undefined,
      identifier: user.identifier ?? undefined,
    };

    const accessToken = this.jwtService.sign(
      {
        sub: user.id,
        email: user.email,
        fullName: user.full_name,
        roles: user.roles,
        channel: user.channel,
        customerId: user.customer_id ?? undefined,
      },
      this.ACCESS_TOKEN_TTL_SECONDS,
    );

    const rawRefreshToken = randomBytes(32).toString('hex');
    const refreshTokenHash = this.hashRefreshToken(rawRefreshToken);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + this.REFRESH_TOKEN_TTL_DAYS);

    await this.dataSource.query(
      `INSERT INTO "identity"."sessions" ("user_id", "refresh_token_hash", "user_agent", "ip_address", "expires_at")
       VALUES ($1, $2, $3, $4, $5);`,
      [user.id, refreshTokenHash, userAgent ?? null, ipAddress ?? null, expiresAt],
    );

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      expiresIn: this.ACCESS_TOKEN_TTL_SECONDS,
      user: userSummary,
    };
  }

  async refresh(refreshToken: string): Promise<{
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    user: UserSummaryDto;
  }> {
    const tokenHash = this.hashRefreshToken(refreshToken);

    const sessions = await this.dataSource.query(
      `SELECT s."id" AS session_id, s."user_id", s."expires_at", s."revoked_at"
       FROM "identity"."sessions" s
       WHERE s."refresh_token_hash" = $1
       ORDER BY s."created_at" DESC
       LIMIT 1;`,
      [tokenHash],
    );

    if (!sessions || sessions.length === 0) {
      throw new UnauthorizedException('Sesión inválida o token de refresco no reconocido');
    }

    const session = sessions[0];
    if (session.revoked_at) {
      throw new UnauthorizedException('La sesión ha sido revocada');
    }

    if (new Date(session.expires_at) < new Date()) {
      throw new UnauthorizedException('El token de refresco ha expirado');
    }

    const user = await this.findUserById(session.user_id);
    if (!user || !user.is_active) {
      throw new UnauthorizedException('Usuario no encontrado o inactivo');
    }

    const userSummary: UserSummaryDto = {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      roles: user.roles,
      channel: user.channel,
      customerId: user.customer_id ?? undefined,
      identifier: user.identifier ?? undefined,
    };

    const accessToken = this.jwtService.sign(
      {
        sub: user.id,
        email: user.email,
        fullName: user.full_name,
        roles: user.roles,
        channel: user.channel,
        customerId: user.customer_id ?? undefined,
      },
      this.ACCESS_TOKEN_TTL_SECONDS,
    );

    return {
      accessToken,
      refreshToken,
      expiresIn: this.ACCESS_TOKEN_TTL_SECONDS,
      user: userSummary,
    };
  }

  async logout(refreshToken?: string, userId?: string): Promise<{ message: string }> {
    if (refreshToken) {
      const tokenHash = this.hashRefreshToken(refreshToken);
      await this.dataSource.query(
        `UPDATE "identity"."sessions" SET "revoked_at" = NOW() WHERE "refresh_token_hash" = $1;`,
        [tokenHash],
      );
    } else if (userId) {
      await this.dataSource.query(
        `UPDATE "identity"."sessions" SET "revoked_at" = NOW() WHERE "user_id" = $1 AND "revoked_at" IS NULL;`,
        [userId],
      );
    }

    return { message: 'Sesión cerrada correctamente' };
  }

  async getMe(userId: string): Promise<UserSummaryDto> {
    const user = await this.findUserById(userId);
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    return {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      roles: user.roles,
      channel: user.channel,
      customerId: user.customer_id ?? undefined,
      identifier: user.identifier ?? undefined,
    };
  }

  private async findUserByCredentials(usernameOrEmail: string): Promise<UserDbRow | null> {
    const rows = await this.dataSource.query(
      `SELECT 
        u."id",
        u."email",
        u."identifier",
        u."password_hash",
        u."full_name",
        u."is_active",
        u."channel",
        c."id" AS customer_id,
        COALESCE(
          array_agg(ur."role_id") FILTER (WHERE ur."role_id" IS NOT NULL),
          ARRAY[]::VARCHAR[]
        ) AS roles
      FROM "identity"."users" u
      LEFT JOIN "identity"."customers" c ON c."user_id" = u."id"
      LEFT JOIN "identity"."user_roles" ur ON ur."user_id" = u."id"
      WHERE LOWER(u."email") = LOWER($1) OR LOWER(u."identifier") = LOWER($1)
      GROUP BY u."id", c."id"
      LIMIT 1;`,
      [usernameOrEmail.trim()],
    );

    return rows && rows.length > 0 ? (rows[0] as UserDbRow) : null;
  }

  private async findUserById(userId: string): Promise<UserDbRow | null> {
    const rows = await this.dataSource.query(
      `SELECT 
        u."id",
        u."email",
        u."identifier",
        u."password_hash",
        u."full_name",
        u."is_active",
        u."channel",
        c."id" AS customer_id,
        COALESCE(
          array_agg(ur."role_id") FILTER (WHERE ur."role_id" IS NOT NULL),
          ARRAY[]::VARCHAR[]
        ) AS roles
      FROM "identity"."users" u
      LEFT JOIN "identity"."customers" c ON c."user_id" = u."id"
      LEFT JOIN "identity"."user_roles" ur ON ur."user_id" = u."id"
      WHERE u."id" = $1
      GROUP BY u."id", c."id"
      LIMIT 1;`,
      [userId],
    );

    return rows && rows.length > 0 ? (rows[0] as UserDbRow) : null;
  }

  private hashRefreshToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}

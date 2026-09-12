import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PasswordHasher } from '@sgo/security';
import { IDENTITY_REPOSITORY } from './application/ports/identity-repository.port.js';
import { SESSION_REPOSITORY } from './application/ports/session-repository.port.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { OwnershipGuard } from './guards/ownership.guard.js';
import { RolesGuard } from './guards/roles.guard.js';
import { RefreshCookieService } from './infrastructure/http/refresh-cookie.service.js';
import { CustomerEntity } from './infrastructure/persistence/customer.entity.js';
import { IdentityRepository } from './infrastructure/persistence/identity.repository.js';
import { RoleEntity } from './infrastructure/persistence/role.entity.js';
import { SessionEntity } from './infrastructure/persistence/session.entity.js';
import { SessionRepository } from './infrastructure/persistence/session.repository.js';
import { UserEntity } from './infrastructure/persistence/user.entity.js';
import { UserRoleEntity } from './infrastructure/persistence/user-role.entity.js';
import { AccessTokenService } from './infrastructure/security/access-token.service.js';
import { RefreshTokenService } from './infrastructure/security/refresh-token.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      UserEntity,
      CustomerEntity,
      RoleEntity,
      UserRoleEntity,
      SessionEntity,
    ]),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('JWT_SECRET'),
        signOptions: {
          issuer: 'sgo-logic',
          audience: 'sgo-web',
        },
        verifyOptions: {
          issuer: 'sgo-logic',
          audience: 'sgo-web',
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    IdentityRepository,
    SessionRepository,
    PasswordHasher,
    RefreshTokenService,
    AccessTokenService,
    JwtAuthGuard,
    RolesGuard,
    OwnershipGuard,
    RefreshCookieService,
    { provide: IDENTITY_REPOSITORY, useExisting: IdentityRepository },
    { provide: SESSION_REPOSITORY, useExisting: SessionRepository },
  ],
  exports: [AccessTokenService, JwtAuthGuard, RolesGuard, OwnershipGuard],
})
export class AuthModule {}

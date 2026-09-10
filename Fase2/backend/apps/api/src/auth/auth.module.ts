import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { OwnershipGuard } from './guards/ownership.guard.js';
import { RolesGuard } from './guards/roles.guard.js';
import { JwtService } from './security/jwt.service.js';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtService,
    JwtAuthGuard,
    RolesGuard,
    OwnershipGuard,
  ],
  exports: [
    AuthService,
    JwtService,
    JwtAuthGuard,
    RolesGuard,
    OwnershipGuard,
  ],
})
export class AuthModule {}

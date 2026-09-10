import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AuthTokenPayload, AuthUserContext } from '@sgo/contracts';
import { JwtService } from '../security/jwt.service.js';

export interface AuthenticatedRequest extends Request {
  user?: AuthUserContext;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = request.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Token de autorización no proporcionado o formato inválido');
    }

    const token = authHeader.slice(7).trim();
    const payload = this.jwtService.verify<AuthTokenPayload>(token);

    if (!payload) {
      throw new UnauthorizedException('Token de autorización inválido o expirado');
    }

    request.user = {
      id: payload.sub,
      email: payload.email,
      fullName: payload.fullName,
      roles: payload.roles,
      channel: payload.channel,
      customerId: payload.customerId,
    };

    return true;
  }
}

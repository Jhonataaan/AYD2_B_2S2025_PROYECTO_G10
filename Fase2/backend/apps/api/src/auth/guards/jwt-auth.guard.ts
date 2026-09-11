import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthUserContext } from '@sgo/contracts';
import type { Request } from 'express';
import { AccessTokenService } from '../infrastructure/security/access-token.service.js';

type AuthenticatedRequest = Request & { user?: AuthUserContext };

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly accessTokens: AccessTokenService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = this.extractBearerToken(request);
    if (!token) {
      throw new UnauthorizedException('Se requiere un access token.');
    }

    try {
      request.user = await this.accessTokens.verify(token);
      return true;
    } catch {
      throw new UnauthorizedException('El access token es inválido o expiró.');
    }
  }

  private extractBearerToken(request: Request): string | undefined {
    const [scheme, token] =
      request.headers.authorization?.trim().split(/\s+/) ?? [];
    return scheme?.toLowerCase() === 'bearer' && token ? token : undefined;
  }
}

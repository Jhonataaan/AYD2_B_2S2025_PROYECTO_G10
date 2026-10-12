import {
  Controller,
  Header,
  Req,
  Sse,
  UnauthorizedException,
  UseGuards,
  type MessageEvent,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUserContext } from '@sgo/contracts';
import type { Request } from 'express';
import type { Observable } from 'rxjs';
import { CurrentUser } from '../../auth/decorators/current-user.decorator.js';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../auth/guards/roles.guard.js';
import { NotificationStreamService } from './notification-stream.service.js';

@ApiTags('Notificaciones')
@ApiBearerAuth()
@Controller('account/notifications')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('CLIENT')
export class NotificationStreamController {
  constructor(private readonly streams: NotificationStreamService) {}

  @Sse('stream')
  @Header('X-Accel-Buffering', 'no')
  @ApiOperation({ summary: 'Recibir avisos de cambio del historial propio' })
  stream(
    @CurrentUser() user: AuthUserContext,
    @Req() request: Request,
  ): Observable<MessageEvent> {
    return this.streams.open(
      user.id,
      readVerifiedTokenExpiry(request, user.id),
    );
  }
}

/** El guard ya validó firma, audiencia y emisor; aquí solo se lee su expiración. */
function readVerifiedTokenExpiry(request: Request, userId: string): number {
  try {
    const token = request.headers.authorization?.trim().split(/\s+/)[1];
    const encodedPayload = token?.split('.')[1];
    if (!encodedPayload) throw new Error();
    const payload: unknown = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    );
    if (
      typeof payload !== 'object' ||
      payload === null ||
      !('sub' in payload) ||
      payload.sub !== userId ||
      !('exp' in payload) ||
      typeof payload.exp !== 'number' ||
      !Number.isFinite(payload.exp)
    )
      throw new Error();
    return payload.exp * 1_000;
  } catch {
    throw new UnauthorizedException(
      'El access token no contiene una expiración válida.',
    );
  }
}

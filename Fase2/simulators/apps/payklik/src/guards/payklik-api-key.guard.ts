import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';

export const DEFAULT_PAYKLIK_API_KEY = 'payklik-demo-key';

/** Credencial de demostración: `Authorization: Bearer <PAYKLIK_API_KEY>`. */
@Injectable()
export class PayklikApiKeyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string | undefined> }>();
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    const expected = process.env.PAYKLIK_API_KEY || DEFAULT_PAYKLIK_API_KEY;

    if (scheme !== 'Bearer' || !token || !safeEqual(token, expected)) {
      throw new UnauthorizedException({
        code: 'INVALID_API_KEY',
        message: 'La credencial de PayKlik es inválida o no fue enviada.',
      });
    }
    return true;
  }
}

function safeEqual(received: string, expected: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(received), digest(expected));
}

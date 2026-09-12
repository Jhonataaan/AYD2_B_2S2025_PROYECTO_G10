import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthTokenPayload } from '@sgo/contracts';

@Injectable()
export class JwtService {
  private readonly secret: string;

  constructor(private readonly configService: ConfigService) {
    this.secret =
      this.configService.get<string>('JWT_SECRET') ??
      'sgo-super-secret-jwt-key-2026-megastore-production-ready';
  }

  sign(payload: Omit<AuthTokenPayload, 'iat' | 'exp'>, expiresInSeconds = 900): string {
    const now = Math.floor(Date.now() / 1000);
    const fullPayload: AuthTokenPayload = {
      ...payload,
      iat: now,
      exp: now + expiresInSeconds,
    };

    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
    const signature = this.createSignature(`${header}.${body}`);

    return `${header}.${body}.${signature}`;
  }

  verify<T = AuthTokenPayload>(token: string): T | null {
    try {
      const parts = token.split('.');
      if (parts.length !== 3) {
        return null;
      }
      const [header, body, signature] = parts;
      const expectedSignature = this.createSignature(`${header}.${body}`);

      const sigBuffer = Buffer.from(signature);
      const expSigBuffer = Buffer.from(expectedSignature);

      if (sigBuffer.length !== expSigBuffer.length || !timingSafeEqual(sigBuffer, expSigBuffer)) {
        return null;
      }

      const decodedPayload = JSON.parse(
        Buffer.from(body, 'base64url').toString('utf8'),
      ) as T & { exp?: number };

      if (decodedPayload.exp && decodedPayload.exp < Math.floor(Date.now() / 1000)) {
        return null;
      }

      return decodedPayload;
    } catch {
      return null;
    }
  }

  private createSignature(data: string): string {
    return createHmac('sha256', this.secret).update(data).digest('base64url');
  }
}

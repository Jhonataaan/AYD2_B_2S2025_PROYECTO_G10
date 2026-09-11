import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CookieOptions, Request, Response } from 'express';

@Injectable()
export class RefreshCookieService {
  private readonly name = 'sgo_refresh_token';
  private readonly options: CookieOptions;
  private readonly clearOptions: CookieOptions;

  constructor(configService: ConfigService) {
    const production =
      configService.getOrThrow<string>('NODE_ENV') === 'production';
    const ttlDays = configService.getOrThrow<number>('AUTH_REFRESH_TTL_DAYS');

    this.options = {
      httpOnly: true,
      secure: production,
      sameSite: 'strict',
      path: '/api/auth',
      maxAge: ttlDays * 24 * 60 * 60 * 1_000,
    };
    this.clearOptions = {
      httpOnly: true,
      secure: production,
      sameSite: 'strict',
      path: '/api/auth',
    };
  }

  read(request: Request): string | undefined {
    const value = request.cookies?.[this.name];
    return typeof value === 'string' && value.length > 0 ? value : undefined;
  }

  write(response: Response, token: string): void {
    response.cookie(this.name, token, this.options);
  }

  clear(response: Response): void {
    response.clearCookie(this.name, this.clearOptions);
  }
}

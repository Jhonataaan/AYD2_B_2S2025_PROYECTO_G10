import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { AuthUserContext, UserSummaryDto } from '@sgo/contracts';
import { randomUUID } from 'node:crypto';

export interface IssuedAccessToken {
  token: string;
  expiresIn: number;
}

interface AccessTokenPayload extends Omit<UserSummaryDto, 'id'> {
  sub: string;
  tokenType: 'access';
  jti: string;
  iat?: number;
  exp?: number;
  iss?: string;
  aud?: string | string[];
}

@Injectable()
export class AccessTokenService {
  private readonly expiresIn: number;

  constructor(
    private readonly jwtService: JwtService,
    configService: ConfigService,
  ) {
    this.expiresIn = configService.getOrThrow<number>('JWT_ACCESS_TTL_SECONDS');
  }

  async issue(user: UserSummaryDto): Promise<IssuedAccessToken> {
    const payload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      fullName: user.fullName,
      roles: user.roles,
      channel: user.channel,
      customerId: user.customerId,
      tokenType: 'access',
      jti: randomUUID(),
    };

    const token = await this.jwtService.signAsync(payload, {
      expiresIn: this.expiresIn,
    });

    return {
      token,
      expiresIn: this.expiresIn,
    };
  }

  async verify(token: string): Promise<AuthUserContext> {
    const payload =
      await this.jwtService.verifyAsync<AccessTokenPayload>(token);
    if (payload.tokenType !== 'access' || !payload.sub) {
      throw new Error('Invalid access token payload.');
    }

    return {
      id: payload.sub,
      email: payload.email,
      fullName: payload.fullName,
      roles: payload.roles,
      channel: payload.channel,
      customerId: payload.customerId,
    };
  }
}

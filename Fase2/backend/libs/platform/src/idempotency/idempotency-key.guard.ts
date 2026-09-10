import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { REQUIRE_IDEMPOTENCY_KEY } from './require-idempotency-key.decorator.js';

@Injectable()
export class IdempotencyKeyGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<boolean>(
      REQUIRE_IDEMPOTENCY_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const value = request.header('idempotency-key')?.trim();
    if (!value || !/^[\x21-\x7e]{8,128}$/.test(value)) {
      throw new BadRequestException(
        'Idempotency-Key must contain 8 to 128 printable characters.',
      );
    }
    return true;
  }
}

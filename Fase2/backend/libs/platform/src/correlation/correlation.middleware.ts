import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export interface CorrelatedRequest extends Request {
  correlationId: string;
}

@Injectable()
export class CorrelationMiddleware implements NestMiddleware {
  use(request: CorrelatedRequest, response: Response, next: NextFunction) {
    const candidate = request.header('x-correlation-id')?.trim();
    request.correlationId = isValidCorrelationId(candidate)
      ? candidate
      : randomUUID();
    response.setHeader('x-correlation-id', request.correlationId);
    next();
  }
}

function isValidCorrelationId(value: string | undefined): value is string {
  return Boolean(value && /^[a-zA-Z0-9._:-]{8,128}$/.test(value));
}

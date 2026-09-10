import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import type { CorrelatedRequest } from '../correlation/correlation.middleware.js';
import type { ProblemDetailsModel } from './problem-details.model.js';

@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<CorrelatedRequest>();
    const response = http.getResponse<Response>();
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    const exceptionResponse =
      exception instanceof HttpException ? exception.getResponse() : undefined;

    if (status >= 500) {
      this.logger.error(
        `Unhandled error ${request.method} ${request.originalUrl}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    const details: ProblemDetailsModel = {
      type: `https://httpstatuses.com/${status}`,
      title: titleFor(status, exceptionResponse),
      status,
      detail: detailFor(status, exceptionResponse),
      instance: request.originalUrl,
      method: request.method,
      correlationId: request.correlationId,
      timestamp: new Date().toISOString(),
      ...(validationErrors(exceptionResponse)
        ? { errors: validationErrors(exceptionResponse) }
        : {}),
    };

    response.status(status).type('application/problem+json').json(details);
  }
}

function titleFor(status: number, body: unknown): string {
  if (typeof body === 'object' && body !== null && 'error' in body) {
    const error = (body as { error?: unknown }).error;
    if (typeof error === 'string') return error;
  }
  return status === 500 ? 'Internal Server Error' : `HTTP ${status}`;
}

function detailFor(status: number, body: unknown): string {
  if (status === 500) return 'An unexpected error occurred.';
  if (typeof body === 'string') return body;
  if (typeof body === 'object' && body !== null && 'message' in body) {
    const message = (body as { message?: unknown }).message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message)) return 'Request validation failed.';
  }
  return `The request failed with status ${status}.`;
}

function validationErrors(body: unknown): unknown | undefined {
  if (typeof body !== 'object' || body === null || !('message' in body)) {
    return undefined;
  }
  const message = (body as { message?: unknown }).message;
  return Array.isArray(message) ? message : undefined;
}

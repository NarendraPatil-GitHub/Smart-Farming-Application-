import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { FoundationConfigError } from '../config/foundation-config.service';
import { FoundationMigrationError } from '../database/migration-runner.service';

export interface Rfc9457ProblemDetails {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail: string;
  readonly errorCode: string;
  readonly instance: string;
  readonly traceId: string;
  readonly timestamp: string;
}

const HTTP_STATUS_TITLES: Readonly<Record<number, string>> = {
  [HttpStatus.BAD_REQUEST]: 'Bad Request',
  [HttpStatus.UNAUTHORIZED]: 'Unauthorized',
  [HttpStatus.FORBIDDEN]: 'Forbidden',
  [HttpStatus.NOT_FOUND]: 'Resource Not Found',
  [HttpStatus.CONFLICT]: 'Conflict',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'Unprocessable Domain Rule',
  [HttpStatus.TOO_MANY_REQUESTS]: 'Rate Limit Exceeded',
  [HttpStatus.INTERNAL_SERVER_ERROR]: 'Internal Server Error',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'Service Unavailable',
};

/**
 * WU-P0-29 RFC 9457 Problem Details Exception Filter
 * Formats all unhandled and HTTP exceptions into canonical RFC 9457
 * `application/problem+json` envelopes per DOC-API-001.
 */
@Catch()
export class Rfc9457ProblemDetailsFilter implements ExceptionFilter {
  public catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let detail = 'An unexpected internal error occurred.';
    let errorCode = 'ERR_INTERNAL_SERVER_ERROR';
    let title = HTTP_STATUS_TITLES[status] ?? 'Internal Server Error';

    if (exception instanceof FoundationConfigError) {
      status = HttpStatus.INTERNAL_SERVER_ERROR;
      detail = exception.message;
      errorCode = exception.errorCode;
      title = 'Configuration Safety Guard Violation';
    } else if (exception instanceof FoundationMigrationError) {
      status = HttpStatus.INTERNAL_SERVER_ERROR;
      detail = exception.message;
      errorCode = exception.errorCode;
      title = 'Database Migration Integrity Violation';
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      title = HTTP_STATUS_TITLES[status] ?? exception.name;
      const body = exception.getResponse();
      if (typeof body === 'string') {
        detail = body;
      } else if (body && typeof body === 'object') {
        const record = body as Record<string, unknown>;
        if (typeof record.detail === 'string') {
          detail = record.detail;
        } else if (typeof record.message === 'string') {
          detail = record.message;
        } else if (Array.isArray(record.message)) {
          detail = record.message.join('; ');
        }
        if (typeof record.errorCode === 'string') {
          errorCode = record.errorCode;
        } else if (status === HttpStatus.NOT_FOUND) {
          errorCode = 'ERR_RESOURCE_NOT_FOUND';
        } else if (status === HttpStatus.UNPROCESSABLE_ENTITY) {
          errorCode = 'ERR_UNPROCESSABLE_ENTITY';
        } else if (status === HttpStatus.BAD_REQUEST) {
          errorCode = 'ERR_BAD_REQUEST';
        }
        if (typeof record.title === 'string') {
          title = record.title;
        }
      }
    } else if (exception instanceof Error) {
      detail = exception.message;
    }

    const headerTraceId = request.headers['x-trace-id'];
    const traceId =
      typeof headerTraceId === 'string' && headerTraceId.trim().length > 0
        ? headerTraceId.trim()
        : '00000000-0000-4000-8000-000000000000';

    const problem: Rfc9457ProblemDetails = {
      type: `https://krishisetu.gov.in/problems/${errorCode.toLowerCase().replace(/_/g, '-')}`,
      title,
      status,
      detail,
      errorCode,
      instance: request.originalUrl || request.url || '/',
      traceId,
      timestamp: new Date().toISOString(),
    };

    response
      .status(status)
      .setHeader('Content-Type', 'application/problem+json; charset=utf-8')
      .json(problem);
  }
}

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
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'Media File Too Large',
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: 'Unsupported Media Format',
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

    const rawLocale = String(request.headers['x-locale'] ?? 'en')
      .trim()
      .toLowerCase();
    const locale: 'en' | 'hi' | 'mr' =
      rawLocale === 'hi' || rawLocale === 'mr' ? rawLocale : 'en';

    const localizedTransientMessage = (isWriteInterrupted: boolean): string => {
      if (isWriteInterrupted) {
        if (locale === 'hi') {
          return 'आपके बदलाव सहेजते समय डेटाबेस कनेक्शन बाधित हुआ। कृपया दोबारा कोशिश करने से पहले रिफ्रेश करके जांचें।';
        }
        if (locale === 'mr') {
          return 'तुमचे बदल जतन करताना डेटाबेस संपर्क खंडित झाला. पुन्हा प्रयत्न करण्यापूर्वी कृपया रिफ्रेश करून तपासा.';
        }
        return 'The database connection was interrupted while saving your changes. Please refresh and check before retrying.';
      }
      if (locale === 'hi') {
        return 'फार्म डेटाबेस से कनेक्शन अस्थायी रूप से बाधित हुआ था। कृपया कुछ पल बाद पुनः प्रयास करें।';
      }
      if (locale === 'mr') {
        return 'शेत डेटाबेसशी संपर्क तात्पुरता खंडित झाला होता. कृपया काही क्षणांनी पुन्हा प्रयत्न करा.';
      }
      return 'The connection to the farm database was briefly interrupted. Please tap Retry in a moment.';
    };

    const isTransientSocketOrDbPattern = (
      codeStr: string,
      msgStr: string
    ): boolean =>
      [
        'ECONNRESET',
        'EPIPE',
        'ETIMEDOUT',
        'ECONNREFUSED',
        '57P01',
        '57P02',
        '57P03',
        '08000',
        '08003',
        '08006',
        '53300',
        'ERR_DB_COMMIT_INTERRUPTED',
        'ERR_DB_WRITE_INTERRUPTED',
      ].includes(codeStr) ||
      /read ECONNRESET|write EPIPE|Connection terminated|Client has encountered a connection error|timeout expired|cannot connect now|socket hang up/i.test(
        msgStr
      );

    let rawCauseCode = '';
    let rawCauseMessage = '';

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
        } else if (status === HttpStatus.PAYLOAD_TOO_LARGE) {
          errorCode = 'ERR_ACTIVITY_MEDIA_TOO_LARGE';
        } else if (status === HttpStatus.UNSUPPORTED_MEDIA_TYPE) {
          errorCode = 'ERR_ACTIVITY_MEDIA_UNSUPPORTED_FORMAT';
        } else if (status === HttpStatus.UNPROCESSABLE_ENTITY) {
          errorCode = 'ERR_UNPROCESSABLE_ENTITY';
        } else if (status === HttpStatus.BAD_REQUEST) {
          errorCode = 'ERR_BAD_REQUEST';
        }
        if (typeof record.title === 'string') {
          title = record.title;
        }
      }
      if (status >= 500 && isTransientSocketOrDbPattern(errorCode, detail)) {
        rawCauseMessage = detail;
        status = HttpStatus.SERVICE_UNAVAILABLE;
        title = 'Temporary Connection Interruption';
        errorCode = 'ERR_TEMPORARY_CONNECTION_ERROR';
        detail = localizedTransientMessage(false);
      }
    } else if (
      exception &&
      typeof exception === 'object' &&
      ((exception as { type?: string }).type === 'entity.too.large' ||
        (exception as { status?: number }).status === 413)
    ) {
      status = HttpStatus.PAYLOAD_TOO_LARGE;
      title = 'Media File Too Large';
      errorCode = 'ERR_ACTIVITY_MEDIA_TOO_LARGE';
      detail =
        'The uploaded photo or video exceeds the maximum permitted file size. Please choose a smaller file.';
    } else if (exception && typeof exception === 'object') {
      const errObj = exception as { code?: unknown; message?: unknown };
      const errCode = String(errObj.code ?? '');
      const errMsg =
        typeof errObj.message === 'string'
          ? errObj.message
          : String(exception);
      rawCauseCode = errCode;
      rawCauseMessage = errMsg;
      if (isTransientSocketOrDbPattern(errCode, errMsg)) {
        const isWriteInterrupted =
          errCode === 'ERR_DB_COMMIT_INTERRUPTED' ||
          errCode === 'ERR_DB_WRITE_INTERRUPTED';
        status = HttpStatus.SERVICE_UNAVAILABLE;
        title = 'Temporary Connection Interruption';
        errorCode = isWriteInterrupted
          ? errCode
          : 'ERR_TEMPORARY_CONNECTION_ERROR';
        detail = localizedTransientMessage(isWriteInterrupted);
      } else {
        detail =
          process.env.NODE_ENV === 'production'
            ? 'An unexpected internal error occurred.'
            : errMsg;
      }
    }

    const headerTraceId = request.headers['x-trace-id'];
    const traceId =
      typeof headerTraceId === 'string' && headerTraceId.trim().length > 0
        ? headerTraceId.trim()
        : `ks-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    const timestamp = new Date().toISOString();

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      console.error(
        JSON.stringify({
          level: 'ERROR',
          event: 'HTTP_5XX_EXCEPTION',
          timestamp,
          traceId,
          method: request.method,
          path: request.originalUrl || request.url || '/',
          status,
          errorCode,
          causeCode: rawCauseCode || undefined,
          causeMessage: (rawCauseMessage || detail).slice(0, 240),
        })
      );
    }

    const problem: Rfc9457ProblemDetails = {
      type: `https://krishisetu.gov.in/problems/${errorCode.toLowerCase().replace(/_/g, '-')}`,
      title,
      status,
      detail,
      errorCode,
      instance: request.originalUrl || request.url || '/',
      traceId,
      timestamp,
    };

    if (status === HttpStatus.SERVICE_UNAVAILABLE) {
      response.setHeader('Retry-After', '2');
    }

    response
      .status(status)
      .setHeader('Content-Type', 'application/problem+json; charset=utf-8')
      .json(problem);
  }
}

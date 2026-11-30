import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ExceptionFilter,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { ErrorCode, type ErrorResponseBody } from './error-code.js';

const FALLBACK_CODES: Partial<Record<number, ErrorCode>> = {
  [HttpStatus.BAD_REQUEST]: ErrorCode.BAD_REQUEST,
  [HttpStatus.UNAUTHORIZED]: ErrorCode.UNAUTHORIZED,
  [HttpStatus.FORBIDDEN]: ErrorCode.FORBIDDEN,
  [HttpStatus.NOT_FOUND]: ErrorCode.NOT_FOUND,
  [HttpStatus.CONFLICT]: ErrorCode.CONFLICT,
  [HttpStatus.PAYLOAD_TOO_LARGE]: ErrorCode.FILE_TOO_LARGE, // from multer's size limit
  [HttpStatus.TOO_MANY_REQUESTS]: ErrorCode.TOO_MANY_REQUESTS, // rate limit
  [HttpStatus.SERVICE_UNAVAILABLE]: ErrorCode.UNAVAILABLE,
};

// Shapes every error response. HttpExceptions keep their status; anything else is
// logged and becomes a 500.
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const body = this.toBody(exception);
    const { httpAdapter } = this.adapterHost;
    httpAdapter.reply(host.switchToHttp().getResponse(), body, body.statusCode);
  }

  private toBody(exception: unknown): ErrorResponseBody {
    if (!(exception instanceof HttpException)) {
      this.logger.error(
        exception instanceof Error ? exception.stack : String(exception),
      );
      // Never leak internals such as stack traces or SQL to the client.
      return {
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        code: ErrorCode.INTERNAL,
        message: 'Something went wrong',
      };
    }

    const statusCode = exception.getStatus();
    const response = exception.getResponse();
    const details =
      typeof response === 'object' && response !== null ? response : {};
    const { code, message, fields } = details as {
      code?: ErrorCode;
      message?: string | string[];
      fields?: ErrorResponseBody['fields'];
    };

    return {
      statusCode,
      code: code ?? FALLBACK_CODES[statusCode] ?? ErrorCode.INTERNAL,
      message: Array.isArray(message)
        ? message.join('; ')
        : (message ?? exception.message),
      ...(fields ? { fields } : {}),
    };
  }
}

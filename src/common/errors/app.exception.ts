import { HttpException, HttpStatus } from '@nestjs/common';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import { ErrorCode, type FieldError } from './error-code.js';

/** An HttpException that carries a stable error code. Throw this for domain errors. */
export class AppException extends HttpException {
  constructor(
    status: HttpStatus,
    readonly code: ErrorCode,
    message: string,
    readonly fields?: FieldError[],
  ) {
    super({ code, message, fields }, status);
  }
}

// Caps the response size so a huge invalid body doesn't produce a huge error.
const MAX_FIELD_ERRORS = 20;

// Used by the global validation pipe to turn schema issues into one VALIDATION_FAILED error.
export function validationException(
  issues: readonly StandardSchemaV1.Issue[],
): AppException {
  const fields = issues.slice(0, MAX_FIELD_ERRORS).map((issue) => ({
    path: (issue.path ?? [])
      .map((segment) =>
        String(typeof segment === 'object' ? segment.key : segment),
      )
      .join('.'),
    message: issue.message,
  }));
  return new AppException(
    HttpStatus.BAD_REQUEST,
    ErrorCode.VALIDATION_FAILED,
    'Validation failed',
    fields,
  );
}

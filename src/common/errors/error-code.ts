/**
 * Stable, machine-readable error codes. Clients map these to their own copy, so a code
 * must never change meaning once shipped. Messages can change freely.
 */
export const ErrorCode = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  UNDER_18: 'UNDER_18',
  DOB_LOCKED: 'DOB_LOCKED',
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  WEAK_PASSWORD: 'WEAK_PASSWORD',
  INVALID_CURRENT_PASSWORD: 'INVALID_CURRENT_PASSWORD',
  INVALID_RESET_CODE: 'INVALID_RESET_CODE',
  INVALID_RESET_TOKEN: 'INVALID_RESET_TOKEN',
  AGENT_CONSENT_REQUIRED: 'AGENT_CONSENT_REQUIRED',
  ONBOARDING_INCOMPLETE: 'ONBOARDING_INCOMPLETE',
  PHOTO_LIMIT_REACHED: 'PHOTO_LIMIT_REACHED',
  SAVED_LIMIT_REACHED: 'SAVED_LIMIT_REACHED',
  ALREADY_MATCHED: 'ALREADY_MATCHED',
  UNSUPPORTED_PHOTO: 'UNSUPPORTED_PHOTO',
  PHOTO_ORDER_MISMATCH: 'PHOTO_ORDER_MISMATCH',
  AGENT_MODE_OFF: 'AGENT_MODE_OFF',
  AGENT_LIMIT_REACHED: 'AGENT_LIMIT_REACHED',
  CONVERSATION_ENDED: 'CONVERSATION_ENDED',
  // Generic fallbacks, used when a plain Nest exception has no code of its own.
  BAD_REQUEST: 'BAD_REQUEST',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
  TOO_MANY_REQUESTS: 'TOO_MANY_REQUESTS',
  UNAVAILABLE: 'UNAVAILABLE',
  INTERNAL: 'INTERNAL',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export interface FieldError {
  path: string;
  message: string;
}

/** The only error shape the API returns. */
export interface ErrorResponseBody {
  statusCode: number;
  code: ErrorCode;
  message: string;
  fields?: FieldError[];
}

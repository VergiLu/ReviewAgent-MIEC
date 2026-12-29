import type { ApiErrorCode } from '@review-agent/shared';

export class AppError extends Error {
  public readonly code: ApiErrorCode;
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(code: ApiErrorCode, statusCode: number, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function badRequest(
  message = 'Bad request',
  details?: unknown,
  code: ApiErrorCode = 'VALIDATION_ERROR',
): AppError {
  return new AppError(code, 400, message, details);
}

export function validationError(message = 'Validation failed', details?: unknown): AppError {
  return new AppError('VALIDATION_ERROR', 400, message, details);
}

export function unauthorized(
  message = 'Authentication required',
  code: ApiErrorCode = 'UNAUTHORIZED',
  details?: unknown,
): AppError {
  return new AppError(code, 401, message, details);
}

export function forbidden(message = 'Access denied', details?: unknown): AppError {
  return new AppError('FORBIDDEN', 403, message, details);
}

export function notFound(message = 'Resource not found', details?: unknown): AppError {
  return new AppError('NOT_FOUND', 404, message, details);
}

export function conflict(
  message = 'Resource conflict',
  code: ApiErrorCode = 'EMAIL_TAKEN',
  details?: unknown,
): AppError {
  return new AppError(code, 409, message, details);
}

export function rateLimited(
  message = 'Too many requests, please try again later',
  details?: unknown,
): AppError {
  return new AppError('RATE_LIMITED', 429, message, details);
}

export function internalError(message = 'Internal server error', details?: unknown): AppError {
  return new AppError('INTERNAL_ERROR', 500, message, details);
}

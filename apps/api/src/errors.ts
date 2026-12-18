import { ZodError } from 'zod'
import { ERROR_CODES, type ApiErrorBody } from '@collab/shared'

/** An expected, client-facing failure. Never leaks internals. */
export class ApiError extends Error {
  readonly statusCode: number
  readonly code: string
  readonly details: unknown

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.statusCode = statusCode
    this.code = code
    this.details = details
  }

  static unauthorized(message = 'Provide a valid x-user-id header'): ApiError {
    return new ApiError(401, ERROR_CODES.unauthorized, message)
  }

  static forbidden(message = 'You do not have permission to do that'): ApiError {
    return new ApiError(403, ERROR_CODES.forbidden, message)
  }

  static notFound(message = 'Not found'): ApiError {
    return new ApiError(404, ERROR_CODES.notFound, message)
  }

  static badRequest(message: string, details?: unknown): ApiError {
    return new ApiError(400, ERROR_CODES.validation, message, details)
  }
}

export interface ErrorResponse {
  status: number
  body: ApiErrorBody
}

/**
 * Map any thrown value to a safe HTTP response. Zod issues become 400s with
 * field paths; unknown errors become a generic 500 with no stack trace.
 */
export function toErrorResponse(error: unknown): ErrorResponse {
  if (error instanceof ApiError) {
    return {
      status: error.statusCode,
      body: {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details === undefined ? {} : { details: error.details }),
        },
      },
    }
  }
  if (error instanceof ZodError) {
    return {
      status: 400,
      body: {
        error: {
          code: ERROR_CODES.validation,
          message: 'Request validation failed',
          details: error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        },
      },
    }
  }
  return {
    status: 500,
    body: { error: { code: ERROR_CODES.internal, message: 'Something went wrong' } },
  }
}

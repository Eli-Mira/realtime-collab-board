import { uuidSchema } from '@collab/shared'
import type { FastifyRequest } from 'fastify'
import { ApiError } from './errors.js'

export const USER_HEADER = 'x-user-id'

/**
 * Demo authentication: identity is the `x-user-id` header, trusted as-is.
 * This is deliberately not production auth - a real deployment would resolve
 * the user from a verified session or token here, and every downstream
 * authorization check stays exactly the same.
 */
export function userIdFromRequest(request: FastifyRequest): string {
  const raw = request.headers[USER_HEADER]
  const value = Array.isArray(raw) ? raw[0] : raw
  const parsed = uuidSchema.safeParse(value)
  if (!parsed.success) {
    throw ApiError.unauthorized(`Provide a ${USER_HEADER} header containing a user UUID`)
  }
  return parsed.data
}

import { canManageMembers, canWrite, type Membership, type Role } from '@collab/shared'
import { ApiError } from './errors.js'
import type { Repository } from './repo/types.js'

export type AccessLevel = 'read' | 'write' | 'manage'

export interface Access {
  userId: string
  role: Role
  membership: Membership
}

/**
 * The single authorization gate for REST handlers. The workspace is always
 * resolved from the addressed entity (never from the body), so a member of
 * workspace A cannot mutate an entity in workspace B by passing A's id.
 */
export async function requireMembership(
  repo: Repository,
  workspaceId: string,
  userId: string,
  level: AccessLevel = 'read',
): Promise<Access> {
  const membership = await repo.getMembership(workspaceId, userId)
  if (!membership) {
    throw ApiError.forbidden('You are not a member of this workspace')
  }
  if (level === 'write' && !canWrite(membership.role)) {
    throw ApiError.forbidden(`Role "${membership.role}" is read-only`)
  }
  if (level === 'manage' && !canManageMembers(membership.role)) {
    throw ApiError.forbidden('Only the workspace owner can manage members')
  }
  return { userId, role: membership.role, membership }
}

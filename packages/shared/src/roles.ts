import type { Role } from './schemas.js'

export interface RoleCapabilities {
  /** Can read the board, cards and members. */
  read: boolean
  /** Can create, edit, move and delete cards and columns. */
  write: boolean
  /** Can add or remove workspace members and change roles. */
  manageMembers: boolean
}

/**
 * Single source of truth for the RBAC matrix. The API guards REST and the
 * WebSocket room join with these helpers, and the UI hides affordances with
 * them, so a role change only has to be made in one place.
 */
export const ROLE_CAPABILITIES: Readonly<Record<Role, RoleCapabilities>> = Object.freeze({
  owner: Object.freeze({ read: true, write: true, manageMembers: true }),
  editor: Object.freeze({ read: true, write: true, manageMembers: false }),
  viewer: Object.freeze({ read: true, write: false, manageMembers: false }),
})

export function canRead(role: Role): boolean {
  return ROLE_CAPABILITIES[role].read
}

export function canWrite(role: Role): boolean {
  return ROLE_CAPABILITIES[role].write
}

export function canManageMembers(role: Role): boolean {
  return ROLE_CAPABILITIES[role].manageMembers
}

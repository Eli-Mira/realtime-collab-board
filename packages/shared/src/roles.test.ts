import { describe, expect, it } from 'vitest'
import { ROLE_CAPABILITIES, canManageMembers, canRead, canWrite } from './index.js'

describe('RBAC matrix', () => {
  it('owners can read, write and manage members', () => {
    expect(canRead('owner')).toBe(true)
    expect(canWrite('owner')).toBe(true)
    expect(canManageMembers('owner')).toBe(true)
  })

  it('editors can read and write but not manage members', () => {
    expect(canRead('editor')).toBe(true)
    expect(canWrite('editor')).toBe(true)
    expect(canManageMembers('editor')).toBe(false)
  })

  it('viewers can only read', () => {
    expect(canRead('viewer')).toBe(true)
    expect(canWrite('viewer')).toBe(false)
    expect(canManageMembers('viewer')).toBe(false)
  })

  it('is frozen so runtime code cannot widen permissions', () => {
    expect(Object.isFrozen(ROLE_CAPABILITIES)).toBe(true)
    expect(Object.isFrozen(ROLE_CAPABILITIES.viewer)).toBe(true)
  })
})

import type { Role } from '@collab/shared'

export function RoleBadge({ role }: { role: Role | null }) {
  if (!role) return null
  return (
    <span className={`role role--${role}`} data-testid="role-badge" title={`Your role in this workspace: ${role}`}>
      {role}
    </span>
  )
}

export function ConnectionLamp({ online, wsConnected }: { online: boolean; wsConnected: boolean }) {
  const mode = !online ? 'offline' : wsConnected ? 'live' : 'reconnecting'
  const label = mode === 'live' ? 'Live' : mode === 'offline' ? 'Offline' : 'Reconnecting'
  return (
    <span className={`lamp lamp--${mode}`} data-testid="connection-status" data-mode={mode}>
      <span className="lamp__dot" aria-hidden="true" />
      <span className="lamp__label">{label}</span>
    </span>
  )
}

export function PendingPill({ count }: { count: number }) {
  if (count === 0) return null
  return (
    <span className="pending-pill" data-testid="pending-pill" title="Mutations waiting to reach the server">
      {count} queued
    </span>
  )
}

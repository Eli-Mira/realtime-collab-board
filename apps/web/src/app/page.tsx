'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { DEMO_USERS, DEMO_WORKSPACE_ID, type Workspace } from '@collab/shared'
import { API_URL, createApiClient } from '@/lib/api'
import { getStoredUserId, storeUserId } from '@/lib/user'

const api = createApiClient()

export default function HomePage() {
  const [userId, setUserId] = useState<string>(DEMO_USERS[0]!.id)
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const id = getStoredUserId()
    setUserId(id)
    let cancelled = false
    setWorkspaces(null)
    setError(null)
    api
      .listWorkspaces(id)
      .then((result) => {
        if (!cancelled) setWorkspaces(result)
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : 'Could not reach the API')
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  const changeUser = (id: string): void => {
    storeUserId(id)
    setUserId(id)
  }

  return (
    <main className="landing">
      <div className="landing__panel">
        <p className="landing__kicker">Offline-first · RBAC · optimistic concurrency</p>
        <h1 className="landing__title">A kanban board that keeps working when the network does not.</h1>
        <p className="landing__lede">
          Edits apply instantly, queue in IndexedDB and replay in order on reconnect. The server is the
          authority on versions: stale writes come back as 409 with the current card, and the client reconciles.
        </p>

        <label className="user-switch landing__switch">
          <span className="user-switch__label">acting as</span>
          <select
            className="user-switch__select"
            value={userId}
            onChange={(event) => changeUser(event.target.value)}
            aria-label="Switch demo user"
          >
            {DEMO_USERS.map((user) => (
              <option key={user.id} value={user.id}>
                {user.name}
              </option>
            ))}
          </select>
        </label>

        <h2 className="landing__section-label">Workspaces</h2>
        {error && (
          <div className="landing__error">
            <p>{error}</p>
            <p>
              Expected the API at <code>{API_URL}</code>. Start everything with{' '}
              <code className="board-state__code">npm run dev</code>.
            </p>
          </div>
        )}
        {!error && workspaces === null && <p className="landing__muted">Loading workspaces…</p>}
        {workspaces && workspaces.length === 0 && (
          <p className="landing__muted">
            No workspaces for this user yet. Seed the demo with <code>npm run seed</code> or create one
            through the API.
          </p>
        )}
        <ul className="workspace-list">
          {(workspaces ?? []).map((workspace) => (
            <li key={workspace.id}>
              <Link className="workspace-link" href={`/board/${workspace.id}`}>
                <span className="workspace-link__name">{workspace.name}</span>
                <span className="workspace-link__meta">open board →</span>
              </Link>
            </li>
          ))}
        </ul>

        {!error && workspaces !== null && (
          <p className="landing__muted">
            Demo board shortcut:{' '}
            <Link className="landing__inline-link" href={`/board/${DEMO_WORKSPACE_ID}`}>
              Night Shift Dispatch
            </Link>
          </p>
        )}
      </div>
    </main>
  )
}

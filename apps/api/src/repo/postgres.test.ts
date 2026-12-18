import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DEMO_USER_IDS } from '@collab/shared'
import { PostgresRepository } from './postgres.js'

/**
 * Real-database integration test. It auto-skips unless DATABASE_URL is set,
 * so `npm test` stays offline/Docker-free locally while CI (with its Postgres
 * service) exercises the SQL repository for real.
 */
const DATABASE_URL = process.env.DATABASE_URL
const describePostgres = DATABASE_URL ? describe : describe.skip

describePostgres('PostgresRepository', () => {
  let repo: PostgresRepository
  const workspaceId = crypto.randomUUID()
  const columnId = crypto.randomUUID()
  const cardId = crypto.randomUUID()

  beforeAll(async () => {
    repo = await PostgresRepository.connect(DATABASE_URL!)
    await repo.createWorkspace({ id: workspaceId, name: 'pg test', createdAt: new Date().toISOString() })
    await repo.setMembership({ workspaceId, userId: DEMO_USER_IDS.alice, role: 'owner' })
    await repo.createColumn({ id: columnId, workspaceId, title: 'Only', position: 1024 })
    const created = await repo.createCard({
      id: cardId,
      workspaceId,
      columnId,
      title: 'from postgres',
      position: 1024,
    })
    expect(created.status).toBe('ok')
  })

  afterAll(async () => {
    if (!repo) return
    // Cascades remove members, columns and cards.
    await repo.deleteWorkspace(workspaceId)
    await repo.close()
  })

  it('reads a card back', async () => {
    const card = await repo.getCard(cardId)
    expect(card?.title).toBe('from postgres')
    expect(card?.version).toBe(1)
  })

  it('enforces the version check atomically', async () => {
    const stale = await repo.updateCard(cardId, { title: 'stale' }, 99)
    expect(stale.status).toBe('conflict')
    if (stale.status === 'conflict') expect(stale.current.version).toBe(1)

    const fresh = await repo.updateCard(cardId, { title: 'fresh' }, 1)
    expect(fresh.status).toBe('ok')
    if (fresh.status === 'ok') expect(fresh.card.version).toBe(2)
  })

  it('makes create idempotent by id', async () => {
    const replay = await repo.createCard({
      id: cardId,
      workspaceId,
      columnId,
      title: 'duplicate',
      position: 2048,
    })
    expect(replay.status).toBe('exists')
    if (replay.status === 'exists') expect(replay.card.title).toBe('fresh')
  })

  it('scopes memberships and lists the workspace for its members only', async () => {
    expect(await repo.listWorkspacesForUser(DEMO_USER_IDS.alice)).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: workspaceId })]),
    )
    expect(await repo.listWorkspacesForUser(crypto.randomUUID())).toEqual([])
  })
})

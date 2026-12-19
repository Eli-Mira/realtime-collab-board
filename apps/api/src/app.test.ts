import { afterEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { DEMO_USER_IDS, DEMO_WORKSPACE_ID } from '@collab/shared'
import { buildServer } from './server.js'
import { MemoryRepository } from './repo/memory.js'
import { DEMO_CARDS, DEMO_COLUMNS, seedDemo } from './seed.js'

let app: FastifyInstance | undefined

async function makeApp(): Promise<FastifyInstance> {
  const repo = new MemoryRepository()
  await seedDemo(repo)
  app = await buildServer({ config: { corsOrigin: 'http://localhost:3000' }, repo })
  await app.ready()
  return app
}

afterEach(async () => {
  await app?.close()
  app = undefined
})

const as = (userId: string) => ({ 'x-user-id': userId })

const CARD_ID = DEMO_CARDS[0]!.id
const COLUMN_ID = DEMO_COLUMNS[0]!.id

describe('identity', () => {
  it('rejects requests without a user header', async () => {
    const server = await makeApp()
    const res = await server.inject({ method: 'GET', url: `/api/workspaces/${DEMO_WORKSPACE_ID}` })
    expect(res.statusCode).toBe(401)
    expect(res.json().error.code).toBe('unauthorized')
  })

  it('rejects a malformed user id', async () => {
    const server = await makeApp()
    const res = await server.inject({
      method: 'GET',
      url: `/api/workspaces/${DEMO_WORKSPACE_ID}`,
      headers: as('not-a-uuid'),
    })
    expect(res.statusCode).toBe(401)
  })

  it('reports health without identity', async () => {
    const server = await makeApp()
    const res = await server.inject({ method: 'GET', url: '/health' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ status: 'ok', repo: 'memory' })
  })
})

describe('board read', () => {
  it('returns the full board with the caller role', async () => {
    const server = await makeApp()
    const res = await server.inject({
      method: 'GET',
      url: `/api/workspaces/${DEMO_WORKSPACE_ID}`,
      headers: as(DEMO_USER_IDS.alice),
    })
    expect(res.statusCode).toBe(200)
    const board = res.json().data
    expect(board.role).toBe('owner')
    expect(board.columns).toHaveLength(3)
    expect(board.cards).toHaveLength(6)
    expect(board.members).toHaveLength(3)
    expect(board.workspace.id).toBe(DEMO_WORKSPACE_ID)
  })

  it('lets a viewer read', async () => {
    const server = await makeApp()
    const res = await server.inject({
      method: 'GET',
      url: `/api/workspaces/${DEMO_WORKSPACE_ID}`,
      headers: as(DEMO_USER_IDS.carol),
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().data.role).toBe('viewer')
  })

  it('rejects non-members', async () => {
    const server = await makeApp()
    const res = await server.inject({
      method: 'GET',
      url: `/api/workspaces/${DEMO_WORKSPACE_ID}`,
      headers: as(crypto.randomUUID()),
    })
    expect(res.statusCode).toBe(403)
  })

  it('404s for an unknown workspace', async () => {
    const server = await makeApp()
    const res = await server.inject({
      method: 'GET',
      url: `/api/workspaces/${crypto.randomUUID()}`,
      headers: as(DEMO_USER_IDS.alice),
    })
    expect(res.statusCode).toBe(404)
  })
})

describe('RBAC on writes', () => {
  it('viewers cannot patch a card', async () => {
    const server = await makeApp()
    const res = await server.inject({
      method: 'PATCH',
      url: `/api/cards/${CARD_ID}`,
      headers: as(DEMO_USER_IDS.carol),
      payload: { title: 'hijacked', expectedVersion: 1 },
    })
    expect(res.statusCode).toBe(403)
    expect(res.json().error.code).toBe('forbidden')
  })

  it('viewers cannot create cards or columns', async () => {
    const server = await makeApp()
    const card = await server.inject({
      method: 'POST',
      url: `/api/workspaces/${DEMO_WORKSPACE_ID}/cards`,
      headers: as(DEMO_USER_IDS.carol),
      payload: { columnId: COLUMN_ID, title: 'nope' },
    })
    expect(card.statusCode).toBe(403)
    const column = await server.inject({
      method: 'POST',
      url: `/api/workspaces/${DEMO_WORKSPACE_ID}/columns`,
      headers: as(DEMO_USER_IDS.carol),
      payload: { title: 'nope' },
    })
    expect(column.statusCode).toBe(403)
  })

  it('editors can patch cards', async () => {
    const server = await makeApp()
    const res = await server.inject({
      method: 'PATCH',
      url: `/api/cards/${CARD_ID}`,
      headers: as(DEMO_USER_IDS.bob),
      payload: { title: 'Fixed the flaky sync test', expectedVersion: 1 },
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().data.version).toBe(2)
    expect(res.json().data.title).toBe('Fixed the flaky sync test')
  })

  it('only owners can add members', async () => {
    const server = await makeApp()
    const newUser = crypto.randomUUID()
    for (const userId of [DEMO_USER_IDS.bob, DEMO_USER_IDS.carol]) {
      const res = await server.inject({
        method: 'POST',
        url: `/api/workspaces/${DEMO_WORKSPACE_ID}/members`,
        headers: as(userId),
        payload: { userId: newUser, role: 'editor' },
      })
      expect(res.statusCode).toBe(403)
    }
    const ok = await server.inject({
      method: 'POST',
      url: `/api/workspaces/${DEMO_WORKSPACE_ID}/members`,
      headers: as(DEMO_USER_IDS.alice),
      payload: { userId: newUser, role: 'editor' },
    })
    expect(ok.statusCode).toBe(201)
    expect(ok.json().data.role).toBe('editor')
  })
})

describe('optimistic concurrency', () => {
  it('accepts the current version and bumps it', async () => {
    const server = await makeApp()
    const res = await server.inject({
      method: 'PATCH',
      url: `/api/cards/${CARD_ID}`,
      headers: as(DEMO_USER_IDS.bob),
      payload: { title: 'first edit', expectedVersion: 1 },
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().data.version).toBe(2)
  })

  it('rejects a stale version with 409 and the current entity', async () => {
    const server = await makeApp()
    await server.inject({
      method: 'PATCH',
      url: `/api/cards/${CARD_ID}`,
      headers: as(DEMO_USER_IDS.bob),
      payload: { title: 'first edit', expectedVersion: 1 },
    })
    const stale = await server.inject({
      method: 'PATCH',
      url: `/api/cards/${CARD_ID}`,
      headers: as(DEMO_USER_IDS.alice),
      payload: { title: 'built on stale state', expectedVersion: 1 },
    })
    expect(stale.statusCode).toBe(409)
    const body = stale.json()
    expect(body.error.code).toBe('version_conflict')
    expect(body.current.version).toBe(2)
    expect(body.current.title).toBe('first edit')
  })

  it('accepts the retry with the returned version', async () => {
    const server = await makeApp()
    await server.inject({
      method: 'PATCH',
      url: `/api/cards/${CARD_ID}`,
      headers: as(DEMO_USER_IDS.bob),
      payload: { title: 'first edit', expectedVersion: 1 },
    })
    const retry = await server.inject({
      method: 'PATCH',
      url: `/api/cards/${CARD_ID}`,
      headers: as(DEMO_USER_IDS.bob),
      payload: { title: 'reconciled edit', expectedVersion: 2 },
    })
    expect(retry.statusCode).toBe(200)
    expect(retry.json().data.version).toBe(3)
  })

  it('requires expectedVersion', async () => {
    const server = await makeApp()
    const res = await server.inject({
      method: 'PATCH',
      url: `/api/cards/${CARD_ID}`,
      headers: as(DEMO_USER_IDS.bob),
      payload: { title: 'no version' },
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('validation_error')
  })
})

describe('cards and columns', () => {
  it('creates a card at the end of its column', async () => {
    const server = await makeApp()
    const res = await server.inject({
      method: 'POST',
      url: `/api/workspaces/${DEMO_WORKSPACE_ID}/cards`,
      headers: as(DEMO_USER_IDS.bob),
      payload: { columnId: COLUMN_ID, title: 'New intake item' },
    })
    expect(res.statusCode).toBe(201)
    const created = res.json().data
    expect(created.position).toBe(3072)
    expect(created.version).toBe(1)
  })

  it('accepts a client-generated id and is idempotent on replay', async () => {
    const server = await makeApp()
    const id = crypto.randomUUID()
    const payload = { id, columnId: COLUMN_ID, title: 'Offline-created card' }
    const first = await server.inject({
      method: 'POST',
      url: `/api/workspaces/${DEMO_WORKSPACE_ID}/cards`,
      headers: as(DEMO_USER_IDS.bob),
      payload,
    })
    expect(first.statusCode).toBe(201)
    const replay = await server.inject({
      method: 'POST',
      url: `/api/workspaces/${DEMO_WORKSPACE_ID}/cards`,
      headers: as(DEMO_USER_IDS.bob),
      payload,
    })
    expect(replay.statusCode).toBe(409)
    expect(replay.json().current.id).toBe(id)
  })

  it('rejects a column from another workspace', async () => {
    const server = await makeApp()
    const created = await server.inject({
      method: 'POST',
      url: `/api/workspaces/${DEMO_WORKSPACE_ID}/columns`,
      headers: as(DEMO_USER_IDS.alice),
      payload: { title: 'Extra' },
    })
    const otherColumn = created.json().data.id
    const otherWs = await server.inject({
      method: 'POST',
      url: '/api/workspaces',
      headers: as(DEMO_USER_IDS.bob),
      payload: { name: 'Bob space' },
    })
    const res = await server.inject({
      method: 'POST',
      url: `/api/workspaces/${otherWs.json().data.id}/cards`,
      headers: as(DEMO_USER_IDS.bob),
      payload: { columnId: otherColumn, title: 'cross-workspace' },
    })
    expect(res.statusCode).toBe(400)
  })

  it('deletes cards and then 404s', async () => {
    const server = await makeApp()
    const del = await server.inject({
      method: 'DELETE',
      url: `/api/cards/${CARD_ID}`,
      headers: as(DEMO_USER_IDS.bob),
    })
    expect(del.statusCode).toBe(204)
    const again = await server.inject({
      method: 'PATCH',
      url: `/api/cards/${CARD_ID}`,
      headers: as(DEMO_USER_IDS.bob),
      payload: { title: 'ghost', expectedVersion: 1 },
    })
    expect(again.statusCode).toBe(404)
  })

  it('creates, renames and deletes a column', async () => {
    const server = await makeApp()
    const created = await server.inject({
      method: 'POST',
      url: `/api/workspaces/${DEMO_WORKSPACE_ID}/columns`,
      headers: as(DEMO_USER_IDS.alice),
      payload: { title: 'Archive' },
    })
    expect(created.statusCode).toBe(201)
    const columnId = created.json().data.id
    expect(created.json().data.position).toBe(4096)

    const renamed = await server.inject({
      method: 'PATCH',
      url: `/api/columns/${columnId}`,
      headers: as(DEMO_USER_IDS.alice),
      payload: { title: 'Cold storage' },
    })
    expect(renamed.statusCode).toBe(200)
    expect(renamed.json().data.title).toBe('Cold storage')

    const deleted = await server.inject({
      method: 'DELETE',
      url: `/api/columns/${columnId}`,
      headers: as(DEMO_USER_IDS.alice),
    })
    expect(deleted.statusCode).toBe(204)
  })
})

describe('workspace isolation', () => {
  it('keeps a second workspace invisible to non-members', async () => {
    const server = await makeApp()
    const created = await server.inject({
      method: 'POST',
      url: '/api/workspaces',
      headers: as(DEMO_USER_IDS.bob),
      payload: { name: 'Bob private' },
    })
    expect(created.statusCode).toBe(201)
    const workspaceId = created.json().data.id

    const asAlice = await server.inject({
      method: 'GET',
      url: `/api/workspaces/${workspaceId}`,
      headers: as(DEMO_USER_IDS.alice),
    })
    expect(asAlice.statusCode).toBe(403)

    const asBob = await server.inject({
      method: 'GET',
      url: `/api/workspaces/${workspaceId}`,
      headers: as(DEMO_USER_IDS.bob),
    })
    expect(asBob.statusCode).toBe(200)
    expect(asBob.json().data.role).toBe('owner')

    // Bob's list contains both workspaces, Alice's only the demo one.
    const bobList = await server.inject({ method: 'GET', url: '/api/workspaces', headers: as(DEMO_USER_IDS.bob) })
    expect(bobList.json().data).toHaveLength(2)
    const aliceList = await server.inject({ method: 'GET', url: '/api/workspaces', headers: as(DEMO_USER_IDS.alice) })
    expect(aliceList.json().data).toHaveLength(1)
  })

  it('rejects mutating a card through a workspace the caller does not belong to', async () => {
    const server = await makeApp()
    const created = await server.inject({
      method: 'POST',
      url: '/api/workspaces',
      headers: as(DEMO_USER_IDS.bob),
      payload: { name: 'Bob private' },
    })
    const workspaceId = created.json().data.id
    const column = await server.inject({
      method: 'POST',
      url: `/api/workspaces/${workspaceId}/columns`,
      headers: as(DEMO_USER_IDS.bob),
      payload: { title: 'Only' },
    })
    const card = await server.inject({
      method: 'POST',
      url: `/api/workspaces/${workspaceId}/cards`,
      headers: as(DEMO_USER_IDS.bob),
      payload: { columnId: column.json().data.id, title: 'private card' },
    })
    const res = await server.inject({
      method: 'PATCH',
      url: `/api/cards/${card.json().data.id}`,
      headers: as(DEMO_USER_IDS.alice),
      payload: { title: 'peek', expectedVersion: 1 },
    })
    expect(res.statusCode).toBe(403)
  })
})

describe('error shape', () => {
  it('returns structured 404s', async () => {
    const server = await makeApp()
    const res = await server.inject({ method: 'GET', url: '/api/nope' })
    expect(res.statusCode).toBe(404)
    expect(res.json().error.code).toBe('not_found')
  })

  it('returns the structured validation error without a stack trace', async () => {
    const server = await makeApp()
    const res = await server.inject({
      method: 'POST',
      url: '/api/workspaces',
      headers: as(DEMO_USER_IDS.alice),
      payload: {},
    })
    expect(res.statusCode).toBe(400)
    expect(res.headers['content-type']).toMatch(/application\/json/)
    const body = res.json() as { error?: { code?: string; message?: string }; stack?: string }
    expect(body.error?.code).toBe('validation_error')
    expect(body.error?.message).toBe('Request validation failed')
    expect(Array.isArray((body.error as { details?: unknown }).details)).toBe(true)
    expect(body).not.toHaveProperty('stack')
    expect(body.error).not.toHaveProperty('stack')
  })
})

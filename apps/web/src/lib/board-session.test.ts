import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Board, Card } from '@collab/shared'
import type { ApiClient } from './api'
import { BoardSession, type BoardViewState } from './board-session'
import { OfflineStore } from './offline-store'

const WORKSPACE_ID = '00000000-0000-4000-8000-000000000001'
const USER_ID = '11111111-1111-4111-8111-111111111111'

function card(id: string, overrides: Partial<Card> = {}): Card {
  return {
    id,
    workspaceId: WORKSPACE_ID,
    columnId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    position: 1024,
    title: 'original',
    version: 1,
    updatedAt: '2026-01-05T09:00:00.000Z',
    ...overrides,
  }
}

function board(cards: Card[]): Board {
  return {
    workspace: { id: WORKSPACE_ID, name: 'Night Shift Dispatch', createdAt: '2026-01-05T09:00:00.000Z' },
    role: 'owner',
    members: [],
    columns: [],
    cards,
  }
}

function fakeApi(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    getBoard: async () => board([]),
    listWorkspaces: async () => [],
    createCard: async () => {
      throw new Error('unexpected createCard')
    },
    updateCard: async () => {
      throw new Error('unexpected updateCard')
    },
    deleteCard: async () => {
      throw new Error('unexpected deleteCard')
    },
    createColumn: async () => {
      throw new Error('unexpected createColumn')
    },
    updateColumn: async () => {
      throw new Error('unexpected updateColumn')
    },
    ...overrides,
  }
}

class FakeWebSocket {
  addEventListener(): void {}
  send(): void {}
  close(): void {}
}

let session: BoardSession | null = null

beforeEach(() => {
  vi.stubGlobal('WebSocket', FakeWebSocket)
})

afterEach(() => {
  session?.stop()
  session = null
  vi.unstubAllGlobals()
})

async function startSession(api: ApiClient): Promise<{ session: BoardSession; states: BoardViewState[] }> {
  const states: BoardViewState[] = []
  const created = new BoardSession({
    workspaceId: WORKSPACE_ID,
    userId: USER_ID,
    api,
    // The real OfflineStore degrades to a no-op under Node (no IndexedDB).
    store: new OfflineStore(),
    wsUrl: 'ws://localhost:4000/ws',
    onState: (state) => states.push(state),
  })
  session = created
  await created.start()
  return { session: created, states }
}

describe('BoardSession.updateCard', () => {
  it('sends the acknowledged base version as expectedVersion', async () => {
    const updateCard = vi.fn<ApiClient['updateCard']>(async (cardId, _userId, input) => ({
      kind: 'ok',
      card: card(cardId, { version: input.expectedVersion + 1 }),
    }))
    const { session, states } = await startSession(
      fakeApi({ getBoard: async () => board([card('a', { version: 5 })]), updateCard }),
    )

    await session.updateCard('a', { title: 'renamed' })

    await vi.waitFor(() => expect(states.at(-1)?.pending).toBe(0))
    expect(updateCard).toHaveBeenCalledWith('a', USER_ID, { title: 'renamed', expectedVersion: 5 })
  })

  it('surfaces a notice instead of silently dropping an update with no base card', async () => {
    const updateCard = vi.fn<ApiClient['updateCard']>()
    const { session, states } = await startSession(fakeApi({ updateCard }))

    await session.updateCard('ghost', { title: 'lost edit' })

    await vi.waitFor(() => expect(states.at(-1)?.pending).toBe(0))
    expect(updateCard).not.toHaveBeenCalled()
    expect(states.at(-1)?.notice).toMatch(/dropped/i)
  })
})

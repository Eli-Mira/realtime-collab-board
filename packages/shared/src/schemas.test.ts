import { describe, expect, it } from 'vitest'
import {
  addMemberInputSchema,
  boardSchema,
  cardSchema,
  createCardInputSchema,
  updateCardInputSchema,
  wsClientMessageSchema,
  wsServerMessageSchema,
} from './index.js'

const CARD = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  workspaceId: '00000000-0000-4000-8000-000000000001',
  columnId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  position: 1024,
  title: 'Rotate staging keys',
  version: 3,
  updatedAt: '2026-01-02T03:04:05.000Z',
}

describe('card schema', () => {
  it('accepts a well-formed card', () => {
    expect(cardSchema.parse(CARD)).toEqual(CARD)
  })

  it('rejects a non-UUID id', () => {
    expect(cardSchema.safeParse({ ...CARD, id: 'card-1' }).success).toBe(false)
  })

  it('rejects a negative version', () => {
    expect(cardSchema.safeParse({ ...CARD, version: -1 }).success).toBe(false)
  })

  it('rejects a non-finite position', () => {
    expect(cardSchema.safeParse({ ...CARD, position: Number.POSITIVE_INFINITY }).success).toBe(false)
  })

  it('rejects an empty title', () => {
    expect(cardSchema.safeParse({ ...CARD, title: '' }).success).toBe(false)
  })
})

describe('updateCardInputSchema', () => {
  it('requires expectedVersion', () => {
    expect(updateCardInputSchema.safeParse({ title: 'new' }).success).toBe(false)
  })

  it('requires at least one mutable field besides the version', () => {
    expect(updateCardInputSchema.safeParse({ expectedVersion: 1 }).success).toBe(false)
  })

  it('accepts a partial patch', () => {
    expect(updateCardInputSchema.parse({ title: 'new', expectedVersion: 1 })).toEqual({
      title: 'new',
      expectedVersion: 1,
    })
  })

  it('trims titles', () => {
    expect(updateCardInputSchema.parse({ title: '  new  ', expectedVersion: 1 }).title).toBe('new')
  })
})

describe('createCardInputSchema', () => {
  it('requires a column and a title', () => {
    expect(createCardInputSchema.safeParse({ title: 'x' }).success).toBe(false)
    expect(
      createCardInputSchema.safeParse({
        columnId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        title: 'x',
      }).success,
    ).toBe(true)
  })
})

describe('boardSchema', () => {
  it('validates the full board payload', () => {
    const board = {
      workspace: {
        id: '00000000-0000-4000-8000-000000000001',
        name: 'Dispatch',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      role: 'editor',
      members: [
        {
          workspaceId: '00000000-0000-4000-8000-000000000001',
          userId: '22222222-2222-4222-8222-222222222222',
          role: 'editor',
        },
      ],
      columns: [],
      cards: [CARD],
    }
    expect(boardSchema.parse(board).cards).toHaveLength(1)
  })
})

describe('membership input', () => {
  it('never allows granting owner through the API', () => {
    expect(
      addMemberInputSchema.safeParse({
        userId: '22222222-2222-4222-8222-222222222222',
        role: 'owner',
      }).success,
    ).toBe(false)
  })
})

describe('ws protocol schemas', () => {
  it('parses a subscribe frame', () => {
    expect(
      wsClientMessageSchema.parse({
        type: 'subscribe',
        workspaceId: '00000000-0000-4000-8000-000000000001',
      }),
    ).toEqual({ type: 'subscribe', workspaceId: '00000000-0000-4000-8000-000000000001' })
  })

  it('rejects unknown frame types', () => {
    expect(wsClientMessageSchema.safeParse({ type: 'drop-table' }).success).toBe(false)
  })

  it('round-trips a server event frame', () => {
    const frame = { type: 'event', event: { type: 'card.updated', workspaceId: CARD.workspaceId, card: CARD } }
    expect(wsServerMessageSchema.parse(frame)).toEqual(frame)
  })

  it('round-trips an error frame', () => {
    const frame = { type: 'error', code: 'forbidden', message: 'not a member' }
    expect(wsServerMessageSchema.parse(frame)).toEqual(frame)
  })
})

import { describe, expect, it } from 'vitest'
import type { Card } from '@collab/shared'
import {
  applyMutation,
  dropCardMutations,
  dropFirst,
  expectedVersion,
  foldMutations,
  mutationCardId,
  nextSeq,
  type Mutation,
} from './sync-core'

function card(id: string, overrides: Partial<Card> = {}): Card {
  return {
    id,
    workspaceId: '00000000-0000-4000-8000-000000000001',
    columnId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    position: 1024,
    title: 'original',
    version: 1,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const base = { a: card('a'), b: card('b') }

describe('applyMutation', () => {
  it('applies an update patch on top of the server entity', () => {
    const next = applyMutation(base, { seq: 1, kind: 'update', cardId: 'a', patch: { title: 'edited' } })
    expect(next.a?.title).toBe('edited')
    expect(next.a?.version).toBe(1)
    expect(next.b).toEqual(base.b)
  })

  it('does not mutate the input map', () => {
    const before = JSON.stringify(base)
    applyMutation(base, { seq: 1, kind: 'update', cardId: 'a', patch: { title: 'edited' } })
    expect(JSON.stringify(base)).toBe(before)
  })

  it('ignores updates for unknown cards', () => {
    expect(applyMutation(base, { seq: 1, kind: 'update', cardId: 'ghost', patch: { title: 'x' } })).toBe(base)
  })

  it('adds optimistic cards and can delete them', () => {
    const created = applyMutation(base, { seq: 1, kind: 'create', card: card('c', { version: 0 }) })
    expect(created.c?.version).toBe(0)
    const deleted = applyMutation(created, { seq: 2, kind: 'delete', cardId: 'c' })
    expect(deleted.c).toBeUndefined()
  })

  it('keeps a later update after a delete as a no-op', () => {
    const deleted = applyMutation(base, { seq: 1, kind: 'delete', cardId: 'a' })
    const after = applyMutation(deleted, { seq: 2, kind: 'update', cardId: 'a', patch: { title: 'zombie' } })
    expect(after.a).toBeUndefined()
  })
})

describe('foldMutations (replay ordering)', () => {
  it('replays in queue order so the later patch wins', () => {
    const queue: Mutation[] = [
      { seq: 1, kind: 'update', cardId: 'a', patch: { title: 'first' } },
      { seq: 2, kind: 'update', cardId: 'a', patch: { title: 'second' } },
      { seq: 3, kind: 'update', cardId: 'a', patch: { position: 4096 } },
    ]
    const folded = foldMutations(base, queue)
    expect(folded.a?.title).toBe('second')
    expect(folded.a?.position).toBe(4096)
    expect(folded.a?.version).toBe(1)
  })

  it('folds an update, a create and a delete into the expected map', () => {
    const queue: Mutation[] = [
      { seq: 1, kind: 'update', cardId: 'a', patch: { title: 'x' } },
      { seq: 2, kind: 'create', card: card('c', { version: 0 }) },
      { seq: 3, kind: 'delete', cardId: 'b' },
    ]
    const folded = foldMutations(base, queue)
    expect(Object.keys(folded).sort()).toEqual(['a', 'c'])
    expect(folded.a?.title).toBe('x')
    expect(folded.a?.version).toBe(1)
    expect(folded.c).toEqual(card('c', { version: 0 }))
    expect(folded.b).toBeUndefined()
  })

  it('replays a create followed by edits', () => {
    const queue: Mutation[] = [
      { seq: 1, kind: 'create', card: card('c', { version: 0, title: 'new' }) },
      { seq: 2, kind: 'update', cardId: 'c', patch: { title: 'new and improved' } },
    ]
    expect(foldMutations(base, queue).c?.title).toBe('new and improved')
  })
})

describe('queue helpers', () => {
  it('numbers mutations monotonically', () => {
    expect(nextSeq([])).toBe(1)
    const queue: Mutation[] = [
      { seq: 1, kind: 'delete', cardId: 'a' },
      { seq: 7, kind: 'delete', cardId: 'b' },
    ]
    expect(nextSeq(queue)).toBe(8)
  })

  it('drops only the head', () => {
    const queue: Mutation[] = [
      { seq: 1, kind: 'delete', cardId: 'a' },
      { seq: 2, kind: 'delete', cardId: 'b' },
    ]
    expect(dropFirst(queue).map((m) => m.seq)).toEqual([2])
  })

  it('drops every mutation for one card', () => {
    const queue: Mutation[] = [
      { seq: 1, kind: 'update', cardId: 'a', patch: { title: 'x' } },
      { seq: 2, kind: 'update', cardId: 'b', patch: { title: 'y' } },
      { seq: 3, kind: 'delete', cardId: 'a' },
      { seq: 4, kind: 'create', card: card('c') },
    ]
    expect(dropCardMutations(queue, 'a').map((m) => m.seq)).toEqual([2, 4])
  })

  it('exposes the mutation target card', () => {
    expect(mutationCardId({ seq: 1, kind: 'create', card: card('c') })).toBe('c')
    expect(mutationCardId({ seq: 2, kind: 'update', cardId: 'u', patch: {} })).toBe('u')
    expect(mutationCardId({ seq: 3, kind: 'delete', cardId: 'd' })).toBe('d')
  })
})

describe('expectedVersion (monotonic version checks)', () => {
  it('sends the latest acknowledged version', () => {
    expect(expectedVersion(base, 'a')).toBe(1)
    const acked = { ...base, a: card('a', { version: 4 }) }
    expect(expectedVersion(acked, 'a')).toBe(4)
  })

  it('is undefined for cards the server has never seen', () => {
    expect(expectedVersion(base, 'local-only')).toBeUndefined()
  })
})

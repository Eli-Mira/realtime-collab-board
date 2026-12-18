import type { Card } from '@collab/shared'

/**
 * Pure reconciliation core for the optimistic mutation queue.
 *
 * The UI always renders `foldMutations(serverBase, queue)`:
 * - the server snapshot is the only source of truth for versions,
 * - queued mutations are field patches replayed in order,
 * - a 409 replaces the base entity and drops only the rejected mutation, so
 *   later patches replay deterministically on top of the server state.
 */

export interface CardPatch {
  title?: string
  columnId?: string
  position?: number
}

export type Mutation =
  | { seq: number; kind: 'create'; card: Card }
  | { seq: number; kind: 'update'; cardId: string; patch: CardPatch }
  | { seq: number; kind: 'delete'; cardId: string }

export type CardMap = Readonly<Record<string, Card>>

export function mutationCardId(mutation: Mutation): string {
  return mutation.kind === 'create' ? mutation.card.id : mutation.cardId
}

export function applyMutation(cards: CardMap, mutation: Mutation): CardMap {
  switch (mutation.kind) {
    case 'create':
      return { ...cards, [mutation.card.id]: mutation.card }
    case 'update': {
      const current = cards[mutation.cardId]
      if (!current) return cards
      return { ...cards, [mutation.cardId]: { ...current, ...mutation.patch } }
    }
    case 'delete': {
      if (!(mutation.cardId in cards)) return cards
      const next = { ...cards }
      delete next[mutation.cardId]
      return next
    }
  }
}

/** Apply the whole queue in order. Pure: same inputs, same output. */
export function foldMutations(base: CardMap, queue: readonly Mutation[]): CardMap {
  return queue.reduce(applyMutation, base)
}

/** Monotonic sequence numbers within one workspace queue. */
export function nextSeq(queue: readonly Mutation[]): number {
  return queue.length === 0 ? 1 : Math.max(...queue.map((mutation) => mutation.seq)) + 1
}

/**
 * The version a mutation must send as `expectedVersion`: the last server
 * version we know about for that card. After each ack the base is updated, so
 * the next queued mutation for the same card automatically expects the newer
 * version.
 */
export function expectedVersion(base: CardMap, cardId: string): number | undefined {
  return base[cardId]?.version
}

/** Drop the first queued mutation (the one that was just sent). */
export function dropFirst(queue: readonly Mutation[]): Mutation[] {
  return queue.slice(1)
}

/** Drop everything queued for one card, e.g. after a server-side delete. */
export function dropCardMutations(queue: readonly Mutation[], cardId: string): Mutation[] {
  return queue.filter((mutation) => mutationCardId(mutation) !== cardId)
}

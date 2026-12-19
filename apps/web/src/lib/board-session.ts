import {
  byPosition,
  positionBetween,
  type Card,
  type Column,
  type Membership,
  type Role,
  type Workspace,
  type WsEvent,
} from '@collab/shared'
import { ApiRequestError, type ApiClient } from './api'
import type { OfflineStore } from './offline-store'
import {
  dropFirst,
  expectedVersion,
  foldMutations,
  mutationCardId,
  nextSeq,
  type CardPatch,
  type Mutation,
} from './sync-core'
import { SyncSocket } from './ws'

export interface BoardViewState {
  phase: 'loading' | 'ready' | 'error'
  error: string | null
  notice: string | null
  workspace: Workspace | null
  role: Role | null
  members: Membership[]
  columns: Column[]
  /** Local view: server snapshot with the pending queue folded on top. */
  cards: Record<string, Card>
  pending: number
  pendingCardIds: string[]
  wsConnected: boolean
  online: boolean
  lastConflictAt: number | null
}

export const EMPTY_BOARD_STATE: BoardViewState = {
  phase: 'loading',
  error: null,
  notice: null,
  workspace: null,
  role: null,
  members: [],
  columns: [],
  cards: {},
  pending: 0,
  pendingCardIds: [],
  wsConnected: false,
  online: true,
  lastConflictAt: null,
}

export interface BoardSessionOptions {
  workspaceId: string
  userId: string
  api: ApiClient
  store: OfflineStore
  wsUrl: string
  onState: (state: BoardViewState) => void
}

type SendOutcome = 'done' | 'retry'

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return 'Unexpected error'
}

/**
 * Imperative sync engine behind `useBoard`:
 *
 * - hydrates from IndexedDB, then replaces the snapshot with the server board,
 * - every mutation is applied locally first and persisted to the queue,
 * - the queue is replayed in order; PATCHes send the server version they were
 *   built on, so the server can reject stale writes with 409,
 * - on 409 the server entity becomes the new base, the rejected mutation is
 *   dropped, and later patches replay on top deterministically,
 * - WebSocket events update the base while pending patches keep local intent
 *   visible until it is acknowledged or rejected.
 */
export class BoardSession {
  private snapshot: { columns: Column[]; cards: Record<string, Card> } = { columns: [], cards: {} }
  private queue: Mutation[] = []
  private workspace: Workspace | null = null
  private role: Role | null = null
  private members: Membership[] = []
  private phase: 'loading' | 'ready' | 'error' = 'loading'
  private error: string | null = null
  private notice: string | null = null
  private online = true
  private wsConnected = false
  private lastConflictAt: number | null = null

  private socket: SyncSocket | null = null
  private flushing = false
  private stopped = false
  private retryTimer: ReturnType<typeof setInterval> | null = null

  constructor(private readonly options: BoardSessionOptions) {}

  async start(): Promise<void> {
    this.online = typeof navigator === 'undefined' ? true : navigator.onLine
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline)
      window.addEventListener('offline', this.handleOffline)
    }

    await this.hydrate()

    this.socket = new SyncSocket(this.options.wsUrl, this.options.workspaceId, {
      onEvent: (event) => this.handleEvent(event),
      onStatus: (connected) => this.handleWsStatus(connected),
    })
    this.socket.connect()

    this.retryTimer = setInterval(() => {
      if (this.online && this.queue.length > 0) void this.flush()
    }, 3000)
  }

  stop(): void {
    if (this.stopped) return
    this.stopped = true
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline)
      window.removeEventListener('offline', this.handleOffline)
    }
    if (this.retryTimer) clearInterval(this.retryTimer)
    this.retryTimer = null
    this.socket?.close()
    this.socket = null
  }

  /* ------------------------------ local edits ----------------------------- */

  async createCard(columnId: string, title: string): Promise<void> {
    const trimmed = title.trim()
    if (!trimmed) return
    const columnCards = this.cardsInColumn(columnId)
    const position = positionBetween(columnCards.at(-1)?.position ?? null, null)
    const card: Card = {
      id: crypto.randomUUID(),
      workspaceId: this.options.workspaceId,
      columnId,
      position,
      title: trimmed,
      version: 0,
      updatedAt: new Date().toISOString(),
    }
    this.enqueue({ seq: nextSeq(this.queue), kind: 'create', card })
  }

  async updateCard(cardId: string, patch: CardPatch): Promise<void> {
    if (Object.keys(patch).length === 0) return
    this.enqueue({ seq: nextSeq(this.queue), kind: 'update', cardId, patch })
  }

  async deleteCard(cardId: string): Promise<void> {
    this.enqueue({ seq: nextSeq(this.queue), kind: 'delete', cardId })
  }

  async moveCard(cardId: string, columnId: string, position: number): Promise<void> {
    await this.updateCard(cardId, { columnId, position })
  }

  /* --------------------------- column operations -------------------------- */
  // Columns are structural and online-only; they are not queued offline.

  async addColumn(title: string): Promise<void> {
    const trimmed = title.trim()
    if (!trimmed) return
    try {
      const column = await this.options.api.createColumn(this.options.workspaceId, this.options.userId, {
        title: trimmed,
      })
      this.upsertColumn(column)
      this.notice = null
      this.emit()
      await this.persistSnapshot()
    } catch (error) {
      this.notice = errorMessage(error)
      this.emit()
    }
  }

  async renameColumn(columnId: string, title: string): Promise<void> {
    const trimmed = title.trim()
    if (!trimmed) return
    try {
      const column = await this.options.api.updateColumn(columnId, this.options.userId, { title: trimmed })
      this.upsertColumn(column)
      this.notice = null
      this.emit()
      await this.persistSnapshot()
    } catch (error) {
      this.notice = errorMessage(error)
      this.emit()
    }
  }

  /* ------------------------------- internals ------------------------------ */

  private enqueue(mutation: Mutation): void {
    this.queue = [...this.queue, mutation]
    this.emit()
    void this.persistQueue()
    void this.flush()
  }

  private cardsInColumn(columnId: string): Card[] {
    return Object.values(foldMutations(this.snapshot.cards, this.queue))
      .filter((card) => card.columnId === columnId)
      .sort(byPosition)
  }

  private async hydrate(): Promise<void> {
    try {
      const snapshot = await this.options.store.loadSnapshot(this.options.workspaceId)
      if (snapshot) {
        this.snapshot = { columns: snapshot.columns, cards: snapshot.cards }
        this.phase = 'ready'
      }
      this.queue = await this.options.store.loadQueue(this.options.workspaceId)
      this.emit()
    } catch {
      // IndexedDB can be unavailable (private mode, disabled storage): the
      // session still works, it just cannot survive a reload.
    }
    await this.refresh()
  }

  private async refresh(): Promise<void> {
    try {
      const board = await this.options.api.getBoard(this.options.workspaceId, this.options.userId)
      this.workspace = board.workspace
      this.role = board.role
      this.members = board.members
      this.snapshot = {
        columns: [...board.columns].sort(byPosition),
        cards: Object.fromEntries(board.cards.map((card) => [card.id, card])),
      }
      this.phase = 'ready'
      this.error = null
      this.emit()
      await this.persistSnapshot()
    } catch (error) {
      if (this.phase === 'ready') return // keep the cached board usable offline
      this.phase = 'error'
      this.error = errorMessage(error)
      this.emit()
    }
  }

  private async flush(): Promise<void> {
    if (this.flushing || this.stopped) return
    this.flushing = true
    try {
      while (this.queue.length > 0 && this.online && !this.stopped) {
        const head = this.queue[0]
        if (!head) break
        const outcome = await this.dispatch(head)
        if (outcome === 'retry') break
        this.queue = dropFirst(this.queue)
        this.emit()
        await this.persistQueue()
        await this.persistSnapshot()
      }
    } finally {
      this.flushing = false
    }
  }

  private async dispatch(mutation: Mutation): Promise<SendOutcome> {
    const { api, userId, workspaceId } = this.options
    try {
      if (mutation.kind === 'create') {
        const result = await api.createCard(workspaceId, userId, {
          id: mutation.card.id,
          columnId: mutation.card.columnId,
          title: mutation.card.title,
          position: mutation.card.position,
        })
        const card = result.kind === 'created' ? result.card : result.current
        this.setBaseCard(card)
        return 'done'
      }

      if (mutation.kind === 'update') {
        const baseVersion = expectedVersion(this.snapshot.cards, mutation.cardId)
        if (baseVersion === undefined) {
          // The card is gone from the server base (rejected create, remote delete):
          // the patch has nothing to apply to, so drop it and tell the user.
          this.notice = 'A queued edit was dropped because the card no longer exists'
          this.emit()
          return 'done'
        }
        const result = await api.updateCard(mutation.cardId, userId, {
          ...mutation.patch,
          expectedVersion: baseVersion,
        })
        if (result.kind === 'ok') {
          this.setBaseCard(result.card)
        } else if (result.kind === 'conflict') {
          // Server wins the base; the rejected patch is dropped and later
          // patches for this card replay on top of the returned entity.
          this.setBaseCard(result.current)
          this.lastConflictAt = Date.now()
        }
        return 'done'
      }

      await api.deleteCard(mutation.cardId, userId)
      this.removeBaseCard(mutation.cardId)
      return 'done'
    } catch (error) {
      if (error instanceof ApiRequestError && error.status >= 400 && error.status < 500) {
        // Forbidden / unauthorized / gone: replaying cannot succeed.
        this.notice = error.message
        this.emit()
        return 'done'
      }
      return 'retry' // network or server failure: keep the mutation queued
    }
  }

  private handleEvent(event: WsEvent): void {
    switch (event.type) {
      case 'card.created':
      case 'card.updated':
        this.setBaseCard(event.card)
        break
      case 'card.deleted': {
        this.removeBaseCard(event.cardId)
        // The card is gone on the server; queued edits for it are moot.
        this.queue = this.queue.filter((mutation) => mutationCardId(mutation) !== event.cardId)
        void this.persistQueue()
        break
      }
      case 'column.created':
      case 'column.updated':
        this.upsertColumn(event.column)
        break
      case 'column.deleted':
        this.snapshot = {
          columns: this.snapshot.columns.filter((column) => column.id !== event.columnId),
          cards: this.snapshot.cards,
        }
        break
    }
    this.emit()
    void this.persistSnapshot()
  }

  private handleWsStatus(connected: boolean): void {
    this.wsConnected = connected
    this.emit()
    if (connected) void this.resync()
  }

  private async resync(): Promise<void> {
    if (this.flushing) return
    await this.refresh()
    await this.flush()
  }

  private readonly handleOnline = (): void => {
    this.online = true
    this.emit()
    this.socket?.reconnectNow()
    void this.flush()
  }

  private readonly handleOffline = (): void => {
    this.online = false
    this.emit()
  }

  private setBaseCard(card: Card): void {
    this.snapshot = { ...this.snapshot, cards: { ...this.snapshot.cards, [card.id]: card } }
  }

  private removeBaseCard(cardId: string): void {
    if (!(cardId in this.snapshot.cards)) return
    const cards = { ...this.snapshot.cards }
    delete cards[cardId]
    this.snapshot = { ...this.snapshot, cards }
  }

  private upsertColumn(column: Column): void {
    const columns = this.snapshot.columns.filter((existing) => existing.id !== column.id)
    this.snapshot = { ...this.snapshot, columns: [...columns, column].sort(byPosition) }
  }

  private emit(): void {
    this.options.onState({
      phase: this.phase,
      error: this.error,
      notice: this.notice,
      workspace: this.workspace,
      role: this.role,
      members: this.members,
      columns: this.snapshot.columns,
      cards: foldMutations(this.snapshot.cards, this.queue),
      pending: this.queue.length,
      pendingCardIds: [...new Set(this.queue.map(mutationCardId))],
      wsConnected: this.wsConnected,
      online: this.online,
      lastConflictAt: this.lastConflictAt,
    })
  }

  private async persistSnapshot(): Promise<void> {
    try {
      await this.options.store.saveSnapshot({
        workspaceId: this.options.workspaceId,
        columns: this.snapshot.columns,
        cards: this.snapshot.cards,
        savedAt: new Date().toISOString(),
      })
    } catch {
      // Best effort: persistence failure must not break live editing.
    }
  }

  private async persistQueue(): Promise<void> {
    try {
      await this.options.store.saveQueue(this.options.workspaceId, this.queue)
    } catch {
      // Best effort, see above.
    }
  }
}

import { byPosition, type Card, type Column, type Membership, type Workspace } from '@collab/shared'
import type {
  CardPatch,
  CardUpdateResult,
  ColumnPatch,
  CreateCardResult,
  NewCard,
  NewColumn,
  Repository,
} from './types.js'

export interface MemoryRepositoryOptions {
  /** Injectable clock keeps tests deterministic. */
  now?: () => Date
}

/**
 * In-memory repository. Used by unit/API tests and by the demo mode, so the
 * whole app runs with zero infrastructure. State is process-local and
 * non-durable by design.
 */
export class MemoryRepository implements Repository {
  readonly kind = 'memory' as const

  private readonly workspaces = new Map<string, Workspace>()
  private readonly memberships = new Map<string, Membership>()
  private readonly columns = new Map<string, Column>()
  private readonly cards = new Map<string, Card>()
  private readonly now: () => Date

  constructor(options: MemoryRepositoryOptions = {}) {
    this.now = options.now ?? (() => new Date())
  }

  private timestamp(): string {
    return this.now().toISOString()
  }

  private static memberKey(workspaceId: string, userId: string): string {
    return `${workspaceId}:${userId}`
  }

  async listWorkspacesForUser(userId: string): Promise<Workspace[]> {
    const ids = new Set(
      [...this.memberships.values()].filter((m) => m.userId === userId).map((m) => m.workspaceId),
    )
    return [...this.workspaces.values()]
      .filter((workspace) => ids.has(workspace.id))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
  }

  async getWorkspace(id: string): Promise<Workspace | undefined> {
    return this.workspaces.get(id)
  }

  async createWorkspace(workspace: Workspace): Promise<Workspace> {
    this.workspaces.set(workspace.id, workspace)
    return workspace
  }

  async deleteWorkspace(id: string): Promise<boolean> {
    if (!this.workspaces.delete(id)) return false
    for (const [key, membership] of this.memberships) {
      if (membership.workspaceId === id) this.memberships.delete(key)
    }
    for (const [columnId, column] of this.columns) {
      if (column.workspaceId === id) this.columns.delete(columnId)
    }
    for (const [cardId, card] of this.cards) {
      if (card.workspaceId === id) this.cards.delete(cardId)
    }
    return true
  }

  async getMembership(workspaceId: string, userId: string): Promise<Membership | undefined> {
    return this.memberships.get(MemoryRepository.memberKey(workspaceId, userId))
  }

  async listMemberships(workspaceId: string): Promise<Membership[]> {
    return [...this.memberships.values()]
      .filter((m) => m.workspaceId === workspaceId)
      .sort((a, b) => a.role.localeCompare(b.role) || a.userId.localeCompare(b.userId))
  }

  async setMembership(membership: Membership): Promise<Membership> {
    this.memberships.set(MemoryRepository.memberKey(membership.workspaceId, membership.userId), membership)
    return membership
  }

  async listColumns(workspaceId: string): Promise<Column[]> {
    return [...this.columns.values()].filter((c) => c.workspaceId === workspaceId).sort(byPosition)
  }

  async getColumn(id: string): Promise<Column | undefined> {
    return this.columns.get(id)
  }

  async createColumn(column: NewColumn): Promise<Column> {
    const timestamp = this.timestamp()
    const created: Column = { ...column, createdAt: timestamp, updatedAt: timestamp }
    this.columns.set(created.id, created)
    return created
  }

  async updateColumn(id: string, patch: ColumnPatch): Promise<Column | undefined> {
    const current = this.columns.get(id)
    if (!current) return undefined
    const updated: Column = { ...current, ...patch, updatedAt: this.timestamp() }
    this.columns.set(id, updated)
    return updated
  }

  async deleteColumn(id: string): Promise<Column | undefined> {
    const current = this.columns.get(id)
    if (!current) return undefined
    this.columns.delete(id)
    for (const [cardId, card] of this.cards) {
      if (card.columnId === id) this.cards.delete(cardId)
    }
    return current
  }

  async listCards(workspaceId: string): Promise<Card[]> {
    return [...this.cards.values()]
      .filter((card) => card.workspaceId === workspaceId)
      .sort((a, b) => a.columnId.localeCompare(b.columnId) || byPosition(a, b))
  }

  async getCard(id: string): Promise<Card | undefined> {
    return this.cards.get(id)
  }

  async createCard(card: NewCard): Promise<CreateCardResult> {
    const existing = this.cards.get(card.id)
    if (existing) return { status: 'exists', card: existing }
    const created: Card = { ...card, version: 1, updatedAt: this.timestamp() }
    this.cards.set(created.id, created)
    return { status: 'ok', card: created }
  }

  async updateCard(id: string, patch: CardPatch, expectedVersion: number): Promise<CardUpdateResult> {
    const current = this.cards.get(id)
    if (!current) return { status: 'not_found' }
    if (current.version !== expectedVersion) return { status: 'conflict', current }
    const updated: Card = {
      ...current,
      ...patch,
      version: current.version + 1,
      updatedAt: this.timestamp(),
    }
    this.cards.set(id, updated)
    return { status: 'ok', card: updated }
  }

  async deleteCard(id: string): Promise<Card | undefined> {
    const current = this.cards.get(id)
    if (!current) return undefined
    this.cards.delete(id)
    return current
  }

  async close(): Promise<void> {
    // Nothing to release.
  }
}

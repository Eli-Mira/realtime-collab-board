import type { Card, Column, Membership, Workspace } from '@collab/shared'

export interface ColumnPatch {
  title?: string
  position?: number
}

export interface CardPatch {
  title?: string
  columnId?: string
  position?: number
}

export type CardUpdateResult =
  | { status: 'ok'; card: Card }
  | { status: 'conflict'; current: Card }
  | { status: 'not_found' }

export type CreateCardResult =
  | { status: 'ok'; card: Card }
  | { status: 'exists'; card: Card }

export interface NewCard {
  id: string
  workspaceId: string
  columnId: string
  title: string
  position: number
}

export interface NewColumn {
  id: string
  workspaceId: string
  title: string
  position: number
}

/**
 * Storage port. Two implementations: in-memory for tests and demos, Postgres
 * for real deployments. Routes only depend on this interface.
 */
export interface Repository {
  readonly kind: 'memory' | 'postgres'

  listWorkspacesForUser(userId: string): Promise<Workspace[]>
  getWorkspace(id: string): Promise<Workspace | undefined>
  createWorkspace(workspace: Workspace): Promise<Workspace>
  /** Removes the workspace and everything scoped to it (members, columns, cards). */
  deleteWorkspace(id: string): Promise<boolean>

  getMembership(workspaceId: string, userId: string): Promise<Membership | undefined>
  listMemberships(workspaceId: string): Promise<Membership[]>
  setMembership(membership: Membership): Promise<Membership>

  listColumns(workspaceId: string): Promise<Column[]>
  getColumn(id: string): Promise<Column | undefined>
  createColumn(column: NewColumn): Promise<Column>
  updateColumn(id: string, patch: ColumnPatch): Promise<Column | undefined>
  deleteColumn(id: string): Promise<Column | undefined>

  listCards(workspaceId: string): Promise<Card[]>
  getCard(id: string): Promise<Card | undefined>
  createCard(card: NewCard): Promise<CreateCardResult>
  updateCard(id: string, patch: CardPatch, expectedVersion: number): Promise<CardUpdateResult>
  deleteCard(id: string): Promise<Card | undefined>

  close(): Promise<void>
}

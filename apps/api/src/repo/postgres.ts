import { Pool } from 'pg'
import type { Card, Column, Membership, Workspace } from '@collab/shared'
import type {
  CardPatch,
  CardUpdateResult,
  ColumnPatch,
  CreateCardResult,
  NewCard,
  NewColumn,
  Repository,
} from './types.js'
import { migrate } from './migrate.js'

interface WorkspaceRow {
  id: string
  name: string
  created_at: Date
}
interface MembershipRow {
  workspace_id: string
  user_id: string
  role: Membership['role']
}
interface ColumnRow {
  id: string
  workspace_id: string
  title: string
  position: number
  created_at: Date
  updated_at: Date
}
interface CardRow {
  id: string
  workspace_id: string
  column_id: string
  position: number
  title: string
  version: number
  updated_at: Date
}

const toWorkspace = (row: WorkspaceRow): Workspace => ({
  id: row.id,
  name: row.name,
  createdAt: row.created_at.toISOString(),
})
const toMembership = (row: MembershipRow): Membership => ({
  workspaceId: row.workspace_id,
  userId: row.user_id,
  role: row.role,
})
const toColumn = (row: ColumnRow): Column => ({
  id: row.id,
  workspaceId: row.workspace_id,
  title: row.title,
  position: row.position,
  createdAt: row.created_at.toISOString(),
  updatedAt: row.updated_at.toISOString(),
})
const toCard = (row: CardRow): Card => ({
  id: row.id,
  workspaceId: row.workspace_id,
  columnId: row.column_id,
  position: row.position,
  title: row.title,
  version: row.version,
  updatedAt: row.updated_at.toISOString(),
})

/** Postgres-backed repository. One Pool per process. */
export class PostgresRepository implements Repository {
  readonly kind = 'postgres' as const

  private constructor(private readonly pool: Pool) {}

  /** Connect, verify the server is reachable, and apply pending migrations. */
  static async connect(databaseUrl: string): Promise<PostgresRepository> {
    const pool = new Pool({ connectionString: databaseUrl })
    await pool.query('SELECT 1')
    await migrate(pool)
    return new PostgresRepository(pool)
  }

  async listWorkspacesForUser(userId: string): Promise<Workspace[]> {
    const { rows } = await this.pool.query<WorkspaceRow>(
      `SELECT w.* FROM workspaces w
         JOIN memberships m ON m.workspace_id = w.id
        WHERE m.user_id = $1
        ORDER BY w.created_at, w.id`,
      [userId],
    )
    return rows.map(toWorkspace)
  }

  async getWorkspace(id: string): Promise<Workspace | undefined> {
    const { rows } = await this.pool.query<WorkspaceRow>('SELECT * FROM workspaces WHERE id = $1', [id])
    return rows[0] ? toWorkspace(rows[0]) : undefined
  }

  async createWorkspace(workspace: Workspace): Promise<Workspace> {
    const { rows } = await this.pool.query<WorkspaceRow>(
      `INSERT INTO workspaces (id, name, created_at) VALUES ($1, $2, $3) RETURNING *`,
      [workspace.id, workspace.name, workspace.createdAt],
    )
    return toWorkspace(rows[0]!)
  }

  async deleteWorkspace(id: string): Promise<boolean> {
    const result = await this.pool.query('DELETE FROM workspaces WHERE id = $1', [id])
    return (result.rowCount ?? 0) > 0
  }

  async getMembership(workspaceId: string, userId: string): Promise<Membership | undefined> {
    const { rows } = await this.pool.query<MembershipRow>(
      'SELECT * FROM memberships WHERE workspace_id = $1 AND user_id = $2',
      [workspaceId, userId],
    )
    return rows[0] ? toMembership(rows[0]) : undefined
  }

  async listMemberships(workspaceId: string): Promise<Membership[]> {
    const { rows } = await this.pool.query<MembershipRow>(
      'SELECT * FROM memberships WHERE workspace_id = $1 ORDER BY role, user_id',
      [workspaceId],
    )
    return rows.map(toMembership)
  }

  async setMembership(membership: Membership): Promise<Membership> {
    const { rows } = await this.pool.query<MembershipRow>(
      `INSERT INTO memberships (workspace_id, user_id, role) VALUES ($1, $2, $3)
       ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = EXCLUDED.role
       RETURNING *`,
      [membership.workspaceId, membership.userId, membership.role],
    )
    return toMembership(rows[0]!)
  }

  async listColumns(workspaceId: string): Promise<Column[]> {
    const { rows } = await this.pool.query<ColumnRow>(
      'SELECT * FROM board_columns WHERE workspace_id = $1 ORDER BY position, id',
      [workspaceId],
    )
    return rows.map(toColumn)
  }

  async getColumn(id: string): Promise<Column | undefined> {
    const { rows } = await this.pool.query<ColumnRow>('SELECT * FROM board_columns WHERE id = $1', [id])
    return rows[0] ? toColumn(rows[0]) : undefined
  }

  async createColumn(column: NewColumn): Promise<Column> {
    const { rows } = await this.pool.query<ColumnRow>(
      `INSERT INTO board_columns (id, workspace_id, title, position) VALUES ($1, $2, $3, $4) RETURNING *`,
      [column.id, column.workspaceId, column.title, column.position],
    )
    return toColumn(rows[0]!)
  }

  async updateColumn(id: string, patch: ColumnPatch): Promise<Column | undefined> {
    const { rows } = await this.pool.query<ColumnRow>(
      `UPDATE board_columns
          SET title = COALESCE($2, title),
              position = COALESCE($3, position),
              updated_at = now()
        WHERE id = $1
        RETURNING *`,
      [id, patch.title ?? null, patch.position ?? null],
    )
    return rows[0] ? toColumn(rows[0]) : undefined
  }

  async deleteColumn(id: string): Promise<Column | undefined> {
    const { rows } = await this.pool.query<ColumnRow>('DELETE FROM board_columns WHERE id = $1 RETURNING *', [id])
    return rows[0] ? toColumn(rows[0]) : undefined
  }

  async listCards(workspaceId: string): Promise<Card[]> {
    const { rows } = await this.pool.query<CardRow>(
      'SELECT * FROM cards WHERE workspace_id = $1 ORDER BY column_id, position, id',
      [workspaceId],
    )
    return rows.map(toCard)
  }

  async getCard(id: string): Promise<Card | undefined> {
    const { rows } = await this.pool.query<CardRow>('SELECT * FROM cards WHERE id = $1', [id])
    return rows[0] ? toCard(rows[0]) : undefined
  }

  async createCard(card: NewCard): Promise<CreateCardResult> {
    // ON CONFLICT makes replayed offline creates idempotent instead of 500s.
    const { rows } = await this.pool.query<CardRow>(
      `INSERT INTO cards (id, workspace_id, column_id, title, position)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO NOTHING
       RETURNING *`,
      [card.id, card.workspaceId, card.columnId, card.title, card.position],
    )
    if (rows[0]) return { status: 'ok', card: toCard(rows[0]) }
    const existing = await this.getCard(card.id)
    if (!existing) throw new Error('createCard conflicted but no card was found')
    return { status: 'exists', card: existing }
  }

  async updateCard(id: string, patch: CardPatch, expectedVersion: number): Promise<CardUpdateResult> {
    // The version check and the write are one atomic statement.
    const { rows } = await this.pool.query<CardRow>(
      `UPDATE cards
          SET title = COALESCE($3, title),
              column_id = COALESCE($4, column_id),
              position = COALESCE($5, position),
              version = version + 1,
              updated_at = now()
        WHERE id = $1 AND version = $2
        RETURNING *`,
      [id, expectedVersion, patch.title ?? null, patch.columnId ?? null, patch.position ?? null],
    )
    if (rows[0]) return { status: 'ok', card: toCard(rows[0]) }
    const current = await this.getCard(id)
    if (!current) return { status: 'not_found' }
    return { status: 'conflict', current }
  }

  async deleteCard(id: string): Promise<Card | undefined> {
    const { rows } = await this.pool.query<CardRow>('DELETE FROM cards WHERE id = $1 RETURNING *', [id])
    return rows[0] ? toCard(rows[0]) : undefined
  }

  async close(): Promise<void> {
    await this.pool.end()
  }
}

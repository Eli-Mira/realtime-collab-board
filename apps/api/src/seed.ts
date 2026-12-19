import {
  DEMO_USER_IDS,
  DEMO_WORKSPACE_ID,
  type Card,
  type Column,
  type Membership,
  type Workspace,
} from '@collab/shared'
import type { Repository } from './repo/types.js'

/** Fixed timestamp so seeded data is deterministic across runs. */
export const SEEDED_AT = '2026-01-05T09:00:00.000Z'

export const DEMO_WORKSPACE: Workspace = {
  id: DEMO_WORKSPACE_ID,
  name: 'Night Shift Dispatch',
  createdAt: SEEDED_AT,
}

export const DEMO_MEMBERSHIPS: Membership[] = [
  { workspaceId: DEMO_WORKSPACE_ID, userId: DEMO_USER_IDS.alice, role: 'owner' },
  { workspaceId: DEMO_WORKSPACE_ID, userId: DEMO_USER_IDS.bob, role: 'editor' },
  { workspaceId: DEMO_WORKSPACE_ID, userId: DEMO_USER_IDS.carol, role: 'viewer' },
]

export const DEMO_COLUMNS: readonly [Column, Column, Column] = [
  {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    workspaceId: DEMO_WORKSPACE_ID,
    title: 'Intake',
    position: 1024,
    createdAt: SEEDED_AT,
    updatedAt: SEEDED_AT,
  },
  {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
    workspaceId: DEMO_WORKSPACE_ID,
    title: 'In flight',
    position: 2048,
    createdAt: SEEDED_AT,
    updatedAt: SEEDED_AT,
  },
  {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
    workspaceId: DEMO_WORKSPACE_ID,
    title: 'Settled',
    position: 3072,
    createdAt: SEEDED_AT,
    updatedAt: SEEDED_AT,
  },
]

const card = (id: string, columnId: string, position: number, title: string): Card => ({
  id,
  workspaceId: DEMO_WORKSPACE_ID,
  columnId,
  position,
  title,
  version: 1,
  updatedAt: SEEDED_AT,
})

export const DEMO_CARDS: Card[] = [
  card('cccccccc-cccc-4ccc-8ccc-ccccccccccc1', DEMO_COLUMNS[0].id, 1024, 'Flaky sync test on Node 20'),
  card('cccccccc-cccc-4ccc-8ccc-ccccccccccc2', DEMO_COLUMNS[0].id, 2048, 'Offline banner fails contrast'),
  card('cccccccc-cccc-4ccc-8ccc-ccccccccccc3', DEMO_COLUMNS[1].id, 1024, 'Draft ADR: optimistic concurrency vs CRDT'),
  card('cccccccc-cccc-4ccc-8ccc-ccccccccccc4', DEMO_COLUMNS[1].id, 2048, 'Viewer can see write buttons'),
  card('cccccccc-cccc-4ccc-8ccc-ccccccccccc5', DEMO_COLUMNS[2].id, 1024, 'Reconnect storm after laptop sleep'),
  card('cccccccc-cccc-4ccc-8ccc-ccccccccccc6', DEMO_COLUMNS[2].id, 2048, 'Fractional index drift at 50 cards'),
]

/**
 * Idempotent demo seed: does nothing if the demo workspace already exists.
 * The in-memory repo uses it on boot; the Postgres seed script uses the same
 * data so both modes show the same board.
 */
export async function seedDemo(repo: Repository): Promise<void> {
  if (await repo.getWorkspace(DEMO_WORKSPACE_ID)) return
  await repo.createWorkspace(DEMO_WORKSPACE)
  for (const membership of DEMO_MEMBERSHIPS) await repo.setMembership(membership)
  for (const column of DEMO_COLUMNS) {
    await repo.createColumn({ id: column.id, workspaceId: column.workspaceId, title: column.title, position: column.position })
  }
  for (const demoCard of DEMO_CARDS) {
    await repo.createCard({
      id: demoCard.id,
      workspaceId: demoCard.workspaceId,
      columnId: demoCard.columnId,
      title: demoCard.title,
      position: demoCard.position,
    })
  }
}

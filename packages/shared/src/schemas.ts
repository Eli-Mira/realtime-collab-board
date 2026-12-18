import { z } from 'zod'

export const uuidSchema = z.uuid()

const positionSchema = z.number().refine(Number.isFinite, 'Position must be a finite number')

export const roleSchema = z.enum(['owner', 'editor', 'viewer'])
export type Role = z.infer<typeof roleSchema>

export const workspaceSchema = z.object({
  id: uuidSchema,
  name: z.string().min(1).max(80),
  createdAt: z.iso.datetime(),
})
export type Workspace = z.infer<typeof workspaceSchema>

export const membershipSchema = z.object({
  workspaceId: uuidSchema,
  userId: uuidSchema,
  role: roleSchema,
})
export type Membership = z.infer<typeof membershipSchema>

export const columnSchema = z.object({
  id: uuidSchema,
  workspaceId: uuidSchema,
  title: z.string().min(1).max(80),
  position: positionSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type Column = z.infer<typeof columnSchema>

export const cardSchema = z.object({
  id: uuidSchema,
  workspaceId: uuidSchema,
  columnId: uuidSchema,
  position: positionSchema,
  title: z.string().min(1).max(500),
  version: z.number().int().nonnegative(),
  updatedAt: z.iso.datetime(),
})
export type Card = z.infer<typeof cardSchema>

export const boardSchema = z.object({
  workspace: workspaceSchema,
  role: roleSchema,
  members: z.array(membershipSchema),
  columns: z.array(columnSchema),
  cards: z.array(cardSchema),
})
export type Board = z.infer<typeof boardSchema>

/* ------------------------------- REST inputs ------------------------------ */

export const createWorkspaceInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
})
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceInputSchema>

export const createColumnInputSchema = z.object({
  title: z.string().trim().min(1).max(80),
  position: positionSchema.optional(),
})
export type CreateColumnInput = z.infer<typeof createColumnInputSchema>

export const updateColumnInputSchema = z
  .object({
    title: z.string().trim().min(1).max(80).optional(),
    position: positionSchema.optional(),
  })
  .refine((value) => value.title !== undefined || value.position !== undefined, {
    message: 'Provide title or position',
  })
export type UpdateColumnInput = z.infer<typeof updateColumnInputSchema>

export const createCardInputSchema = z.object({
  // Optional client-generated id: optimistic creates need an id before the
  // server answers, and replays after reconnect must stay idempotent.
  id: uuidSchema.optional(),
  columnId: uuidSchema,
  title: z.string().trim().min(1).max(500),
  position: positionSchema.optional(),
})
export type CreateCardInput = z.infer<typeof createCardInputSchema>

export const updateCardInputSchema = z
  .object({
    title: z.string().trim().min(1).max(500).optional(),
    columnId: uuidSchema.optional(),
    position: positionSchema.optional(),
    expectedVersion: z.number().int().nonnegative(),
  })
  .refine(
    (value) => value.title !== undefined || value.columnId !== undefined || value.position !== undefined,
    { message: 'Provide at least one of title, columnId or position' },
  )
export type UpdateCardInput = z.infer<typeof updateCardInputSchema>

export const addMemberInputSchema = z.object({
  userId: uuidSchema,
  role: z.enum(['editor', 'viewer']),
})
export type AddMemberInput = z.infer<typeof addMemberInputSchema>

/* ------------------------------ REST outputs ------------------------------ */

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
})
export type ApiErrorBody = z.infer<typeof apiErrorSchema>

/** 409 body for a stale `expectedVersion`: the error plus the server's current card. */
export const cardConflictSchema = apiErrorSchema.extend({ current: cardSchema })
export type CardConflict = z.infer<typeof cardConflictSchema>

export const ERROR_CODES = {
  unauthorized: 'unauthorized',
  forbidden: 'forbidden',
  notFound: 'not_found',
  validation: 'validation_error',
  versionConflict: 'version_conflict',
  internal: 'internal_error',
} as const
export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES]

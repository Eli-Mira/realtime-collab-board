import { z } from 'zod'
import { cardSchema, columnSchema, uuidSchema } from './schemas.js'

/* ------------------------- client -> server frames ------------------------ */

export const wsClientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('subscribe'), workspaceId: uuidSchema }),
  z.object({ type: z.literal('unsubscribe'), workspaceId: uuidSchema }),
  z.object({ type: z.literal('ping') }),
])
export type WsClientMessage = z.infer<typeof wsClientMessageSchema>

/* ------------------------- server -> client frames ------------------------ */

/** A committed write, broadcast to everyone in the workspace room. */
export const wsEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('card.created'), workspaceId: uuidSchema, card: cardSchema }),
  z.object({ type: z.literal('card.updated'), workspaceId: uuidSchema, card: cardSchema }),
  z.object({ type: z.literal('card.deleted'), workspaceId: uuidSchema, cardId: uuidSchema, columnId: uuidSchema }),
  z.object({ type: z.literal('column.created'), workspaceId: uuidSchema, column: columnSchema }),
  z.object({ type: z.literal('column.updated'), workspaceId: uuidSchema, column: columnSchema }),
  z.object({ type: z.literal('column.deleted'), workspaceId: uuidSchema, columnId: uuidSchema }),
])
export type WsEvent = z.infer<typeof wsEventSchema>

export const wsServerMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('subscribed'), workspaceId: uuidSchema }),
  z.object({ type: z.literal('event'), event: wsEventSchema }),
  z.object({ type: z.literal('error'), code: z.string(), message: z.string() }),
  z.object({ type: z.literal('pong') }),
])
export type WsServerMessage = z.infer<typeof wsServerMessageSchema>

/** Parse an untrusted WebSocket frame; returns null instead of throwing. */
export function parseWsServerMessage(raw: string): WsServerMessage | null {
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return null
  }
  const parsed = wsServerMessageSchema.safeParse(json)
  return parsed.success ? parsed.data : null
}

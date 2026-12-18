import WebSocket from 'ws'
import type { FastifyInstance } from 'fastify'
import {
  uuidSchema,
  wsClientMessageSchema,
  type WsServerMessage,
} from '@collab/shared'
import type { Repository } from '../repo/types.js'
import type { WsHub } from './hub.js'

export function sendWs(socket: WebSocket, message: WsServerMessage): void {
  if (socket.readyState !== WebSocket.OPEN) return
  socket.send(JSON.stringify(message))
}

/**
 * The /ws endpoint. Identity comes from ?userId= (browsers cannot set headers
 * on a WebSocket handshake); every subscribe is checked against the same
 * membership table REST uses. Viewers may join rooms and receive broadcasts,
 * but they cannot write over REST - and nothing can be written over this
 * socket at all, it is receive-only for clients.
 */
export function registerWsRoute(
  app: FastifyInstance,
  deps: { repo: Repository; hub: WsHub },
): void {
  app.get('/ws', { websocket: true }, (socket, request) => {
    const url = new URL(request.url, 'http://internal')
    const parsedUser = uuidSchema.safeParse(url.searchParams.get('userId'))
    const userId = parsedUser.success ? parsedUser.data : null

    const handle = async (raw: string): Promise<void> => {
      let json: unknown
      try {
        json = JSON.parse(raw)
      } catch {
        return sendWs(socket, { type: 'error', code: 'invalid_message', message: 'Frames must be JSON' })
      }
      const parsed = wsClientMessageSchema.safeParse(json)
      if (!parsed.success) {
        return sendWs(socket, { type: 'error', code: 'invalid_message', message: 'Unknown frame type' })
      }
      const message = parsed.data
      if (message.type === 'ping') return sendWs(socket, { type: 'pong' })
      if (message.type === 'unsubscribe') {
        deps.hub.leave(message.workspaceId, socket)
        return
      }
      if (!userId) {
        return sendWs(socket, { type: 'error', code: 'unauthorized', message: 'Connect with ?userId=<uuid>' })
      }
      const membership = await deps.repo.getMembership(message.workspaceId, userId)
      if (!membership) {
        return sendWs(socket, { type: 'error', code: 'forbidden', message: 'You are not a member of this workspace' })
      }
      deps.hub.join(message.workspaceId, socket)
      sendWs(socket, { type: 'subscribed', workspaceId: message.workspaceId })
    }

    socket.on('message', (raw) => {
      handle(raw.toString()).catch((error: unknown) => {
        app.log.error(error)
        sendWs(socket, { type: 'error', code: 'internal_error', message: 'Unexpected server error' })
      })
    })
    socket.on('close', () => deps.hub.leaveAll(socket))
  })
}

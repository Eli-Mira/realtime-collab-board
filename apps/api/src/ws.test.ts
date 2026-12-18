import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import type { FastifyInstance } from 'fastify'
import {
  DEMO_USER_IDS,
  DEMO_WORKSPACE_ID,
  parseWsServerMessage,
  type WsServerMessage,
} from '@collab/shared'
import { buildServer } from './server.js'
import { MemoryRepository } from './repo/memory.js'
import { DEMO_CARDS, seedDemo } from './seed.js'

const CARD_ID = DEMO_CARDS[0]!.id

/** Small typed WS client with a message queue so tests never race the socket. */
class TestSocket {
  private readonly socket: WebSocket
  private readonly messages: WsServerMessage[] = []
  private readonly waiters: Array<(message: WsServerMessage) => void> = []

  private constructor(socket: WebSocket) {
    this.socket = socket
    socket.on('message', (raw) => {
      const message = parseWsServerMessage(raw.toString())
      if (!message) return
      const waiter = this.waiters.shift()
      if (waiter) waiter(message)
      else this.messages.push(message)
    })
  }

  static async connect(url: string): Promise<TestSocket> {
    const socket = new WebSocket(url)
    const client = new TestSocket(socket)
    await new Promise<void>((resolve, reject) => {
      socket.once('open', () => resolve())
      socket.once('error', reject)
    })
    return client
  }

  send(message: unknown): void {
    this.socket.send(JSON.stringify(message))
  }

  next(timeoutMs = 2000): Promise<WsServerMessage> {
    const queued = this.messages.shift()
    if (queued) return Promise.resolve(queued)
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for a WebSocket message')), timeoutMs)
      this.waiters.push((message) => {
        clearTimeout(timer)
        resolve(message)
      })
    })
  }

  async expectSilence(ms = 150): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms))
    expect(this.messages).toEqual([])
  }

  close(): void {
    this.socket.close()
  }
}

let app: FastifyInstance
let baseUrl: string
const sockets: TestSocket[] = []

async function startServer(): Promise<FastifyInstance> {
  const repo = new MemoryRepository()
  await seedDemo(repo)
  app = await buildServer({ config: { corsOrigin: 'http://localhost:3000' }, repo })
  baseUrl = await app.listen({ port: 0, host: '127.0.0.1' })
  return app
}

async function connect(userId?: string): Promise<TestSocket> {
  const query = userId ? `?userId=${userId}` : ''
  const socket = await TestSocket.connect(`${baseUrl.replace('http', 'ws')}/ws${query}`)
  sockets.push(socket)
  return socket
}

beforeEach(async () => {
  await startServer()
})

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.close()
  await new Promise((resolve) => setTimeout(resolve, 20))
  await app.close()
})

describe('WebSocket rooms', () => {
  it('lets a viewer subscribe and receive broadcasts', async () => {
    const viewer = await connect(DEMO_USER_IDS.carol)
    viewer.send({ type: 'subscribe', workspaceId: DEMO_WORKSPACE_ID })
    expect(await viewer.next()).toEqual({ type: 'subscribed', workspaceId: DEMO_WORKSPACE_ID })

    const patch = await app.inject({
      method: 'PATCH',
      url: `/api/cards/${CARD_ID}`,
      headers: { 'x-user-id': DEMO_USER_IDS.bob },
      payload: { title: 'Broadcast me', expectedVersion: 1 },
    })
    expect(patch.statusCode).toBe(200)

    const message = await viewer.next()
    expect(message.type).toBe('event')
    if (message.type !== 'event') throw new Error('unreachable')
    expect(message.event.type).toBe('card.updated')
    if (message.event.type !== 'card.updated') throw new Error('unreachable')
    expect(message.event.card.id).toBe(CARD_ID)
    expect(message.event.card.version).toBe(2)
    expect(message.event.card.title).toBe('Broadcast me')
  })

  it('still rejects viewer writes over REST', async () => {
    const viewer = await connect(DEMO_USER_IDS.carol)
    viewer.send({ type: 'subscribe', workspaceId: DEMO_WORKSPACE_ID })
    await viewer.next()

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/cards/${CARD_ID}`,
      headers: { 'x-user-id': DEMO_USER_IDS.carol },
      payload: { title: 'viewer write', expectedVersion: 1 },
    })
    expect(res.statusCode).toBe(403)
    await viewer.expectSilence()
  })

  it('refuses to join non-members and never leaks events to them', async () => {
    const outsider = await connect(crypto.randomUUID())
    outsider.send({ type: 'subscribe', workspaceId: DEMO_WORKSPACE_ID })
    const refusal = await outsider.next()
    expect(refusal.type).toBe('error')
    if (refusal.type !== 'error') throw new Error('unreachable')
    expect(refusal.code).toBe('forbidden')

    await app.inject({
      method: 'PATCH',
      url: `/api/cards/${CARD_ID}`,
      headers: { 'x-user-id': DEMO_USER_IDS.bob },
      payload: { title: 'members only', expectedVersion: 1 },
    })
    await outsider.expectSilence()
  })

  it('isolates rooms per workspace', async () => {
    const bob = await connect(DEMO_USER_IDS.bob)
    const carol = await connect(DEMO_USER_IDS.carol)

    // Bob creates his own workspace + column + card.
    const workspace = await app.inject({
      method: 'POST',
      url: '/api/workspaces',
      headers: { 'x-user-id': DEMO_USER_IDS.bob },
      payload: { name: 'Bob private' },
    })
    const workspaceId = workspace.json().data.id
    const column = await app.inject({
      method: 'POST',
      url: `/api/workspaces/${workspaceId}/columns`,
      headers: { 'x-user-id': DEMO_USER_IDS.bob },
      payload: { title: 'Only' },
    })
    const card = await app.inject({
      method: 'POST',
      url: `/api/workspaces/${workspaceId}/cards`,
      headers: { 'x-user-id': DEMO_USER_IDS.bob },
      payload: { columnId: column.json().data.id, title: 'private' },
    })

    // Carol only subscribes to the demo workspace.
    carol.send({ type: 'subscribe', workspaceId: DEMO_WORKSPACE_ID })
    await carol.next()

    // Bob subscribes to his workspace and edits there.
    bob.send({ type: 'subscribe', workspaceId })
    await bob.next()
    await app.inject({
      method: 'PATCH',
      url: `/api/cards/${card.json().data.id}`,
      headers: { 'x-user-id': DEMO_USER_IDS.bob },
      payload: { title: 'private edit', expectedVersion: 1 },
    })

    const bobEvent = await bob.next()
    expect(bobEvent.type).toBe('event')
    await carol.expectSilence()
  })

  it('answers ping and rejects malformed frames', async () => {
    const socket = await connect(DEMO_USER_IDS.alice)
    socket.send({ type: 'ping' })
    expect(await socket.next()).toEqual({ type: 'pong' })

    socket.send({ type: 'not-a-frame' })
    const error = await socket.next()
    expect(error.type).toBe('error')
  })

  it('requires a valid userId to subscribe', async () => {
    const anonymous = await connect()
    anonymous.send({ type: 'subscribe', workspaceId: DEMO_WORKSPACE_ID })
    const message = await anonymous.next()
    expect(message.type).toBe('error')
    if (message.type !== 'error') throw new Error('unreachable')
    expect(message.code).toBe('unauthorized')
  })
})

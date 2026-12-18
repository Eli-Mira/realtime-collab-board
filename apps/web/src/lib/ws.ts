import { parseWsServerMessage, type WsEvent } from '@collab/shared'

export interface SyncSocketHandlers {
  onEvent: (event: WsEvent) => void
  onStatus: (connected: boolean) => void
}

/**
 * Workspace subscription socket with exponential-backoff reconnect.
 * Incoming events are also dispatched as a DOM CustomEvent so the E2E suite
 * can timestamp live-sync latency without instrumenting the UI.
 */
export class SyncSocket {
  private socket: WebSocket | null = null
  private closed = true
  private delay = 500
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private heartbeat: ReturnType<typeof setInterval> | null = null

  constructor(
    private readonly url: string,
    private readonly workspaceId: string,
    private readonly handlers: SyncSocketHandlers,
  ) {}

  connect(): void {
    this.closed = false
    this.open()
  }

  private open(): void {
    if (this.closed) return
    const socket = new WebSocket(this.url)
    this.socket = socket

    socket.addEventListener('open', () => {
      this.delay = 500
      socket.send(JSON.stringify({ type: 'subscribe', workspaceId: this.workspaceId }))
      this.handlers.onStatus(true)
      this.heartbeat = setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'ping' }))
      }, 20_000)
    })

    socket.addEventListener('message', (raw) => {
      const message = parseWsServerMessage(String(raw.data))
      if (message?.type !== 'event') return
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('collab:ws-event', { detail: message.event }))
      }
      this.handlers.onEvent(message.event)
    })

    socket.addEventListener('close', () => {
      this.handlers.onStatus(false)
      if (this.heartbeat) {
        clearInterval(this.heartbeat)
        this.heartbeat = null
      }
      this.scheduleReconnect()
    })

    socket.addEventListener('error', () => socket.close())
  }

  private scheduleReconnect(): void {
    if (this.closed || this.reconnectTimer) return
    const jitter = Math.random() * 250
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.open()
    }, this.delay + jitter)
    this.delay = Math.min(this.delay * 2, 8000)
  }

  /** Called when the browser comes back online; skip the backoff wait. */
  reconnectNow(): void {
    if (this.closed) return
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    this.delay = 500
    const state = this.socket?.readyState
    if (state === undefined || state === WebSocket.CLOSED) this.open()
  }

  close(): void {
    this.closed = true
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    if (this.heartbeat) clearInterval(this.heartbeat)
    this.reconnectTimer = null
    this.heartbeat = null
    this.socket?.close()
    this.socket = null
  }
}

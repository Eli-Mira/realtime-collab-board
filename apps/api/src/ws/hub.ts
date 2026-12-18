import WebSocket from 'ws'
import type { WsServerMessage } from '@collab/shared'

/**
 * Workspace-scoped WebSocket rooms. A socket may join several workspaces
 * (e.g. a dashboard with two boards open), so membership is tracked both ways
 * and cleaned up on close.
 */
export class WsHub {
  private readonly rooms = new Map<string, Set<WebSocket>>()
  private readonly socketRooms = new Map<WebSocket, Set<string>>()

  join(workspaceId: string, socket: WebSocket): void {
    let room = this.rooms.get(workspaceId)
    if (!room) {
      room = new Set()
      this.rooms.set(workspaceId, room)
    }
    room.add(socket)
    let joined = this.socketRooms.get(socket)
    if (!joined) {
      joined = new Set()
      this.socketRooms.set(socket, joined)
    }
    joined.add(workspaceId)
  }

  leave(workspaceId: string, socket: WebSocket): void {
    const room = this.rooms.get(workspaceId)
    if (!room) return
    room.delete(socket)
    if (room.size === 0) this.rooms.delete(workspaceId)
    const joined = this.socketRooms.get(socket)
    joined?.delete(workspaceId)
    if (joined?.size === 0) this.socketRooms.delete(socket)
  }

  leaveAll(socket: WebSocket): void {
    const joined = this.socketRooms.get(socket)
    if (!joined) return
    for (const workspaceId of joined) {
      const room = this.rooms.get(workspaceId)
      room?.delete(socket)
      if (room?.size === 0) this.rooms.delete(workspaceId)
    }
    this.socketRooms.delete(socket)
  }

  broadcast(workspaceId: string, message: WsServerMessage): void {
    const room = this.rooms.get(workspaceId)
    if (!room) return
    const frame = JSON.stringify(message)
    for (const socket of room) {
      if (socket.readyState === WebSocket.OPEN) socket.send(frame)
    }
  }

  roomSize(workspaceId: string): number {
    return this.rooms.get(workspaceId)?.size ?? 0
  }

  closeAll(): void {
    for (const socket of this.socketRooms.keys()) socket.close()
    this.socketRooms.clear()
    this.rooms.clear()
  }
}

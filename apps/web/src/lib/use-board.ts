'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { API_URL, createApiClient } from './api'
import { BoardSession, EMPTY_BOARD_STATE, type BoardViewState } from './board-session'
import { OfflineStore } from './offline-store'
import type { CardPatch } from './sync-core'

const api = createApiClient()
const store = new OfflineStore()

function wsUrlFor(userId: string): string {
  return `${API_URL.replace(/^http/, 'ws')}/ws?userId=${encodeURIComponent(userId)}`
}

export interface BoardActions {
  createCard(columnId: string, title: string): Promise<void>
  updateCard(cardId: string, patch: CardPatch): Promise<void>
  deleteCard(cardId: string): Promise<void>
  moveCard(cardId: string, columnId: string, position: number): Promise<void>
  addColumn(title: string): Promise<void>
  renameColumn(columnId: string, title: string): Promise<void>
}

export interface UseBoardResult {
  state: BoardViewState
  actions: BoardActions
  retry: () => void
}

/** React binding for BoardSession; the session owns all sync state. */
export function useBoard(workspaceId: string, userId: string): UseBoardResult {
  const [state, setState] = useState<BoardViewState>(EMPTY_BOARD_STATE)
  const sessionRef = useRef<BoardSession | null>(null)

  useEffect(() => {
    const session = new BoardSession({
      workspaceId,
      userId,
      api,
      store,
      wsUrl: wsUrlFor(userId),
      onState: setState,
    })
    sessionRef.current = session
    void session.start()
    return () => {
      session.stop()
      if (sessionRef.current === session) sessionRef.current = null
    }
  }, [workspaceId, userId])

  // Actions are stable and always target the current session.
  const actions = useMemo<BoardActions>(
    () => ({
      createCard: (columnId, title) => sessionRef.current?.createCard(columnId, title) ?? Promise.resolve(),
      updateCard: (cardId, patch) => sessionRef.current?.updateCard(cardId, patch) ?? Promise.resolve(),
      deleteCard: (cardId) => sessionRef.current?.deleteCard(cardId) ?? Promise.resolve(),
      moveCard: (cardId, columnId, position) =>
        sessionRef.current?.moveCard(cardId, columnId, position) ?? Promise.resolve(),
      addColumn: (title) => sessionRef.current?.addColumn(title) ?? Promise.resolve(),
      renameColumn: (columnId, title) => sessionRef.current?.renameColumn(columnId, title) ?? Promise.resolve(),
    }),
    [],
  )

  const retry = useCallback(() => {
    window.location.reload()
  }, [])

  return { state, actions, retry }
}

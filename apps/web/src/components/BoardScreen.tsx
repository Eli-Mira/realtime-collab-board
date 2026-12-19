'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  byPosition,
  canWrite,
  DEMO_USERS,
  DEMO_USER_IDS,
  insertPositions,
  type Card,
} from '@collab/shared'
import { useBoard } from '@/lib/use-board'
import { getStoredUserId, storeUserId } from '@/lib/user'
import { ColumnView } from './ColumnView'
import { AddColumn } from './Composer'
import { ConnectionLamp, PendingPill, RoleBadge } from './Status'

function LoadingBoard() {
  return (
    <div className="board" aria-label="Loading board" aria-busy="true">
      {[0, 1, 2].map((index) => (
        <div className="column column--skeleton" key={index}>
          <div className="skeleton-line skeleton-line--title" />
          <div className="skeleton-line" />
          <div className="skeleton-line skeleton-line--short" />
          <div className="skeleton-line" />
        </div>
      ))}
    </div>
  )
}

export function BoardScreen({ workspaceId }: { workspaceId: string }) {
  const [userId, setUserId] = useState<string>(DEMO_USER_IDS.alice)
  useEffect(() => {
    setUserId(getStoredUserId())
  }, [])

  const { state, actions, retry } = useBoard(workspaceId, userId)
  const writable = state.role ? canWrite(state.role) : false

  const cardsByColumn = useMemo(() => {
    const groups: Record<string, Card[]> = {}
    for (const card of Object.values(state.cards)) {
      ;(groups[card.columnId] ??= []).push(card)
    }
    for (const list of Object.values(groups)) list.sort(byPosition)
    return groups
  }, [state.cards])

  const pendingIds = useMemo(() => new Set(state.pendingCardIds), [state.pendingCardIds])

  const [dragCardId, setDragCardId] = useState<string | null>(null)
  const [dropCardId, setDropCardId] = useState<string | null>(null)
  const [dropColumnId, setDropColumnId] = useState<string | null>(null)

  const resetDrag = (): void => {
    setDragCardId(null)
    setDropCardId(null)
    setDropColumnId(null)
  }

  // Insert one card at `index` in a column. Normally that is a single move, but
  // when the neighbours' gap is exhausted the whole column is re-spaced, so
  // repeated midpoint inserts cannot collapse positions to equal doubles.
  const insertCard = (cardId: string, columnId: string, index: number): void => {
    const columnCards = (cardsByColumn[columnId] ?? []).filter((card) => card.id !== cardId)
    const positions = insertPositions(columnCards, index)
    const orderedIds = columnCards.map((card) => card.id)
    orderedIds.splice(index, 0, cardId)
    orderedIds.forEach((id, slot) => {
      const position = positions[slot]
      if (position !== undefined && state.cards[id]?.position !== position) {
        void actions.moveCard(id, columnId, position)
      }
    })
  }

  const dropOnCard = (targetId: string): void => {
    const draggedId = dragCardId
    const target = draggedId ? state.cards[targetId] : undefined
    if (!draggedId || !target || draggedId === targetId) {
      resetDrag()
      return
    }
    const columnCards = (cardsByColumn[target.columnId] ?? []).filter((card) => card.id !== draggedId)
    const index = columnCards.findIndex((card) => card.id === targetId)
    insertCard(draggedId, target.columnId, index === -1 ? columnCards.length : index)
    resetDrag()
  }

  const dropOnColumn = (columnId: string): void => {
    const draggedId = dragCardId
    if (!draggedId) {
      resetDrag()
      return
    }
    insertCard(draggedId, columnId, (cardsByColumn[columnId] ?? []).filter((card) => card.id !== draggedId).length)
    resetDrag()
  }

  const moveToNextColumn = (cardId: string): void => {
    const card = state.cards[cardId]
    if (!card) return
    const index = state.columns.findIndex((column) => column.id === card.columnId)
    const nextColumn = state.columns[index + 1]
    if (!nextColumn) return
    insertCard(cardId, nextColumn.id, (cardsByColumn[nextColumn.id] ?? []).filter((entry) => entry.id !== cardId).length)
  }

  // Keyboard alternative for reordering inside a column (drag is mouse-only).
  const moveCardWithinColumn = (cardId: string, direction: -1 | 1): void => {
    const card = state.cards[cardId]
    if (!card) return
    const columnCards = cardsByColumn[card.columnId] ?? []
    const index = columnCards.findIndex((entry) => entry.id === cardId)
    if (index === -1) return
    const target = index + direction
    if (target < 0 || target > columnCards.length - 1) return
    insertCard(cardId, card.columnId, target)
  }

  const changeUser = (id: string): void => {
    storeUserId(id)
    setUserId(id)
  }

  return (
    <div className="shell">
      <header className="masthead">
        <div className="brand">
          <svg className="brand__glyph" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M3 7h11M11 4l3 3-3 3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
            <path d="M17 13H6M9 10l-3 3 3 3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
          </svg>
          <div>
            <h1 className="brand__name">Realtime Collab Board</h1>
            <p className="brand__sub">
              {state.workspace?.name ?? 'workspace'} <span aria-hidden="true">/</span> {workspaceId.slice(0, 8)}
              <span aria-hidden="true"> / </span>
              {state.members.length} members
            </p>
          </div>
        </div>
        <div className="status-strip">
          <RoleBadge role={state.role} />
          <ConnectionLamp online={state.online} wsConnected={state.wsConnected} />
          <PendingPill count={state.pending} />
          <label className="user-switch">
            <span className="user-switch__label">acting as</span>
            <select
              className="user-switch__select"
              value={userId}
              onChange={(event) => changeUser(event.target.value)}
              aria-label="Switch demo user"
            >
              {DEMO_USERS.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>

      {!state.online && (
        <div className="tape" role="status" data-testid="offline-banner">
          <span className="tape__stripe" aria-hidden="true" />
          <span>Offline - edits queue locally and replay on reconnect</span>
        </div>
      )}
      {state.notice && (
        <div className="tape tape--notice" role="status">
          <span>{state.notice}</span>
        </div>
      )}

      {state.phase === 'loading' && <LoadingBoard />}

      {state.phase === 'error' && (
        <div className="board-state">
          <h2 className="board-state__title">The board did not load</h2>
          <p className="board-state__body">{state.error ?? 'Unknown error'}</p>
          <p className="board-state__body">
            Is the API running? <code className="board-state__code">npm run dev</code> starts web and API together.
          </p>
          <div>
            <button type="button" className="button button--primary" onClick={retry}>
              Retry
            </button>
          </div>
        </div>
      )}

      {state.phase === 'ready' && (
        <main className="board" data-testid="board">
          {state.columns.map((column) => (
            <ColumnView
              key={column.id}
              column={column}
              cards={cardsByColumn[column.id] ?? []}
              canWrite={writable}
              pendingIds={pendingIds}
              isDropTarget={dropColumnId === column.id && dragCardId !== null}
              dragCardId={dragCardId}
              dropCardId={dropCardId}
              onCreateCard={(columnId, title) => void actions.createCard(columnId, title)}
              onRenameColumn={(columnId, title) => void actions.renameColumn(columnId, title)}
              onEditCardTitle={(cardId, title) => void actions.updateCard(cardId, { title })}
              onDeleteCard={(cardId) => void actions.deleteCard(cardId)}
              onMoveCardNext={moveToNextColumn}
              onMoveCardUp={(cardId) => moveCardWithinColumn(cardId, -1)}
              onMoveCardDown={(cardId) => moveCardWithinColumn(cardId, 1)}
              onCardDragStart={(cardId) => {
                setDragCardId(cardId)
                setDropCardId(null)
                setDropColumnId(null)
              }}
              onCardDragEnd={resetDrag}
              onCardDragOver={(cardId) => {
                setDropCardId(cardId)
                setDropColumnId(null)
              }}
              onCardDrop={dropOnCard}
              onColumnDragOver={(columnId) => {
                setDropCardId(null)
                setDropColumnId(columnId)
              }}
              onColumnDrop={dropOnColumn}
            />
          ))}
          {writable && <AddColumn onSubmit={(title) => void actions.addColumn(title)} />}
          {state.columns.length === 0 && !writable && (
            <p className="board__empty">This workspace has no columns yet.</p>
          )}
        </main>
      )}
    </div>
  )
}

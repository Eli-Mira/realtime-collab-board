'use client'

import { useState } from 'react'
import type { Card, Column } from '@collab/shared'
import { CardView } from './CardView'
import { CardComposer } from './Composer'

export interface ColumnViewProps {
  column: Column
  cards: Card[]
  canWrite: boolean
  pendingIds: ReadonlySet<string>
  isDropTarget: boolean
  dragCardId: string | null
  dropCardId: string | null
  onCreateCard: (columnId: string, title: string) => void
  onRenameColumn: (columnId: string, title: string) => void
  onEditCardTitle: (cardId: string, title: string) => void
  onDeleteCard: (cardId: string) => void
  onMoveCardNext: (cardId: string) => void
  onMoveCardUp: (cardId: string) => void
  onMoveCardDown: (cardId: string) => void
  onCardDragStart: (cardId: string) => void
  onCardDragEnd: () => void
  onCardDragOver: (cardId: string) => void
  onCardDrop: (cardId: string) => void
  onColumnDragOver: (columnId: string) => void
  onColumnDrop: (columnId: string) => void
}

export function ColumnView({
  column,
  cards,
  canWrite,
  pendingIds,
  isDropTarget,
  dragCardId,
  dropCardId,
  onCreateCard,
  onRenameColumn,
  onEditCardTitle,
  onDeleteCard,
  onMoveCardNext,
  onMoveCardUp,
  onMoveCardDown,
  onCardDragStart,
  onCardDragEnd,
  onCardDragOver,
  onCardDrop,
  onColumnDragOver,
  onColumnDrop,
}: ColumnViewProps) {
  const [renaming, setRenaming] = useState(false)
  const [titleDraft, setTitleDraft] = useState(column.title)

  const commitRename = (): void => {
    const trimmed = titleDraft.trim()
    if (trimmed && trimmed !== column.title) onRenameColumn(column.id, trimmed)
    setRenaming(false)
  }

  return (
    <section
      className={`column${isDropTarget ? ' column--drop' : ''}`}
      data-testid="column"
      data-column-id={column.id}
      aria-label={`${column.title} column`}
    >
      <header className="column__head">
        {renaming ? (
          <input
            className="column__rename"
            value={titleDraft}
            aria-label="Column title"
            autoFocus
            onChange={(event) => setTitleDraft(event.target.value)}
            onBlur={commitRename}
            onKeyDown={(event) => {
              if (event.key === 'Enter') commitRename()
              if (event.key === 'Escape') {
                setTitleDraft(column.title)
                setRenaming(false)
              }
            }}
          />
        ) : (
          <button
            type="button"
            className="column__title"
            onClick={() => {
              if (!canWrite) return
              setTitleDraft(column.title)
              setRenaming(true)
            }}
            title={canWrite ? 'Rename column' : undefined}
          >
            {column.title}
          </button>
        )}
        <span className="column__count">{String(cards.length).padStart(2, '0')}</span>
      </header>

      <div
        className="column__stack"
        onDragOver={(event) => {
          if (!canWrite) return
          event.preventDefault()
          onColumnDragOver(column.id)
        }}
        onDrop={(event) => {
          if (!canWrite) return
          event.preventDefault()
          onColumnDrop(column.id)
        }}
      >
        {cards.map((card, index) => (
          <CardView
            key={card.id}
            card={card}
            pending={pendingIds.has(card.id)}
            canWrite={canWrite}
            dragging={dragCardId === card.id}
            dropBefore={dropCardId === card.id}
            canMoveUp={index > 0}
            canMoveDown={index < cards.length - 1}
            onEditTitle={onEditCardTitle}
            onDelete={onDeleteCard}
            onMoveNext={onMoveCardNext}
            onMoveUp={onMoveCardUp}
            onMoveDown={onMoveCardDown}
            onDragStart={onCardDragStart}
            onDragEnd={onCardDragEnd}
            onDragOverCard={onCardDragOver}
            onDropOnCard={onCardDrop}
          />
        ))}
        {cards.length === 0 && (
          <p className="column__empty">{dragCardId ? 'Release to drop here' : 'No cards yet'}</p>
        )}
      </div>

      {canWrite ? (
        <CardComposer placeholder="Add a card" onSubmit={(title) => onCreateCard(column.id, title)} />
      ) : (
        <p className="column__readonly">Read-only - viewer role</p>
      )}
    </section>
  )
}

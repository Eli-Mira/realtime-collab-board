'use client'

import { useEffect, useRef, useState } from 'react'
import type { Card } from '@collab/shared'

export interface CardViewProps {
  card: Card
  pending: boolean
  canWrite: boolean
  dragging: boolean
  dropBefore: boolean
  canMoveUp: boolean
  canMoveDown: boolean
  onEditTitle: (cardId: string, title: string) => void
  onDelete: (cardId: string) => void
  onMoveNext: (cardId: string) => void
  onMoveUp: (cardId: string) => void
  onMoveDown: (cardId: string) => void
  onDragStart: (cardId: string) => void
  onDragEnd: () => void
  onDragOverCard: (cardId: string) => void
  onDropOnCard: (cardId: string) => void
}

function clock(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '--:--'
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export function CardView({
  card,
  pending,
  canWrite,
  dragging,
  dropBefore,
  canMoveUp,
  canMoveDown,
  onEditTitle,
  onDelete,
  onMoveNext,
  onMoveUp,
  onMoveDown,
  onDragStart,
  onDragEnd,
  onDragOverCard,
  onDropOnCard,
}: CardViewProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    if (draft !== null) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
    // Only react to entering/leaving edit mode - refocusing per keystroke would
    // move the caret to the end on every change.
  }, [draft !== null])

  const save = (): void => {
    if (draft === null) return
    const trimmed = draft.trim()
    if (trimmed && trimmed !== card.title) onEditTitle(card.id, trimmed)
    setDraft(null)
  }

  const classes = [
    'card',
    pending ? 'card--pending' : '',
    dragging ? 'card--dragging' : '',
    dropBefore ? 'card--drop-before' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <article
      className={classes}
      data-testid="card"
      data-card-id={card.id}
      data-card-version={card.version}
      draggable={canWrite}
      onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', card.id)
        event.dataTransfer.effectAllowed = 'move'
        onDragStart(card.id)
      }}
      onDragEnd={onDragEnd}
      onDragOver={(event) => {
        if (!canWrite) return
        event.preventDefault()
        event.stopPropagation()
        onDragOverCard(card.id)
      }}
      onDrop={(event) => {
        if (!canWrite) return
        event.preventDefault()
        event.stopPropagation()
        onDropOnCard(card.id)
      }}
    >
      <header className="card__head">
        <span className="card__stamp" title={`Server version ${card.version}`}>
          {card.version === 0 ? 'draft' : `v${card.version}`}
        </span>
        {pending && <span className="card__pending-dot" role="img" aria-label="Queued locally" title="Queued locally" />}
      </header>

      {draft !== null ? (
        <div>
          <textarea
            ref={inputRef}
            className="card__input"
            value={draft}
            aria-label="Card title"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                save()
              }
              if (event.key === 'Escape') setDraft(null)
            }}
          />
          <div className="card__edit-actions">
            <button type="button" className="button button--primary" onClick={save}>
              Save
            </button>
            <button type="button" className="button button--ghost" onClick={() => setDraft(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : canWrite ? (
        <button type="button" className="card__title" data-testid="card-title" onClick={() => setDraft(card.title)} title="Edit title">
          {card.title}
        </button>
      ) : (
        <p className="card__title card__title--static">{card.title}</p>
      )}

      <footer className="card__foot">
        <span className="card__meta">{pending ? 'queued' : `synced ${clock(card.updatedAt)}`}</span>
        {canWrite && (
          <span className="card__actions">
            <button
              type="button"
              className="icon-button"
              aria-label={`Move card "${card.title}" up`}
              title="Move up (keyboard alternative to drag)"
              disabled={!canMoveUp}
              onClick={() => onMoveUp(card.id)}
            >
              ↑
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label={`Move card "${card.title}" down`}
              title="Move down (keyboard alternative to drag)"
              disabled={!canMoveDown}
              onClick={() => onMoveDown(card.id)}
            >
              ↓
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label={`Move card "${card.title}" to the next column`}
              title="Move to next column (keyboard alternative to drag)"
              onClick={() => onMoveNext(card.id)}
            >
              →
            </button>
            <button
              type="button"
              className="icon-button icon-button--danger"
              aria-label={`Delete card "${card.title}"`}
              title="Delete card"
              onClick={() => onDelete(card.id)}
            >
              ×
            </button>
          </span>
        )}
      </footer>
    </article>
  )
}

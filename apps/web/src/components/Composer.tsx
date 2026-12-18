'use client'

import { useState } from 'react'

export function CardComposer({
  placeholder,
  onSubmit,
}: {
  placeholder: string
  onSubmit: (title: string) => void
}) {
  const [value, setValue] = useState('')

  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault()
        const trimmed = value.trim()
        if (!trimmed) return
        onSubmit(trimmed)
        setValue('')
      }}
    >
      <input
        className="composer__input"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
      <button className="composer__submit" type="submit" disabled={!value.trim()} aria-label="Add card">
        +
      </button>
    </form>
  )
}

export function AddColumn({ onSubmit }: { onSubmit: (title: string) => void }) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')

  if (!open) {
    return (
      <button type="button" className="add-column" onClick={() => setOpen(true)}>
        + New column
      </button>
    )
  }

  const submit = (): void => {
    const trimmed = value.trim()
    if (trimmed) onSubmit(trimmed)
    setValue('')
    setOpen(false)
  }

  return (
    <form
      className="add-column add-column--open"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <input
        className="add-column__input"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="Column name"
        aria-label="New column name"
        autoFocus
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setValue('')
            setOpen(false)
          }
        }}
      />
      <div className="add-column__row">
        <button type="submit" className="button button--primary" disabled={!value.trim()}>
          Add
        </button>
        <button type="button" className="button button--ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  )
}

# ADR 0001 - Optimistic concurrency instead of CRDTs

- Status: Accepted
- Date: 2026-12-18

## Context

The board is collaborative and offline-first: several people edit the same
workspace, and a client may keep editing while disconnected. Two families of
solutions are realistic:

1. **Optimistic concurrency** - every entity carries a monotonically increasing
   `version`; a write must name the version it was built on; the server rejects
   stale writes with `409 Conflict` and returns the current entity; the client
   reconciles.
2. **CRDTs** (Yjs, Automerge) - edits are commutative operations that merge
   automatically, usually over a binary document.

The data is relational (workspaces, memberships, columns, cards) and is
authorized per workspace, so the merge model has to coexist with SQL queries
and RBAC checks.

## Decision

Use optimistic concurrency with server-authoritative rejection for card writes,
combined with a client-side mutation queue persisted in IndexedDB.

- `cards.version INT NOT NULL`, incremented by the single atomic
  `UPDATE ... WHERE id = $1 AND version = $2`.
- `PATCH /api/cards/:id` requires `expectedVersion`; a mismatch returns `409`
  with `{ error, current }`.
- The client renders `fold(serverSnapshot, queuedPatches)`. On `409` it replaces
  the base entity with `current`, drops the rejected patch, and replays later
  patches on top - deterministic, because queued mutations are field patches,
  not absolute snapshots.
- Offline edits queue in IndexedDB and replay in order on reconnect.

## Consequences

**Gained**

- Plain relational storage: the board is a few `SELECT`s, no document blob to
  hydrate, and cards are queryable/indexable by column, position, version.
- RBAC stays a normal server-side check on REST and WebSocket subscribe - no
  separate document-level permission model.
- Conflicts are explicit, testable and visible to the user instead of silently
  merged.
- No extra sync service or binary format; the WS layer only broadcasts
  committed writes.

**Given up**

- Simultaneous character edits to the *same card title* do not auto-merge. The
  losing writer's patch is discarded after a 409; they see the server title and
  can redo their edit. CRDTs would merge both.
- Last-writer-wins at field granularity can lose intent under heavy conflict;
  the queue makes it deterministic, not lossless.
- Replay is only as good as the ordering: the queue is per workspace and
  strictly FIFO.

## Related decisions

- **Fractional indexing with `DOUBLE PRECISION`**: inserting a card is the
  midpoint of its neighbours, so a reorder is one row update. Repeated
  midpoints exhaust double precision after enough inserts; `needsRebalance`
  detects a gap below `1e-4` and the column is re-spaced. A string-based
  fractional index would avoid the ceiling but does not fit the `position
  DOUBLE PRECISION` contract.
- **Deletes are idempotent last-write-wins** (`204` even when already gone):
  a delete has no meaningful merge conflict, and replay must not fail forever.
- **Demo header auth** (`x-user-id`): the identity source is a stub so the RBAC
  matrix is the interesting part. Every authorization decision is independent
  of how the user was authenticated.
- **Columns are not versioned**: structural edits are online-only and
  last-write-wins; cards carry the concurrency contract.

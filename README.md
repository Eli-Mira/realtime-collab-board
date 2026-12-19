# Realtime Collab Board

Offline-first collaborative kanban: optimistic UI, an IndexedDB mutation queue, workspace-scoped RBAC, versioned writes and live WebSocket sync.

[![CI](https://github.com/Eli-Mira/realtime-collab-board/actions/workflows/ci.yml/badge.svg)](https://github.com/Eli-Mira/realtime-collab-board/actions/workflows/ci.yml)
![license: MIT](https://img.shields.io/badge/license-MIT-blue)
![TypeScript: strict](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Node: 20](https://img.shields.io/badge/node-20-339933)

## Why this exists

Most kanban demos assume a perfect network and a single writer. This one is built around the uncomfortable parts: two people editing the same card, a laptop that goes offline mid-edit, a viewer who must never mutate anything. The interesting engineering is not the drag-and-drop - it is deciding who wins when local intent meets a newer server state, and making that decision deterministic and testable. It exists as a small, honest reference for a sync design a team could actually reason about, with relational storage and RBAC instead of a black-box document merge.

## What it does

- **Workspaces with RBAC** - `owner`, `editor`, `viewer`; enforced on every REST mutation *and* on WebSocket room joins. Viewers receive broadcasts but writes return `403`; non-members cannot join a room.
- **Offline-first editing** - card mutations apply to the UI immediately, persist to IndexedDB and replay in FIFO order on reconnect.
- **Optimistic concurrency** - cards carry a monotonic `version`. A stale `PATCH` gets `409` with the current card; the client reconciles deterministically.
- **Fractional indexing** - a card position is the midpoint of its neighbours (`DOUBLE PRECISION`), so a drag-and-drop reorder is one row update, not a column rewrite.
- **Live sync** - committed writes are broadcast to workspace-scoped WebSocket rooms.
- **Two repositories, one port** - in-memory for tests and demos, PostgreSQL for real runs; SQL migrations included.
- **A board UI with no UI framework** - hand-written CSS, HTML5 drag-and-drop, connection lamp, offline tape, pending-mutation stamps and a role badge.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["Next.js App Router UI"]
    Q["Sync engine<br/>(BoardSession)"]
    IDB[("IndexedDB<br/>snapshot + mutation queue")]
    UI <--> Q
    Q <--> IDB
  end

  subgraph Server["API process"]
    API["Fastify REST"]
    WS["ws / WebSocket hub"]
    RBAC["RBAC guard<br/>membership check"]
    API --> RBAC
    WS --> RBAC
  end

  DB[("PostgreSQL")]
  Q -- "REST (x-user-id)" --> API
  WS -- "workspace room events" --> Q
  API --> DB
```

**Request path, `PATCH /api/cards/:id`:** resolve identity -> load the card -> check membership of *the card's workspace* with write access -> validate the body and any target column -> run one atomic `UPDATE ... WHERE id = $1 AND version = $2` -> on success broadcast `card.updated` to the workspace room and return the new card; on a version miss return `409` with the current card. The browser applies the event (or the 409) to its server snapshot and re-folds the pending queue on top.

## Quickstart

Requires Node 20+.

```bash
npm install
npm run dev
```

- Web: <http://localhost:3000>
- API: <http://localhost:4000> (`/health` returns the active repository)

The API boots with the in-memory repository, seeds the demo workspace **Night Shift Dispatch**, and the web app lets you switch between three seeded identities (Alice owner, Bob editor, Carol viewer) to see RBAC and sync from different clients. Open the board in two browser windows and edit a card in one - the other updates live.

### With Docker (Postgres)

```bash
docker compose up --build
```

- Web <http://localhost:3000>, API <http://localhost:4000>, Postgres on `5432`.
- The API runs pending migrations on boot and seeds the demo workspace (`SEED_DEMO=true`).

### Tests

```bash
npm test          # shared + web unit tests, API integration tests (no DB, no Docker)
npm run test:e2e  # Playwright; run `npx playwright install chromium` once
```

## API / usage

All requests identify the user with `x-user-id: <uuid>` (demo auth, see below).

```bash
# Board for a workspace (includes your role, members, columns and cards)
curl -s localhost:4000/api/workspaces/00000000-0000-4000-8000-000000000001 \
  -H 'x-user-id: 11111111-1111-4111-8111-111111111111'
# {"data":{"workspace":{...},"role":"owner","members":[...],"columns":[...],"cards":[...]}}

# Successful edit: expectedVersion must match the current version
curl -s -X PATCH localhost:4000/api/cards/<card-id> \
  -H 'x-user-id: 22222222-2222-4222-8222-222222222222' \
  -H 'content-type: application/json' \
  -d '{"title":"Renamed from curl","expectedVersion":1}'
# 200 {"data":{...card...,"version":2}}

# Stale edit: the server rejects it and returns the current card
# 409 {"error":{"code":"version_conflict","message":"Card is at version 2, expected 1"},"current":{...}}

# Viewer write attempt
# 403 {"error":{"code":"forbidden","message":"Role \"viewer\" is read-only"}}
```

WebSocket protocol (types live in `packages/shared/src/ws.ts`):

```jsonc
// client -> server
{ "type": "subscribe", "workspaceId": "00000000-0000-4000-8000-000000000001" }
{ "type": "ping" }

// server -> client
{ "type": "subscribed", "workspaceId": "..." }
{ "type": "event", "event": { "type": "card.updated", "workspaceId": "...", "card": { /* ... */ } } }
{ "type": "error", "code": "forbidden", "message": "You are not a member of this workspace" }
{ "type": "pong" }
```

Writes are REST-only. The socket is a read channel for committed events, which keeps validation and authorization on one code path.

## Design decisions and trade-offs

### Optimistic concurrency instead of a CRDT (the main trade-off)

Two realistic ways to merge concurrent edits: a CRDT (Yjs, Automerge) that auto-merges operations, or optimistic concurrency where the server rejects stale writes and the client reconciles.

This project chose **optimistic concurrency with server-authoritative rejection**. It keeps the data in plain relational tables (cards are queryable by column, position and version), keeps RBAC a normal server-side membership check, and makes conflicts explicit and testable instead of hidden inside a merge algorithm. The client queue stores *field patches*, so after a `409` the returned entity becomes the base and later patches replay on top deterministically.

What it gives up: **simultaneous character edits to the same card title do not auto-merge**. The writer whose `expectedVersion` lost gets their patch discarded - they see the server title and can redo the edit. Full CRDTs would merge both edits, at the cost of a document sync model, a binary format, and a much harder authorization story. For a kanban board where cards are small records, the explicit conflict is the better trade. Full reasoning in [`docs/adr/0001-optimistic-concurrency.md`](docs/adr/0001-optimistic-concurrency.md).

### Other decisions

- **Fractional indexing with floats.** `position DOUBLE PRECISION` matches the data contract; repeated midpoint inserts exhaust precision, so `needsRebalance` (gap < `1e-4`) flags when a column should be re-spaced. A string-based index would avoid the ceiling but not fit the schema.
- **Broadcast-only WebSocket.** Clients never write over the socket: one validation and authorization path (REST), and rooms only fan out committed events.
- **Demo auth.** `x-user-id` is trusted as-is. It is deliberately a stub so the RBAC matrix is the interesting part; swapping in a verified session would not change any downstream check.
- **Repository port.** Routes depend on a `Repository` interface with in-memory and Postgres implementations, so integration tests are fast and offline while production gets real SQL.
- **Columns are not versioned.** Structural changes are online-only and last-write-wins; cards carry the concurrency contract.

### Limitations

- No production authentication (see above).
- No automatic text merge within a card title (by design, see the ADR).
- The WebSocket hub is per-process: running several API replicas would need a shared fan-out (e.g. Redis pub/sub).
- Column create/rename/delete is disabled offline; only card mutations queue.
- Demo identities are seeded fixtures, not a user directory.

## Evaluation / benchmarks

No throughput or cost benchmarks are published. One timing number is measured by the E2E suite: the time from the keystroke that commits a card edit in one browser context to the second context receiving the broadcast.

| Metric | Value | Command | Environment |
|---|---|---|---|
| Live sync, edit -> second client receives event | 19-33 ms across observed runs (noisy single sample; the suite asserts < 200 ms) | `npx playwright test e2e/sync.spec.ts` | WSL2 Ubuntu, Node 20.19.2, headless Chromium 161, web and API dev servers on localhost |

Each run is a single local sample that includes browser event handling, not a latency distribution, and should not be extrapolated to production. The suite asserts the same path stays under 200 ms to catch regressions.

## Failure modes

| Failure | Detection | Behavior | Recovery |
|---|---|---|---|
| API unreachable | fetch rejects, lamp shows *reconnecting* | Board renders the cached IndexedDB snapshot; edits queue locally | Auto-retry every 3 s, on `online`, and on WS reconnect |
| Concurrent edit (stale version) | Server version ≠ `expectedVersion` | `409` + current card; client drops the rejected patch, replays later patches on the new base | User sees the server title and can re-edit |
| Viewer write attempt | UI hides controls; API checks role | `403 forbidden`; broadcasts are still received | Owner changes the role via `POST /members` |
| Non-member WS subscribe | Membership lookup before room join | `error` frame, socket stays out of the room | Join with a member identity |
| WebSocket drops | `close` event | Lamp flips, exponential backoff reconnect (0.5 s → 8 s); queued writes still flush over REST | Reconnect + snapshot refresh |
| Duplicate create on replay | Card id already exists | `409 duplicate_card` with the current card; client adopts it | Idempotent, queue drains |
| Fractional gap exhausted | `needsRebalance` on insert | The insert path re-spaces the whole column with `rebalancedPositions` instead of bisecting a collapsed gap | Automatic; no user action |
| IndexedDB unavailable | `open` rejects | Session works in memory; no offline persistence | Nothing to do; feature degrades |

## Testing

| Suite | Location | What it covers | Needs |
|---|---|---|---|
| Shared unit | `packages/shared/src/*.test.ts` | Zod contracts, WS frames, fractional indexing, RBAC matrix | nothing |
| Web unit | `apps/web/src/lib/sync-core.test.ts` | Queue replay ordering, patch folding, version expectations | nothing |
| API integration | `apps/api/src/app.test.ts` | REST, RBAC matrix, 409 conflicts, cross-workspace isolation, validation | nothing (`inject` + memory repo) |
| WS integration | `apps/api/src/ws.test.ts` | Room join/refusal, broadcasts, viewer 403, room isolation | nothing (in-process server) |
| Postgres integration | `apps/api/src/repo/postgres.test.ts` | SQL repository, atomic version check, idempotent create | `DATABASE_URL`; **auto-skips** when unset |
| E2E | `e2e/*.spec.ts` | Two browser contexts: <200 ms live sync, viewer rejection, offline edit → reconnect → convergence, ordered replay | Playwright chromium + both dev servers |

Local: `npm test` needs no Docker and no network. The Postgres suite skips unless `DATABASE_URL` is set. E2E needs `npx playwright install chromium` once; the Playwright config starts the API (memory repo) and the Next dev server itself.

CI (`.github/workflows/ci.yml`) runs the same commands: `npm run lint`, `npm test`, `npm run build` with a Postgres service (so the SQL suite runs), plus a separate Playwright job that installs chromium.

## Project layout

```
.
├── apps
│   ├── api            # Fastify REST + ws, RBAC, repositories, migrations
│   └── web            # Next.js App Router UI, IndexedDB store, sync engine
├── packages
│   └── shared         # Zod contracts for REST + WS, RBAC matrix, fractional indexing
├── e2e                # Playwright multi-client specs
├── docs/adr           # Architecture decision records
├── docker-compose.yml
└── .github/workflows
```

## License

MIT - see [LICENSE](LICENSE). Copyright (c) 2026 EliMira Builds.

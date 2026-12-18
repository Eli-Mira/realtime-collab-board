import type { Card, Column } from '@collab/shared'
import type { Mutation } from './sync-core'

/**
 * Thin IndexedDB wrapper: one snapshot per workspace plus the pending
 * mutation queue. No library - the browser already ships IndexedDB.
 */

const DB_NAME = 'collab-board'
const DB_VERSION = 1
const SNAPSHOT_STORE = 'snapshots'
const QUEUE_STORE = 'mutations'

export interface StoredSnapshot {
  workspaceId: string
  columns: Column[]
  cards: Record<string, Card>
  savedAt: string
}

interface StoredMutation {
  key: string
  workspaceId: string
  seq: number
  mutation: Mutation
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed'))
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction aborted'))
  })
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) {
        db.createObjectStore(SNAPSHOT_STORE, { keyPath: 'workspaceId' })
      }
      if (!db.objectStoreNames.contains(QUEUE_STORE)) {
        const store = db.createObjectStore(QUEUE_STORE, { keyPath: 'key' })
        store.createIndex('workspaceId', 'workspaceId')
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Could not open IndexedDB'))
  })
}

export class OfflineStore {
  private database: Promise<IDBDatabase> | null = null

  private db(): Promise<IDBDatabase> {
    this.database ??= openDatabase()
    return this.database
  }

  async loadSnapshot(workspaceId: string): Promise<StoredSnapshot | undefined> {
    const db = await this.db()
    const transaction = db.transaction(SNAPSHOT_STORE, 'readonly')
    const result = await requestToPromise<StoredSnapshot | undefined>(
      transaction.objectStore(SNAPSHOT_STORE).get(workspaceId),
    )
    return result
  }

  async saveSnapshot(snapshot: StoredSnapshot): Promise<void> {
    const db = await this.db()
    const transaction = db.transaction(SNAPSHOT_STORE, 'readwrite')
    transaction.objectStore(SNAPSHOT_STORE).put(snapshot)
    await transactionDone(transaction)
  }

  /** Queue entries are keyed `${workspaceId}:${seq}` and read back in seq order. */
  async loadQueue(workspaceId: string): Promise<Mutation[]> {
    const db = await this.db()
    const transaction = db.transaction(QUEUE_STORE, 'readonly')
    const index = transaction.objectStore(QUEUE_STORE).index('workspaceId')
    const rows = await requestToPromise<StoredMutation[]>(index.getAll(workspaceId))
    return rows
      .sort((a, b) => a.seq - b.seq)
      .map((row) => row.mutation)
  }

  /** Replace the whole queue atomically - it is small and always consistent. */
  async saveQueue(workspaceId: string, queue: readonly Mutation[]): Promise<void> {
    const db = await this.db()
    const transaction = db.transaction(QUEUE_STORE, 'readwrite')
    const store = transaction.objectStore(QUEUE_STORE)
    const index = store.index('workspaceId')
    const existing = await requestToPromise<IDBValidKey[]>(index.getAllKeys(workspaceId))
    for (const key of existing) store.delete(key)
    for (const mutation of queue) {
      const row: StoredMutation = {
        key: `${workspaceId}:${mutation.seq}`,
        workspaceId,
        seq: mutation.seq,
        mutation,
      }
      store.put(row)
    }
    await transactionDone(transaction)
  }
}

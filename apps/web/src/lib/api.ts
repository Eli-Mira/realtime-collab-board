import type { Board, Card, Column, Workspace } from '@collab/shared'

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'

export class ApiRequestError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiRequestError'
    this.status = status
  }
}

export async function requestRaw(
  path: string,
  userId: string,
  options: { method?: string; body?: unknown } = {},
): Promise<Response> {
  return fetch(`${API_URL}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      'x-user-id': userId,
      ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
}

async function toRequestError(response: Response): Promise<ApiRequestError> {
  let message = `Request failed (${response.status})`
  try {
    const body = (await response.json()) as { error?: { message?: string } }
    if (body.error?.message) message = body.error.message
  } catch {
    // Keep the generic message when the body is not JSON.
  }
  return new ApiRequestError(response.status, message)
}

async function requestJson<T>(
  path: string,
  userId: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const response = await requestRaw(path, userId, options)
  if (!response.ok) throw await toRequestError(response)
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

export type CreateCardOutcome =
  | { kind: 'created'; card: Card }
  | { kind: 'duplicate'; current: Card }

export type UpdateCardOutcome =
  | { kind: 'ok'; card: Card }
  | { kind: 'conflict'; current: Card }
  | { kind: 'not_found' }

export interface ApiClient {
  getBoard(workspaceId: string, userId: string): Promise<Board>
  listWorkspaces(userId: string): Promise<Workspace[]>
  createCard(
    workspaceId: string,
    userId: string,
    input: { id: string; columnId: string; title: string; position: number },
  ): Promise<CreateCardOutcome>
  updateCard(
    cardId: string,
    userId: string,
    input: { title?: string; columnId?: string; position?: number; expectedVersion: number },
  ): Promise<UpdateCardOutcome>
  deleteCard(cardId: string, userId: string): Promise<void>
  createColumn(workspaceId: string, userId: string, input: { title: string }): Promise<Column>
  updateColumn(columnId: string, userId: string, input: { title?: string; position?: number }): Promise<Column>
}

export function createApiClient(): ApiClient {
  return {
    async getBoard(workspaceId, userId) {
      const body = await requestJson<{ data: Board }>(`/api/workspaces/${workspaceId}`, userId)
      return body.data
    },

    async listWorkspaces(userId) {
      const body = await requestJson<{ data: Workspace[] }>('/api/workspaces', userId)
      return body.data
    },

    async createCard(workspaceId, userId, input) {
      const response = await requestRaw(`/api/workspaces/${workspaceId}/cards`, userId, {
        method: 'POST',
        body: input,
      })
      if (response.status === 201) {
        const body = (await response.json()) as { data: Card }
        return { kind: 'created', card: body.data }
      }
      if (response.status === 409) {
        const body = (await response.json()) as { current: Card }
        return { kind: 'duplicate', current: body.current }
      }
      throw await toRequestError(response)
    },

    async updateCard(cardId, userId, input) {
      const response = await requestRaw(`/api/cards/${cardId}`, userId, {
        method: 'PATCH',
        body: input,
      })
      if (response.status === 200) {
        const body = (await response.json()) as { data: Card }
        return { kind: 'ok', card: body.data }
      }
      if (response.status === 409) {
        const body = (await response.json()) as { current: Card }
        return { kind: 'conflict', current: body.current }
      }
      if (response.status === 404) return { kind: 'not_found' }
      throw await toRequestError(response)
    },

    async deleteCard(cardId, userId) {
      const response = await requestRaw(`/api/cards/${cardId}`, userId, { method: 'DELETE' })
      // 404 means the card is already gone; the queue's intent is satisfied.
      if (!response.ok && response.status !== 404) throw await toRequestError(response)
    },

    async createColumn(workspaceId, userId, input) {
      const body = await requestJson<{ data: Column }>(
        `/api/workspaces/${workspaceId}/columns`,
        userId,
        { method: 'POST', body: input },
      )
      return body.data
    },

    async updateColumn(columnId, userId, input) {
      const body = await requestJson<{ data: Column }>(`/api/columns/${columnId}`, userId, {
        method: 'PATCH',
        body: input,
      })
      return body.data
    },
  }
}

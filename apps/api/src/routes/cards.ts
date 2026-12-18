import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import {
  byPosition,
  createCardInputSchema,
  ERROR_CODES,
  positionBetween,
  updateCardInputSchema,
  uuidSchema,
} from '@collab/shared'
import { userIdFromRequest } from '../auth.js'
import { ApiError } from '../errors.js'
import { requireMembership } from '../rbac.js'
import type { CardPatch, Repository } from '../repo/types.js'
import type { WsHub } from '../ws/hub.js'
import { workspaceParamsSchema } from './workspaces.js'

const cardParamsSchema = z.object({ cardId: uuidSchema })

export function registerCardRoutes(app: FastifyInstance, repo: Repository, hub: WsHub): void {
  app.post('/api/workspaces/:workspaceId/cards', async (request, reply) => {
    const { workspaceId } = workspaceParamsSchema.parse(request.params)
    const userId = userIdFromRequest(request)
    const input = createCardInputSchema.parse(request.body)
    const workspace = await repo.getWorkspace(workspaceId)
    if (!workspace) throw ApiError.notFound('Workspace not found')
    await requireMembership(repo, workspaceId, userId, 'write')

    const column = await repo.getColumn(input.columnId)
    if (!column || column.workspaceId !== workspaceId) {
      throw ApiError.badRequest('columnId does not belong to this workspace')
    }

    const cards = (await repo.listCards(workspaceId))
      .filter((card) => card.columnId === input.columnId)
      .sort(byPosition)
    const position = input.position ?? positionBetween(cards.at(-1)?.position ?? null, null)
    const id = input.id ?? crypto.randomUUID()

    const result = await repo.createCard({
      id,
      workspaceId,
      columnId: input.columnId,
      title: input.title,
      position,
    })
    if (result.status === 'exists') {
      return reply.code(409).send({
        error: { code: 'duplicate_card', message: 'A card with this id already exists' },
        current: result.card,
      })
    }
    hub.broadcast(workspaceId, {
      type: 'event',
      event: { type: 'card.created', workspaceId, card: result.card },
    })
    return reply.code(201).send({ data: result.card })
  })

  app.patch('/api/cards/:cardId', async (request, reply) => {
    const { cardId } = cardParamsSchema.parse(request.params)
    const userId = userIdFromRequest(request)
    const input = updateCardInputSchema.parse(request.body)
    const card = await repo.getCard(cardId)
    if (!card) throw ApiError.notFound('Card not found')
    await requireMembership(repo, card.workspaceId, userId, 'write')

    if (input.columnId !== undefined) {
      const column = await repo.getColumn(input.columnId)
      if (!column || column.workspaceId !== card.workspaceId) {
        throw ApiError.badRequest('columnId does not belong to this workspace')
      }
    }

    const patch: CardPatch = {}
    if (input.title !== undefined) patch.title = input.title
    if (input.columnId !== undefined) patch.columnId = input.columnId
    if (input.position !== undefined) patch.position = input.position

    const result = await repo.updateCard(cardId, patch, input.expectedVersion)
    if (result.status === 'not_found') throw ApiError.notFound('Card not found')
    if (result.status === 'conflict') {
      return reply.code(409).send({
        error: {
          code: ERROR_CODES.versionConflict,
          message: `Card is at version ${result.current.version}, expected ${input.expectedVersion}`,
        },
        current: result.current,
      })
    }
    hub.broadcast(card.workspaceId, {
      type: 'event',
      event: { type: 'card.updated', workspaceId: card.workspaceId, card: result.card },
    })
    return { data: result.card }
  })

  app.delete('/api/cards/:cardId', async (request, reply) => {
    const { cardId } = cardParamsSchema.parse(request.params)
    const userId = userIdFromRequest(request)
    const card = await repo.getCard(cardId)
    if (!card) throw ApiError.notFound('Card not found')
    await requireMembership(repo, card.workspaceId, userId, 'write')

    const deleted = await repo.deleteCard(cardId)
    if (!deleted) throw ApiError.notFound('Card not found')
    hub.broadcast(card.workspaceId, {
      type: 'event',
      event: {
        type: 'card.deleted',
        workspaceId: card.workspaceId,
        cardId,
        columnId: deleted.columnId,
      },
    })
    return reply.code(204).send()
  })
}

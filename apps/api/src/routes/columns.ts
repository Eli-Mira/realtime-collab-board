import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import {
  createColumnInputSchema,
  positionBetween,
  updateColumnInputSchema,
  uuidSchema,
} from '@collab/shared'
import { userIdFromRequest } from '../auth.js'
import { ApiError } from '../errors.js'
import { requireMembership } from '../rbac.js'
import type { Repository } from '../repo/types.js'
import type { WsHub } from '../ws/hub.js'
import { workspaceParamsSchema } from './workspaces.js'

const columnParamsSchema = z.object({ columnId: uuidSchema })

export function registerColumnRoutes(app: FastifyInstance, repo: Repository, hub: WsHub): void {
  app.post('/api/workspaces/:workspaceId/columns', async (request, reply) => {
    const { workspaceId } = workspaceParamsSchema.parse(request.params)
    const userId = userIdFromRequest(request)
    const input = createColumnInputSchema.parse(request.body)
    const workspace = await repo.getWorkspace(workspaceId)
    if (!workspace) throw ApiError.notFound('Workspace not found')
    await requireMembership(repo, workspaceId, userId, 'write')

    const columns = await repo.listColumns(workspaceId)
    const last = columns.at(-1)
    const position = input.position ?? positionBetween(last?.position ?? null, null)
    const column = await repo.createColumn({
      id: crypto.randomUUID(),
      workspaceId,
      title: input.title,
      position,
    })
    hub.broadcast(workspaceId, { type: 'event', event: { type: 'column.created', workspaceId, column } })
    return reply.code(201).send({ data: column })
  })

  app.patch('/api/columns/:columnId', async (request) => {
    const { columnId } = columnParamsSchema.parse(request.params)
    const userId = userIdFromRequest(request)
    const input = updateColumnInputSchema.parse(request.body)
    const column = await repo.getColumn(columnId)
    if (!column) throw ApiError.notFound('Column not found')
    await requireMembership(repo, column.workspaceId, userId, 'write')

    const updated = await repo.updateColumn(columnId, input)
    if (!updated) throw ApiError.notFound('Column not found')
    hub.broadcast(column.workspaceId, {
      type: 'event',
      event: { type: 'column.updated', workspaceId: column.workspaceId, column: updated },
    })
    return { data: updated }
  })

  app.delete('/api/columns/:columnId', async (request, reply) => {
    const { columnId } = columnParamsSchema.parse(request.params)
    const userId = userIdFromRequest(request)
    const column = await repo.getColumn(columnId)
    if (!column) throw ApiError.notFound('Column not found')
    await requireMembership(repo, column.workspaceId, userId, 'write')

    const deleted = await repo.deleteColumn(columnId)
    if (!deleted) throw ApiError.notFound('Column not found')
    hub.broadcast(column.workspaceId, {
      type: 'event',
      event: { type: 'column.deleted', workspaceId: column.workspaceId, columnId },
    })
    return reply.code(204).send()
  })
}

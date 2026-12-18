import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import {
  addMemberInputSchema,
  boardSchema,
  createWorkspaceInputSchema,
  uuidSchema,
} from '@collab/shared'
import { userIdFromRequest } from '../auth.js'
import { ApiError } from '../errors.js'
import { requireMembership } from '../rbac.js'
import type { Repository } from '../repo/types.js'

export const workspaceParamsSchema = z.object({ workspaceId: uuidSchema })

export function registerWorkspaceRoutes(app: FastifyInstance, repo: Repository): void {
  app.get('/api/workspaces', async (request) => {
    const userId = userIdFromRequest(request)
    return { data: await repo.listWorkspacesForUser(userId) }
  })

  app.get('/api/workspaces/:workspaceId', async (request) => {
    const { workspaceId } = workspaceParamsSchema.parse(request.params)
    const userId = userIdFromRequest(request)
    const workspace = await repo.getWorkspace(workspaceId)
    if (!workspace) throw ApiError.notFound('Workspace not found')
    const access = await requireMembership(repo, workspaceId, userId, 'read')
    const [members, columns, cards] = await Promise.all([
      repo.listMemberships(workspaceId),
      repo.listColumns(workspaceId),
      repo.listCards(workspaceId),
    ])
    return { data: boardSchema.parse({ workspace, role: access.role, members, columns, cards }) }
  })

  app.post('/api/workspaces', async (request, reply) => {
    const userId = userIdFromRequest(request)
    const input = createWorkspaceInputSchema.parse(request.body)
    const workspace = await repo.createWorkspace({
      id: crypto.randomUUID(),
      name: input.name,
      createdAt: new Date().toISOString(),
    })
    await repo.setMembership({ workspaceId: workspace.id, userId, role: 'owner' })
    return reply.code(201).send({ data: workspace })
  })

  app.post('/api/workspaces/:workspaceId/members', async (request, reply) => {
    const { workspaceId } = workspaceParamsSchema.parse(request.params)
    const userId = userIdFromRequest(request)
    const input = addMemberInputSchema.parse(request.body)
    const workspace = await repo.getWorkspace(workspaceId)
    if (!workspace) throw ApiError.notFound('Workspace not found')
    await requireMembership(repo, workspaceId, userId, 'manage')
    const membership = await repo.setMembership({
      workspaceId,
      userId: input.userId,
      role: input.role,
    })
    return reply.code(201).send({ data: membership })
  })
}

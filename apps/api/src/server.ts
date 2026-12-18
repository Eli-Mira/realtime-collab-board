import Fastify, { type FastifyInstance } from 'fastify'
import cors from '@fastify/cors'
import websocket from '@fastify/websocket'
import type { Config } from './config.js'
import { toErrorResponse } from './errors.js'
import type { Repository } from './repo/types.js'
import { registerCardRoutes } from './routes/cards.js'
import { registerColumnRoutes } from './routes/columns.js'
import { registerWorkspaceRoutes } from './routes/workspaces.js'
import { WsHub } from './ws/hub.js'
import { registerWsRoute } from './ws/route.js'

export interface BuildServerOptions {
  config: Pick<Config, 'corsOrigin'>
  repo: Repository
  /** Inject a hub to observe rooms from tests. */
  hub?: WsHub
  logger?: boolean
}

/**
 * Compose the HTTP + WebSocket server. Everything is injected (repo, config),
 * so tests build a fully wired app with no network and no database.
 */
export async function buildServer(options: BuildServerOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? false })
  const hub = options.hub ?? new WsHub()

  await app.register(cors, {
    origin: options.config.corsOrigin,
    // The default methods list is the CORS-safelisted set; the board needs the
    // full REST verb set for card and column writes.
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  })
  await app.register(websocket)

  app.setErrorHandler((error, request, reply) => {
    const { status, body } = toErrorResponse(error)
    if (status >= 500) request.log.error(error)
    void reply.status(status).send(body)
  })

  app.setNotFoundHandler((request, reply) => {
    void reply.status(404).send({
      error: { code: 'not_found', message: `Route ${request.method} ${request.url} not found` },
    })
  })

  app.get('/health', async () => ({ status: 'ok', repo: options.repo.kind }))

  registerWorkspaceRoutes(app, options.repo)
  registerColumnRoutes(app, options.repo, hub)
  registerCardRoutes(app, options.repo, hub)
  registerWsRoute(app, { repo: options.repo, hub })

  app.addHook('onClose', async () => {
    hub.closeAll()
    await options.repo.close()
  })

  return app
}

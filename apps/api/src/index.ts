import { loadConfig } from './config.js'
import { MemoryRepository } from './repo/memory.js'
import { PostgresRepository } from './repo/postgres.js'
import { seedDemo } from './seed.js'
import { buildServer } from './server.js'

async function main(): Promise<void> {
  const config = loadConfig()

  const repo =
    config.repo === 'postgres'
      ? await PostgresRepository.connect(config.databaseUrl!)
      : new MemoryRepository()

  // The memory repo is a demo/test fixture and always seeds; Postgres only
  // seeds when explicitly asked (compose sets SEED_DEMO=true for the demo).
  if (config.repo === 'memory' || config.seedDemo) {
    await seedDemo(repo)
  }

  const app = await buildServer({
    config,
    repo,
    logger: config.logLevel !== 'silent',
  })

  const shutdown = async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'shutting down')
    await app.close()
    process.exit(0)
  }
  process.once('SIGINT', () => void shutdown('SIGINT'))
  process.once('SIGTERM', () => void shutdown('SIGTERM'))

  await app.listen({ port: config.port, host: config.host })
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})

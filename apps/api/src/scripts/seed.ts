import { Pool } from 'pg'
import { loadConfig } from '../config.js'
import { migrate } from '../repo/migrate.js'
import { PostgresRepository } from '../repo/postgres.js'
import { seedDemo } from '../seed.js'

const config = loadConfig()
if (!config.databaseUrl) {
  console.error('DATABASE_URL is required to seed Postgres.')
  process.exit(1)
}

const pool = new Pool({ connectionString: config.databaseUrl })
try {
  await migrate(pool)
} finally {
  await pool.end()
}

const repo = await PostgresRepository.connect(config.databaseUrl)
try {
  await seedDemo(repo)
  console.log('Demo workspace seeded (idempotent).')
} finally {
  await repo.close()
}

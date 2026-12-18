import { loadConfig } from '../config.js'
import { migrate } from '../repo/migrate.js'
import { Pool } from 'pg'

const config = loadConfig()
if (!config.databaseUrl) {
  console.error('DATABASE_URL is required (or set REPO=postgres with DATABASE_URL).')
  process.exit(1)
}
const pool = new Pool({ connectionString: config.databaseUrl })
try {
  const ran = await migrate(pool)
  console.log(ran.length > 0 ? `Applied migrations: ${ran.join(', ')}` : 'No pending migrations.')
} finally {
  await pool.end()
}

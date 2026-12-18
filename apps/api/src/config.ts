import { z } from 'zod'

const logLevelSchema = z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
export type LogLevel = z.infer<typeof logLevelSchema>

// Empty env values (REPO=, DATABASE_URL=) are common in copied .env files and
// mean "unset", not "invalid".
const emptyToUndefined = (value: unknown): unknown => (value === '' ? undefined : value)

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().max(65535).default(4000),
  HOST: z.string().min(1).default('0.0.0.0'),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:3000'),
  REPO: z.preprocess(emptyToUndefined, z.enum(['memory', 'postgres']).optional()),
  DATABASE_URL: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  SEED_DEMO: z.preprocess(
    emptyToUndefined,
    z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
  ),
  LOG_LEVEL: logLevelSchema.default('info'),
})

export interface Config {
  port: number
  host: string
  corsOrigin: string
  repo: 'memory' | 'postgres'
  databaseUrl: string | undefined
  seedDemo: boolean
  logLevel: LogLevel
}

/**
 * Validate the environment once at the process edge. Defaults keep the app
 * runnable with zero configuration (memory repo); Postgres is opt-in through
 * DATABASE_URL or REPO=postgres.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(env)
  if (!parsed.success) {
    const detail = parsed.error.issues.map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`).join('; ')
    throw new Error(`Invalid environment: ${detail}`)
  }
  const value = parsed.data
  const repo = value.REPO ?? (value.DATABASE_URL ? 'postgres' : 'memory')
  if (repo === 'postgres' && !value.DATABASE_URL) {
    throw new Error('DATABASE_URL is required when REPO=postgres')
  }
  return {
    port: value.PORT,
    host: value.HOST,
    corsOrigin: value.CORS_ORIGIN,
    repo,
    databaseUrl: value.DATABASE_URL,
    seedDemo: value.SEED_DEMO,
    logLevel: value.LOG_LEVEL,
  }
}

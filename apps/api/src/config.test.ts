import { describe, expect, it } from 'vitest'
import { loadConfig } from './config.js'

describe('loadConfig', () => {
  it('defaults to the memory repo with zero configuration', () => {
    const config = loadConfig({})
    expect(config).toMatchObject({
      port: 4000,
      host: '0.0.0.0',
      repo: 'memory',
      databaseUrl: undefined,
      seedDemo: false,
      logLevel: 'info',
    })
  })

  it('treats empty env values as unset', () => {
    const config = loadConfig({ REPO: '', DATABASE_URL: '', SEED_DEMO: '' })
    expect(config.repo).toBe('memory')
    expect(config.databaseUrl).toBeUndefined()
    expect(config.seedDemo).toBe(false)
  })

  it('selects postgres when DATABASE_URL is present', () => {
    const config = loadConfig({ DATABASE_URL: 'postgres://user:pass@localhost:5432/db' })
    expect(config.repo).toBe('postgres')
  })

  it('refuses postgres without a database url', () => {
    expect(() => loadConfig({ REPO: 'postgres' })).toThrow(/DATABASE_URL/)
  })

  it('parses documented values', () => {
    const config = loadConfig({
      PORT: '4100',
      SEED_DEMO: 'true',
      LOG_LEVEL: 'debug',
      CORS_ORIGIN: 'http://example.test',
    })
    expect(config).toMatchObject({
      port: 4100,
      seedDemo: true,
      logLevel: 'debug',
      corsOrigin: 'http://example.test',
    })
  })

  it('rejects invalid values with a readable message', () => {
    expect(() => loadConfig({ PORT: 'not-a-port' })).toThrow(/Invalid environment/)
    expect(() => loadConfig({ REPO: 'sqlite' })).toThrow(/Invalid environment/)
  })
})

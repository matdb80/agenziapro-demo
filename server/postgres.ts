import pg from 'pg'
import type { WithSession } from './api'

export function connectPostgres(url: string) {
  if (!url) throw new Error('DATABASE_URL mancante')
  const pool = new pg.Pool({ connectionString: url, max: 5, connectionTimeoutMillis: 5000 })
  const withSession: WithSession = async (hash, fn) => {
    const client = await pool.connect()
    try {
      await client.query('BEGIN READ ONLY')
      await client.query('SET LOCAL ROLE agenziapro_runtime')
      await client.query('SELECT set_config($1,$2,true)', ['agenziapro.session_hash', hash])
      const result = await fn(client)
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  }
  return { withSession, close: () => pool.end() }
}

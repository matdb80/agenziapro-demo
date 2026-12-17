import pg from 'pg'
import type { WithIdentity } from './api'
import type { VerifiedIdentity } from './auth'

export function connectPostgres(url: string) {
  if (!url) throw new Error('DATABASE_URL mancante')
  const parsed = new URL(url)
  if (parsed.searchParams.get('sslmode') !== 'verify-full') throw new Error('TLS verificato obbligatorio')
  const pool = new pg.Pool({ connectionString: url, max: 5, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000, statement_timeout: 8000 })
  const withIdentity: WithIdentity<VerifiedIdentity> = async (identity, fn, write=false) => {
    const client = await pool.connect()
    try {
      await client.query(write?'BEGIN':'BEGIN READ ONLY')
      await client.query('SET LOCAL ROLE agenziapro_runtime')
      await client.query('SELECT set_config($1,$2,true),set_config($3,$4,true)', ['agenziapro.issuer', identity.issuer, 'agenziapro.subject', identity.subject])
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
  return { withIdentity, close: () => pool.end() }
}

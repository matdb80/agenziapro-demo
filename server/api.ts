import { createHash } from 'node:crypto'

export interface QueryResult {
  rows: Record<string, unknown>[]
}

export interface ScopedQuery {
  query(sql: string, values?: unknown[]): Promise<QueryResult>
}

export type WithSession = <T>(hash: string, fn: (db: ScopedQuery) => Promise<T>) => Promise<T>

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const token = /^Bearer ([0-9a-f]{64})$/
const json = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
})

export const hashToken = (value: string) => createHash('sha256').update(value).digest('hex')

// Primo slice backend: solo interrogazioni. Nessuna emissione sessioni,
// invio ordini, registrazione pubblica o scrittura commerciale.
export function createApi(withSession: WithSession) {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url)
    if (url.pathname === '/health' && request.method === 'GET') return json({ status: 'ok' })
    const aree = ['/api/me', '/api/ordini', '/api/fatture']
    const righe = /^\/api\/ordini\/([^/]+)\/righe$/.exec(url.pathname)
    if (!aree.includes(url.pathname) && !righe) return json({ error: 'Non trovato' }, 404)
    if (request.method !== 'GET') return json({ error: 'Metodo non consentito' }, 405)
    const match = token.exec(request.headers.get('authorization') ?? '')
    if (!match) return json({ error: 'Accesso richiesto' }, 401)
    try {
      return await withSession(hashToken(match[1]), async db => {
        const identity = await db.query('SELECT * FROM agenzia.identita_corrente()')
        const user = identity.rows[0]
        if (!user) return json({ error: 'Sessione non valida' }, 401)
        if (url.pathname === '/api/me') return json(user)
        if (righe) {
          if (!uuid.test(righe[1])) return json({ error: 'Identificativo non valido' }, 400)
          const order = await db.query('SELECT id FROM agenzia.ordini WHERE id=$1', [righe[1]])
          if (!order.rows.length) return json({ error: 'Ordine non trovato' }, 404)
          const result = await db.query(
            'SELECT id,posizione,codice_snapshot,descrizione_snapshot,quantita,um,listino_unitario,sconti_sequenza,netto_unitario,importo FROM agenzia.righe_ordine WHERE ordine_id=$1 ORDER BY posizione',
            [righe[1]],
          )
          return json({ dati: result.rows })
        }
        const mandante = url.searchParams.get('mandante') ?? ''
        const limit = url.searchParams.get('limit') ?? '50'
        const offset = url.searchParams.get('offset') ?? '0'
        if (!uuid.test(mandante) || !/^\d{1,3}$/.test(limit) || +limit < 1 || +limit > 100 ||
            !/^\d{1,6}$/.test(offset)) return json({ error: 'Parametri non validi' }, 400)
        const ordini = url.pathname === '/api/ordini'
        const privilege = ordini ? 'ordini.leggi' : 'fatture.leggi'
        const allowed = await db.query('SELECT agenzia.puo_leggere($1,$2,$3) AS consentito', [user.agenzia_id, mandante, privilege])
        if (!allowed.rows[0]?.consentito) return json({ error: 'Accesso negato' }, 403)
        const statement = ordini
          ? 'SELECT id,mandante_id,cliente_mandante_id,numero,data_ordine,stato,valuta,imponibile FROM agenzia.ordini WHERE mandante_id=$1 ORDER BY data_ordine DESC,id LIMIT $2 OFFSET $3'
          : 'SELECT id,mandante_id,cliente_mandante_id,numero,data_documento,natura,valuta,imponibile,verificato FROM agenzia.documenti_fatturazione WHERE mandante_id=$1 ORDER BY data_documento DESC,id LIMIT $2 OFFSET $3'
        const result = await db.query(statement, [mandante, +limit, +offset])
        return json({ dati: result.rows, limit: +limit, offset: +offset })
      })
    } catch {
      // Non esporre SQL, connessioni, token o dati grezzi.
      return json({ error: 'Servizio non disponibile' }, 503)
    }
  }
}

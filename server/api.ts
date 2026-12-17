import { createHash } from 'node:crypto'
import { schemaSalvaCliente, campiCliente } from '../src/lib/anagrafiche'

export interface QueryResult {
  rows: Record<string, unknown>[]
}

export interface ScopedQuery {
  query(sql: string, values?: unknown[]): Promise<QueryResult>
}

export type WithSession = <T>(hash: string, fn: (db: ScopedQuery) => Promise<T>) => Promise<T>
export type WithIdentity<C> = <T>(identity: C, fn: (db: ScopedQuery) => Promise<T>, write?:boolean) => Promise<T>

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const token = /^Bearer ([0-9a-f]{64})$/
const json = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
})

export const hashToken = (value: string) => createHash('sha256').update(value).digest('hex')

// Consultazione archivi e anagrafiche; la scrittura è limitata alle schede
// cliente con identità verificata. Nessun invio o modifica degli ordini.
export function createApi(withSession: WithSession): (request: Request) => Promise<Response>
export function createApi<C>(withSession: WithIdentity<C>, authenticate: (header: string) => Promise<C | null>): (request: Request) => Promise<Response>
export function createApi<C>(withSession: WithIdentity<C> | WithSession, authenticate?: (header: string) => Promise<C | null>) {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url)
    if (url.pathname === '/health' && request.method === 'GET') return json({ status: 'ok' })
    const aree = ['/api/me', '/api/mandanti', '/api/ordini', '/api/fatture', '/api/clienti','/api/articoli']
    const righe = /^\/api\/ordini\/([^/]+)\/righe$/.exec(url.pathname)
    const scheda = /^\/api\/clienti\/([^/]+)$/.exec(url.pathname)
    const clienti = url.pathname === '/api/clienti' || !!scheda
    const articoli = url.pathname === '/api/articoli'
    const write = !!authenticate && clienti && ((!scheda && request.method==='POST') || (!!scheda && request.method==='PUT'))
    if (!aree.includes(url.pathname) && !righe && !scheda) return json({ error: 'Non trovato' }, 404)
    if (request.method !== 'GET' && !write) return json({ error: 'Metodo non consentito' }, 405)
    try {
      const header = request.headers.get('authorization') ?? ''
      const match = token.exec(header)
      const identity = authenticate ? await authenticate(header) : match ? hashToken(match[1]) : null
      if (!identity) return json({ error: 'Accesso richiesto' }, 401)
      return await (withSession as WithIdentity<C | string>)(identity, async db => {
        const identity = await db.query('SELECT * FROM agenzia.identita_corrente()')
        const user = identity.rows[0]
        if (!user) return json({ error: 'Sessione non valida' }, 401)
        if (url.pathname === '/api/me') return json(user)
        if (url.pathname === '/api/mandanti') {
          if(url.searchParams.get('anagrafiche')==='1'){
            const result=await db.query("SELECT m.*,agenzia.puo_leggere($1,m.id,'clienti.leggi') AS clienti,agenzia.puo_leggere($1,m.id,'clienti.scrivi') AS scrivi_clienti,agenzia.puo_leggere($1,m.id,'articoli.leggi') AS articoli FROM agenzia.mandanti_correnti() m ORDER BY nome,id",[user.agenzia_id])
            return json({dati:result.rows})
          }
          const result = await db.query('SELECT * FROM agenzia.mandanti_correnti() ORDER BY nome,id')
          return json({ dati: result.rows })
        }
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
        if (clienti || articoli) {
          const permission = clienti ? 'clienti.leggi' : 'articoli.leggi'
          const allowed = await db.query('SELECT agenzia.puo_leggere($1,$2,$3) AS consentito',[user.agenzia_id,mandante,permission])
          if (!allowed.rows[0]?.consentito) return json({error:'Accesso negato'},403)
          if(scheda && !uuid.test(scheda[1])) return json({error:'Identificativo non valido'},400)
          const columns = 'id,revisione,attivo,'+campiCliente.map(([key])=>key).join(',')
          if(write) {
            const allowed=await db.query('SELECT agenzia.puo_leggere($1,$2,$3) AS consentito',[user.agenzia_id,mandante,'clienti.scrivi'])
            if(!allowed.rows[0]?.consentito)return json({error:'Modifica non autorizzata'},403)
            if(!(request.headers.get('content-type')??'').startsWith('application/json'))return json({error:'Formato non valido'},415)
            const raw=await request.text()
            if(raw.length>16000)return json({error:'Richiesta troppo grande'},413)
            let parsed:unknown
            try{parsed=JSON.parse(raw)}catch{return json({error:'Dati non validi'},400)}
            const result=schemaSalvaCliente.safeParse(parsed)
            if(!result.success)return json({error:'Controlla i campi obbligatori, i limiti e il formato email.'},400)
            if(!!scheda !== (result.data.revisione!==null))return json({error:'Revisione non valida'},400)
            const saved=await db.query('SELECT agenzia.salva_cliente($1,$2,$3,$4::jsonb) AS id',[mandante,scheda?.[1]??null,result.data.revisione,JSON.stringify(result.data.dati)])
            return json(saved.rows[0],scheda?200:201)
          }
          if(scheda){
            const result=await db.query('SELECT '+columns+' FROM agenzia.clienti_mandanti WHERE mandante_id=$1 AND id=$2',[mandante,scheda[1]])
            return result.rows.length?json(result.rows[0]):json({error:'Cliente non trovato'},404)
          }
          const q=url.searchParams.get('q')?.trim()??''
          if(q.length>100)return json({error:'Ricerca troppo lunga'},400)
          const search=clienti
            ? 'SELECT id,codice_cliente,ragione_sociale,citta,attivo FROM agenzia.clienti_mandanti WHERE mandante_id=$1 AND (strpos(lower(codice_cliente),lower($2))>0 OR strpos(lower(ragione_sociale),lower($2))>0 OR strpos(lower(citta),lower($2))>0 OR $2=\'\') ORDER BY ragione_sociale,id LIMIT $3 OFFSET $4'
            : 'SELECT id,codice,descrizione,famiglia FROM agenzia.articoli WHERE mandante_id=$1 AND (strpos(lower(codice),lower($2))>0 OR strpos(lower(descrizione),lower($2))>0 OR strpos(lower(coalesce(famiglia,\'\')),lower($2))>0 OR $2=\'\') ORDER BY codice,id LIMIT $3 OFFSET $4'
          const result=await db.query(search,[mandante,q,+limit+1,+offset])
          return json({dati:result.rows.slice(0,+limit),altre:result.rows.length>+limit,limit:+limit,offset:+offset})
        }
        const ordini = url.pathname === '/api/ordini'
        const privilege = ordini ? 'ordini.leggi' : 'fatture.leggi'
        const allowed = await db.query('SELECT agenzia.puo_leggere($1,$2,$3) AS consentito', [user.agenzia_id, mandante, privilege])
        if (!allowed.rows[0]?.consentito) return json({ error: 'Accesso negato' }, 403)
        const statement = ordini
          ? 'SELECT id,mandante_id,cliente_mandante_id,numero,data_ordine,stato,valuta,imponibile FROM agenzia.ordini WHERE mandante_id=$1 ORDER BY data_ordine DESC,id LIMIT $2 OFFSET $3'
          : 'SELECT id,mandante_id,cliente_mandante_id,numero,data_documento,natura,valuta,imponibile,verificato FROM agenzia.documenti_fatturazione WHERE mandante_id=$1 ORDER BY data_documento DESC,id LIMIT $2 OFFSET $3'
        const result = await db.query(statement, [mandante, +limit, +offset])
        return json({ dati: result.rows, limit: +limit, offset: +offset })
      },write)
    } catch (e) {
      const code=(e as {code?:string})?.code
      if(code==='23505')return json({error:'Codice cliente già presente per questo mandante.'},409)
      if(code==='40001')return json({error:'Scheda modificata da un altro utente. Riaprila prima di salvare.'},409)
      if(code==='42501')return json({error:'Accesso negato'},403)
      if(code==='P0002')return json({error:'Cliente non trovato'},404)
      if(code==='22023')return json({error:'Dati non validi'},400)
      // Non esporre SQL, connessioni, token o dati grezzi.
      return json({ error: 'Servizio non disponibile' }, 503)
    }
  }
}

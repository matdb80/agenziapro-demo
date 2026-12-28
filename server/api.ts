import {leggiOriginali,scaricaOriginale,schemaOriginali} from './originali'
import {MAX_POST_BOZZA} from '../src/lib/originali'
import {gestioneUtenti} from './utenti'
import {areaPromemoria} from './area-promemoria'
import {promemoriaApi} from './promemoria'
import {preferiti} from './preferiti'
import {aspettoProfilo} from './aspetto'
import {consultaCondizioni,indicatori} from './indicatori'
import {movimentiArticolo} from './movimenti-articolo'
import {campagneApi} from './campagne'
import {segnalazioniApi} from './segnalazioni'
import {immagine} from './immagine'
import {scritturaDitta} from '../src/lib/mandanti'
import {repositoryApi} from './repository'
import {mailApi,type Channel} from './mail'
import { createHash } from 'node:crypto'
import { schemaSalvaCliente, campiCliente, salvaModalita } from '../src/lib/anagrafiche'
import { MAX_BYTE_BOZZA, schemaBozza, schemaSalvaBozza } from '../src/lib/bozze'

export interface QueryResult {
  rows: Record<string, unknown>[]
}

export interface ScopedQuery {
  query(sql: string, values?: unknown[]): Promise<QueryResult>
}

export type WithSession = <T>(hash: string, fn: (db: ScopedQuery) => Promise<T>) => Promise<T>
export type WithIdentity<C> = <T>(identity: C, fn: (db: ScopedQuery) => Promise<T>, write?:boolean) => Promise<T>

// Solo colonne interne. La stringa dell'utente resta il parametro $2, anche per % e _.
function containsName(column:'ragione_sociale'|'cliente_nome'|'c.ragione_sociale'|'descrizione'){
  const compact=(field:string)=>`regexp_replace(translate(lower(${field}), 'àáèéìíòóùúÀÁÈÉÌÍÒÓÙÚ', 'aaeeiioouuaaeeiioouu'), '[[:space:].,‘’''/_-]+', '', 'g')`
  return `(strpos(lower(${column}),lower($2))>0 OR
    strpos(${compact(column)},nullif(${compact('$2')},''))>0)`
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const token = /^Bearer ([0-9a-f]{64})$/
const json = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
})

export const hashToken = (value: string) => createHash('sha256').update(value).digest('hex')

// Consultazione archivi, anagrafiche e bozze separate. Nessuna modifica
// degli ordini storici.
export function createApi(withSession: WithSession): (request: Request) => Promise<Response>
export function createApi<C>(withSession: WithIdentity<C>, authenticate: (header: string) => Promise<C | null>, mail?:Channel|null): (request: Request) => Promise<Response>
export function createApi<C>(withSession: WithIdentity<C> | WithSession, authenticate?: (header: string) => Promise<C | null>,mail:Channel|null=null) {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url)
    if (url.pathname === '/health' && request.method === 'GET') return json({ status: 'ok' })
    const accesso=!!authenticate&&url.pathname==='/api/accesso'&&request.method==='POST'
    const utenti=!!authenticate&&url.pathname==='/api/utenti'
    const area=!!authenticate&&url.pathname==='/api/miei-promemoria'
    const aspetto=!!authenticate&&url.pathname==='/api/aspetto'
    const link=!!authenticate&&url.pathname==='/api/preferiti'
    const segnalazioni=!!authenticate&&url.pathname==='/api/segnalazioni'
    const pagamenti=!!authenticate && url.pathname==='/api/pagamenti'
    const aree = [...(authenticate?['/api/promemoria','/api/condizioni-cliente','/api/panoramica','/api/statistiche-clienti','/api/scheda-articolo','/api/campagne','/api/movimenti-articolo']:[]),'/api/repository','/api/email','/api/scaglioni','/api/me', '/api/mandanti', '/api/ordini', '/api/fatture', '/api/clienti','/api/articoli','/api/storico-articolo','/api/vendite-uniche','/api/listini-articolo','/api/storico-cliente']
    const ditta = /^\/api\/mandanti\/([^/]+)$/.exec(url.pathname)
    const scriviDitta=!!authenticate&&((!!ditta&&request.method==='PUT')||(url.pathname==='/api/mandanti'&&request.method==='POST'))
    const righe = /^\/api\/ordini\/([^/]+)\/righe$/.exec(url.pathname)
    const scheda = /^\/api\/clienti\/([^/]+)$/.exec(url.pathname)
    const clienti = url.pathname === '/api/clienti' || !!scheda
    const articoli = url.pathname === '/api/articoli'
    const bozza = /^\/api\/bozze\/([0-9a-f-]{36})$/i.exec(url.pathname)
    const originale = authenticate && /^\/api\/bozze\/([0-9a-f-]{36})\/originali\/([0-9a-f-]{36})$/i.exec(url.pathname)
    const bozze = url.pathname==='/api/bozze'||!!originale||!!bozza||url.pathname==='/api/bozze/calcola'
    const calcola = url.pathname==='/api/bozze/calcola'&&request.method==='POST'&&!!authenticate
    const writeBozza=!!authenticate&&url.pathname==='/api/bozze'&&request.method==='POST'
    const write = accesso||(aspetto&&request.method==='PUT')||(utenti&&['POST','PUT'].includes(request.method))||(area&&request.method==='PUT')||(link&&(request.method==='POST'||request.method==='PUT'))||(!!authenticate&&url.pathname==='/api/campagne'&&request.method==='POST')||(segnalazioni&&(request.method==='POST'||request.method==='PUT'))||(pagamenti&&request.method==='POST')||scriviDitta||(!!authenticate&&['/api/promemoria','/api/email','/api/repository'].includes(url.pathname)&&request.method==='POST')||(!!authenticate&&url.pathname==='/api/scaglioni'&&request.method==='PUT')||(!!authenticate && clienti && ((!scheda && request.method==='POST') || (!!scheda && request.method==='PUT')))||writeBozza
    if (!accesso && !aspetto && !utenti && !area && !link && !segnalazioni && !pagamenti && !aree.includes(url.pathname) && !(ditta&&authenticate) && !righe && !scheda&&!bozze) return json({ error: 'Non trovato' }, 404)
    if (request.method !== 'GET' && !write&&!calcola) return json({ error: 'Metodo non consentito' }, 405)
    try {
      const header = request.headers.get('authorization') ?? ''
      const match = token.exec(header)
      const identity = authenticate ? await authenticate(header) : match ? hashToken(match[1]) : null
      if (!identity) return json({ error: 'Accesso richiesto' }, 401)
      if(authenticate&&url.pathname==='/api/repository')return await repositoryApi(request,url,identity,withSession as WithIdentity<C|string>)
      if(authenticate&&url.pathname==='/api/promemoria')return await promemoriaApi(request,url,identity,withSession as WithIdentity<C|string>,mail)
      if(url.pathname==='/api/email')return await mailApi(request,url,identity,withSession as WithIdentity<C|string>,mail)
      return await (withSession as WithIdentity<C | string>)(identity, async db => {
        if(accesso)await db.query('SELECT agenzia.collega_profilo()')
        const identity = await db.query('SELECT * FROM agenzia.identita_corrente()')
        const user = identity.rows[0]
        if (!user) return json({ error: 'Sessione non valida' }, 401)
        if(accesso)return json({...user,profilo:(await db.query('SELECT agenzia.profilo_corrente() AS profilo')).rows[0].profilo})
        if(utenti)return gestioneUtenti(db,request)
        if(area)return areaPromemoria(db,request,url,user)
        if(aspetto)return aspettoProfilo(db,request,user)
        if(link)return preferiti(db,request,user)
        if(segnalazioni)return segnalazioniApi(db,request,url,user)
        if (url.pathname === '/api/me') return json(user)
        if (url.pathname === '/api/mandanti'||ditta) {
          const elenco=async ()=>(await db.query("SELECT m.*,agenzia.puo_leggere($1,m.id,'clienti.leggi') AS clienti,agenzia.puo_leggere($1,m.id,'clienti.scrivi') AS scrivi_clienti,agenzia.puo_leggere($1,m.id,'articoli.leggi') AS articoli,agenzia.puo_compilare_bozza($1,m.id) AS bozze,agenzia.puo_leggere($1,m.id,'ordini.sconto_manuale') AS sconto_manuale FROM agenzia.elenco_mandanti() m ORDER BY nome,id",[user.agenzia_id])).rows
          if(ditta&&!uuid.test(ditta[1]))return json({error:'Identificativo non valido'},400)
          if(scriviDitta){
            if(request.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return json({error:'Formato non valido'},415)
            const parsed=scritturaDitta.extend({logo:immagine.nullable().optional()}).safeParse(await request.json().catch(()=>null))
            if(!parsed.success||!!ditta!==(parsed.data.revisione!==null))return json({error:'Verifica i dati della mandante e i campi obbligatori.'},400)
            const {revisione,dati,logo}=parsed.data
            const campi=[ditta?.[1]??null,revisione,JSON.stringify(dati)]
            const result=logo===undefined?await db.query('SELECT agenzia.salva_mandante($1,$2,$3::jsonb) AS id',campi)
             :await db.query('SELECT agenzia.salva_mandante_con_logo($1,$2,$3::jsonb,$4) AS id',[...campi,logo])
            const id=result.rows[0].id
            const ditte=await elenco()
            if(!ditte.some(m=>m.id===id&&m.gestisci))throw new Error('Ditta non disponibile')
            return json({id,ditte},ditta?200:201)
          }
          if(ditta){
            const r=await db.query(url.searchParams.get('logo')==='1'
             ?'SELECT agenzia.scheda_mandante_con_logo($1) AS scheda':'SELECT agenzia.scheda_mandante($1) AS scheda',[ditta[1]])
            return r.rows[0]?.scheda?json(r.rows[0].scheda):json({error:'Mandante non disponibile.'},404)
          }
          if(url.searchParams.get('bozze')==='1')return json({dati:await elenco()})
          if(url.searchParams.get('anagrafiche')==='1'){
            const result=await db.query("SELECT m.*,agenzia.puo_leggere($1,m.id,'clienti.leggi') AS clienti,agenzia.puo_leggere($1,m.id,'clienti.scrivi') AS scrivi_clienti,agenzia.puo_leggere($1,m.id,'articoli.leggi') AS articoli FROM agenzia.mandanti_correnti() m ORDER BY nome,id",[user.agenzia_id])
            return json({dati:result.rows})
          }
          const result = await db.query('SELECT * FROM agenzia.mandanti_correnti() ORDER BY nome,id')
          return json({ dati: result.rows })
        }
        if (righe) {
          if (!uuid.test(righe[1])) return json({ error: 'Identificativo non valido' }, 400)
          const order = await db.query('SELECT id,mandante_id FROM agenzia.ordini WHERE id=$1', [righe[1]])
          if (!order.rows.length) return json({ error: 'Ordine non trovato' }, 404)
          const result = await db.query(
            authenticate?`SELECT r.id,r.posizione,coalesce(r.articolo_id,a.id) AS articolo_id,
              a.famiglia,f.descrizione AS descrizione_famiglia,r.codice_snapshot,r.descrizione_snapshot,
              r.quantita,r.um,r.listino_unitario,r.sconti_sequenza,r.netto_unitario,r.importo
            FROM agenzia.righe_ordine r
            LEFT JOIN agenzia.articoli a ON a.agenzia_id=r.agenzia_id AND a.mandante_id=r.mandante_id
             AND (a.id=r.articolo_id OR (r.articolo_id IS NULL AND a.codice=r.codice_snapshot))
            LEFT JOIN agenzia.famiglie_articoli f ON f.agenzia_id=a.agenzia_id AND f.mandante_id=a.mandante_id AND f.codice=a.famiglia
            WHERE r.ordine_id=$1 ORDER BY r.posizione`:
            'SELECT id,posizione,codice_snapshot,descrizione_snapshot,quantita,um,listino_unitario,sconti_sequenza,netto_unitario,importo FROM agenzia.righe_ordine WHERE ordine_id=$1 ORDER BY posizione',
            [righe[1]],
          )
          const allegati = authenticate ? await leggiOriginali(db,righe[1],String(order.rows[0].mandante_id)) : undefined
          return json({ dati: result.rows, originali: allegati })
        }
        const mandante = url.searchParams.get('mandante') ?? ''
        const limit = url.searchParams.get('limit') ?? '50'
        const offset = url.searchParams.get('offset') ?? '0'
        if (!uuid.test(mandante) || !/^\d{1,3}$/.test(limit) || +limit < 1 || +limit > 100 ||
            !/^\d{1,6}$/.test(offset)) return json({ error: 'Parametri non validi' }, 400)
        if(authenticate&&url.pathname==='/api/condizioni-cliente')return consultaCondizioni(db,user.agenzia_id,mandante,url.searchParams,+limit,+offset)
        if(authenticate&&['/api/panoramica','/api/statistiche-clienti'].includes(url.pathname))
          return indicatori(db,user.agenzia_id,mandante,url.searchParams,+limit,+offset,url.pathname==='/api/statistiche-clienti')
        if(authenticate&&url.pathname==='/api/campagne')return campagneApi(db,request,url,mandante,user)
        if(url.pathname==='/api/scaglioni'){
          const c=url.searchParams.get('cliente')??'',a=url.searchParams.get('articolo')??''
          if(!uuid.test(c)||!uuid.test(a))return json({error:'Seleziona cliente e articolo'},400)
          if(!write)return json((await db.query('SELECT agenzia.leggi_scaglioni($1,$2,$3) AS dati',[mandante,c,a])).rows[0].dati)
          const b=await request.json().catch(()=>null) as {revisione:number;fasce:unknown[]}|null
          if(!b||!Number.isSafeInteger(b.revisione)||b.revisione<0||b.revisione>2147483646||!Array.isArray(b.fasce)||b.fasce.length>30)return json({error:'Fasce non valide'},400)
          return json((await db.query('SELECT agenzia.salva_scaglioni($1,$2,$3,$4,$5::jsonb) AS dati',[mandante,c,a,b.revisione,JSON.stringify(b.fasce)])).rows[0].dati)
        }
        if(url.pathname==='/api/storico-articolo'||url.pathname==='/api/vendite-uniche'){
          const uniche=url.pathname==='/api/vendite-uniche'
          const ordine=url.searchParams.get('ordine')??''
          const cliente=url.searchParams.get('cliente')??'',articolo=url.searchParams.get('articolo')??''
          const ambito=url.searchParams.get('ambito')??'cliente', confronto=url.searchParams.get('confronto')??'articolo'
          if(!uuid.test(cliente)||!uuid.test(uniche?ordine:articolo)||!['cliente','mandante'].includes(ambito)||!['articolo','famiglia'].includes(confronto))return json({error:'Parametri non validi'},400)
          const periodo=url.searchParams.get('periodo')??(uniche?'24m':null)
          const vendite=periodo==='24m'
          const riga=url.searchParams.get('riga')
          if(riga!==null&&(!vendite||uniche||!uuid.test(riga)))return json({error:'Riga non valida'},400)
          if(periodo!==null&&(!vendite||ambito!=='cliente'||confronto!=='articolo'))return json({error:'Periodo o ambito non valido'},400)
          // La data di consultazione è quella italiana, anche se la bozza è retrodatata.
          const allowed=await db.query(`SELECT agenzia.puo_leggere($1,$2,'ordini.leggi') AND agenzia.puo_leggere($1,$2,'articoli.leggi') AS consentito,
            to_char(oggi - interval '24 months','YYYY-MM-DD') AS dal, to_char(oggi,'YYYY-MM-DD') AS al
            FROM (SELECT (current_timestamp AT TIME ZONE 'Europe/Rome')::date AS oggi) calendario`,[user.agenzia_id,mandante])
          if(!allowed.rows[0]?.consentito)return json({error:'Accesso negato'},403)
          const {dal,al}=allowed.rows[0]
          const statoVendita="o.stato IN ('inoltrato','storico_non_classificato')"
          if(uniche){
            // Una sola lettura per tutto l'ordine. Anche più righe dello stesso
            // articolo contano come una vendita se appartengono tutte a questo ordine.
            const result=await db.query(`SELECT coalesce(r.articolo_id,h.id) AS articolo
              FROM agenzia.ordini o JOIN agenzia.righe_ordine r ON r.ordine_id=o.id
              LEFT JOIN agenzia.articoli h ON r.articolo_id IS NULL AND h.agenzia_id=o.agenzia_id
                AND h.mandante_id=o.mandante_id AND h.codice=r.codice_snapshot
              WHERE o.agenzia_id=$1 AND o.mandante_id=$2 AND o.cliente_mandante_id=$3
                AND o.data_ordine BETWEEN $4::date AND $5::date AND ${statoVendita}
                AND coalesce(r.articolo_id,h.id) IS NOT NULL
              GROUP BY coalesce(r.articolo_id,h.id) HAVING bool_and(o.id=$6::uuid)`,
              [user.agenzia_id,mandante,cliente,dal,al,ordine])
            return json({articoli:result.rows.map(r=>r.articolo)})
          }
          // Solo per l'originale aperto dall'archivio. Calcola il precedente
          // in ordine cronologico prima di portare in testa la riga selezionata.
          const sequenza='o.data_ordine DESC,o.id,r.posizione'
          const confrontoOriginale=riga?`,r.id AS riga_id,
            lead(json_build_object('numero',o.numero,'data_ordine',o.data_ordine,'valuta',o.valuta,
              'um',r.um,'netto_unitario',r.netto_unitario::text)) OVER (ORDER BY ${sequenza}) AS precedente`:''
          // RLS su ordini, righe e articoli. Fallback sul codice storico solo
          // quando l'importazione non ha ancora valorizzato l'articolo_id.
          const result=await db.query(`SELECT o.numero,to_char(o.data_ordine,'YYYY-MM-DD') AS data_ordine,o.stato,o.valuta,r.quantita,r.um,r.netto_unitario,r.importo,
            r.codice_snapshot,r.descrizione_snapshot,r.listino_unitario,r.sconti_sequenza,c.ragione_sociale AS cliente_nome${confrontoOriginale}
            FROM agenzia.ordini o JOIN agenzia.righe_ordine r ON r.ordine_id=o.id
            JOIN agenzia.articoli a ON a.agenzia_id=o.agenzia_id AND a.mandante_id=o.mandante_id AND a.id=$3
            JOIN agenzia.articoli h ON h.agenzia_id=o.agenzia_id AND h.mandante_id=o.mandante_id
              AND (r.articolo_id=h.id OR (r.articolo_id IS NULL AND r.codice_snapshot=h.codice))
            LEFT JOIN agenzia.clienti_mandanti c ON c.id=o.cliente_mandante_id AND c.agenzia_id=o.agenzia_id AND c.mandante_id=o.mandante_id
            WHERE o.mandante_id=$1 AND ($6='mandante' OR o.cliente_mandante_id=$2)
              AND ($8::date IS NULL OR (o.data_ordine BETWEEN $8::date AND $9::date
                AND ${statoVendita}))
              AND (($7='articolo' AND h.id=a.id) OR ($7='famiglia' AND nullif(btrim(a.famiglia),'') IS NOT NULL AND h.famiglia=a.famiglia AND h.id<>a.id))
            ORDER BY ${riga?'(r.id=$10::uuid) DESC,':''}${sequenza} LIMIT $4 OFFSET $5`,
            [mandante,cliente,articolo,+limit+1,+offset,ambito,confronto,vendite?dal:null,vendite?al:null,...(riga?[riga]:[])])
          return json({dati:result.rows.slice(0,+limit),altre:result.rows.length>+limit,...(vendite?{dal,al}:{})})
        }
        if(authenticate&&url.pathname==='/api/movimenti-articolo')return movimentiArticolo(db,user.agenzia_id,mandante,url.searchParams,+offset,+limit)
        if(url.pathname==='/api/scheda-articolo'){
          const articolo=url.searchParams.get('articolo')??'',cliente=url.searchParams.get('cliente')??''
          const ambito=url.searchParams.get('ambito')
          if(!uuid.test(articolo)||!(ambito==='cliente'?uuid.test(cliente):ambito==='mandante'&&!cliente))
            return json({error:'Seleziona articolo e ambito'},400)
          const r=await db.query('SELECT agenzia.scheda_articolo($1,$2,$3,$4) AS dati',[mandante,articolo,cliente||null,+offset])
          return json(r.rows[0].dati)
        }
        if(url.pathname==='/api/listini-articolo'){
          const articolo=url.searchParams.get('articolo')??'',cliente=url.searchParams.get('cliente')
          if(!uuid.test(articolo)||(cliente!==null&&!uuid.test(cliente)))return json({error:'Parametri non validi'},400)
          const r=await db.query('SELECT agenzia.consulta_listini($1,$2,$3) AS dati',[mandante,articolo,cliente])
          if(cliente){
            const tiers=await db.query('SELECT agenzia.leggi_scaglioni($1,$2,$3) AS dati',[mandante,cliente,articolo])
            return json({...r.rows[0].dati as object,...tiers.rows[0].dati as object})
          }
          return json(r.rows[0].dati)
        }
        if(url.pathname==='/api/storico-cliente'){
          const cliente=url.searchParams.get('cliente')??'',anno=url.searchParams.get('anno')??''
          if(!uuid.test(cliente)||!/^\d{4}$/.test(anno)||+anno<2000||+anno>2100)return json({error:'Parametri non validi'},400)
          const auth=await db.query("SELECT agenzia.puo_leggere($1,$2,'clienti.leggi') AS clienti,agenzia.puo_leggere($1,$2,'ordini.leggi') AS ordini,agenzia.puo_leggere($1,$2,'fatture.leggi') AS fatture",[user.agenzia_id,mandante])
          const p=auth.rows[0];if(!p?.clienti||(!p.ordini&&!p.fatture))return json({error:'Accesso negato'},403)
          const c=await db.query('SELECT id FROM agenzia.clienti_mandanti WHERE mandante_id=$1 AND id=$2',[mandante,cliente])
          if(!c.rows.length)return json({error:'Cliente non trovato'},404)
          const values=[mandante,cliente,anno+'-01-01',(+anno+1)+'-01-01']
          const ordini=p.ordini?await db.query('SELECT numero,data_ordine,stato,valuta,imponibile FROM agenzia.ordini WHERE mandante_id=$1 AND cliente_mandante_id=$2 AND data_ordine >= $3::date AND data_ordine < $4::date ORDER BY data_ordine DESC,id LIMIT 51',values):null
          const fatture=p.fatture?await db.query('SELECT natura,valuta,verificato,count(*)::int AS documenti,sum(imponibile) AS imponibile FROM agenzia.documenti_fatturazione WHERE mandante_id=$1 AND cliente_mandante_id=$2 AND data_documento >= $3::date AND data_documento < $4::date GROUP BY natura,valuta,verificato ORDER BY valuta,natura,verificato DESC',values):null
          return json({ordini:ordini?.rows.slice(0,50)??null,altre_ordini:(ordini?.rows.length??0)>50,fatture:fatture?.rows??null})
        }
        if(bozze){
          const allowed=await db.query("SELECT agenzia.puo_leggere($1,$2,'ordini.leggi') AS consentito",[user.agenzia_id,mandante])
          if(!allowed.rows[0]?.consentito)return json({error:'Accesso negato'},403)
          if(originale){
            if(!uuid.test(originale[1])||!uuid.test(originale[2]))return json({error:'Identificativo non valido'},400)
            const file=await scaricaOriginale(db,originale[1],mandante,originale[2])
            return file?json(file):json({error:'Originale non trovato per questo ordine.'},404)
          }
          if(writeBozza||calcola){
            const auth=await db.query('SELECT agenzia.puo_compilare_bozza($1,$2) AS consentito',[user.agenzia_id,mandante])
            if(!auth.rows[0]?.consentito)return json({error:'Compilazione non autorizzata'},403)
            if(!(request.headers.get('content-type')??'').startsWith('application/json'))return json({error:'Formato non valido'},415)
            const raw=await request.text();if(Buffer.byteLength(raw)>(writeBozza?MAX_POST_BOZZA:MAX_BYTE_BOZZA))return json({error:'Richiesta troppo grande'},413)
            let parsed:unknown;try{parsed=JSON.parse(raw)}catch{return json({error:'Dati non validi'},400)}
            if(calcola){
              const v=schemaBozza.safeParse(parsed);if(!v.success)return json({error:'Controlla cliente, data, listino, righe e quantità.'},400)
              const r=await db.query('SELECT agenzia.calcola_bozza($1,$2::jsonb) AS calcolo',[mandante,JSON.stringify(v.data)])
              return json(r.rows[0].calcolo)
            }
            if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return json({error:'Dati non validi'},400)
            const {originali=[],...bozzaSenzaFile}=parsed as Record<string,unknown>
            if(Buffer.byteLength(JSON.stringify(bozzaSenzaFile))>MAX_BYTE_BOZZA)return json({error:'Bozza troppo grande'},413)
            const files=schemaOriginali.safeParse(originali)
            if(!files.success)return json({error:'Controlla formato e contenuto degli originali. Massimo 8 file e 10 MB in totale.'},400)
            const v=schemaSalvaBozza.safeParse(bozzaSenzaFile);if(!v.success)return json({error:'Bozza non valida: controlla i campi e ricalcola.'},400)
            const origine=await db.query('SELECT cliente_mandante_id FROM agenzia.ordini WHERE id=$1 AND mandante_id=$2',[v.data.id,mandante])
            if(origine.rows.length&&origine.rows[0].cliente_mandante_id!==v.data.dati.cliente_id)return json({error:'Il cliente della revisione deve coincidere con quello dell’ordine originale.'},400)
            const r=await db.query('SELECT agenzia.salva_bozza_originali($1,$2,$3,$4::jsonb,$5,$6::jsonb) AS bozza',
              [mandante,v.data.id,v.data.revisione,JSON.stringify(v.data.dati),v.data.versione_calcolo,JSON.stringify(files.data)])
            return json({...r.rows[0].bozza as Record<string,unknown>,dati:v.data.dati,originali:await leggiOriginali(db,v.data.id,mandante)},v.data.revisione===0?201:200)
          }
          if(bozza){
            if(!uuid.test(bozza[1]))return json({error:'Identificativo non valido'},400)
            const r=await db.query(`SELECT b.id,b.numero,b.revisione,r.dati,r.calcolo,o.numero AS ordine_originale,
              (SELECT jsonb_object_agg(a.id,jsonb_build_object('detail',a.famiglia,'descrizioneFamiglia',f.descrizione))
               FROM agenzia.articoli a LEFT JOIN agenzia.famiglie_articoli f
                 ON f.agenzia_id=a.agenzia_id AND f.mandante_id=a.mandante_id AND f.codice=a.famiglia
               WHERE a.agenzia_id=b.agenzia_id AND a.mandante_id=b.mandante_id AND a.famiglia IS NOT NULL
                 AND a.id IN (SELECT (x->>'articolo_id')::uuid FROM jsonb_array_elements(r.dati->'righe') x)) AS famiglie
              FROM agenzia.bozze_ordini b JOIN agenzia.revisioni_bozza r ON r.bozza_id=b.id AND r.revisione=b.revisione LEFT JOIN agenzia.ordini o ON o.id=b.id AND o.mandante_id=b.mandante_id WHERE b.id=$1 AND b.mandante_id=$2`,[bozza[1],mandante])
            return r.rows.length?json({...r.rows[0],originali:await leggiOriginali(db,bozza[1],mandante)}):json({error:'Bozza non trovata'},404)
          }
          if(url.pathname!=='/api/bozze')return json({error:'Metodo non consentito'},405)
          const term=url.searchParams.get('q')?.trim()??''
          if(term.length>100)return json({error:'Ricerca troppo lunga'},400)
          const r=await db.query(`SELECT b.id,b.numero,b.revisione,b.riferimento,b.cliente_nome,b.data_ordine,b.imponibile,
             (SELECT rev.dati->>'data_consegna' FROM agenzia.revisioni_bozza rev
              WHERE rev.bozza_id=b.id AND rev.revisione=b.revisione AND rev.mandante_id=b.mandante_id) AS data_consegna,
             (SELECT count(*)::int FROM agenzia.originali_ordine x WHERE x.bozza_id=b.id AND x.mandante_id=b.mandante_id) AS n_originali,
             (SELECT max(e.revisione) FROM agenzia.invio_email e WHERE e.bozza_id=b.id AND e.mandante_id=b.mandante_id AND e.stato='accettata') AS inviata
            FROM agenzia.bozze_ordini b WHERE b.mandante_id=$1 AND ($2='' OR ${containsName('cliente_nome')}
            OR strpos(lower(riferimento),lower($2))>0 OR strpos('b-'||numero,lower($2))>0)
            ORDER BY aggiornato_il DESC,id LIMIT $3 OFFSET $4`,[mandante,term,+limit+1,+offset])
          return json({dati:r.rows.slice(0,+limit),altre:r.rows.length>+limit})
        }
        if (clienti || articoli || pagamenti) {
          const permission = clienti || pagamenti ? 'clienti.leggi' : 'articoli.leggi'
          const allowed = await db.query('SELECT agenzia.puo_leggere($1,$2,$3) AS consentito',[user.agenzia_id,mandante,permission])
          if (!allowed.rows[0]?.consentito) return json({error:'Accesso negato'},403)
          if(scheda && !uuid.test(scheda[1])) return json({error:'Identificativo non valido'},400)
          const elencoPagamenti=async()=> (await db.query(
            'SELECT id,descrizione,attiva,revisione FROM agenzia.modalita_pagamento WHERE mandante_id=$1 AND agenzia_id=$2 ORDER BY attiva DESC,lower(descrizione),id',
            [mandante,user.agenzia_id])).rows
          if(pagamenti&&!write)return json({dati:await elencoPagamenti()})
          const columns = "id,revisione,attivo,email_referenti,porto,coalesce(sopra_euro::text,'') AS sopra_euro,"+campiCliente.map(([key])=>key).join(',')
          if(write) {
            const allowed=await db.query('SELECT agenzia.puo_leggere($1,$2,$3) AS consentito',[user.agenzia_id,mandante,'clienti.scrivi'])
            if(!allowed.rows[0]?.consentito)return json({error:'Modifica non autorizzata'},403)
            if(!(request.headers.get('content-type')??'').startsWith('application/json'))return json({error:'Formato non valido'},415)
            const raw=await request.text()
            if(raw.length>16000)return json({error:'Richiesta troppo grande'},413)
            let parsed:unknown
            try{parsed=JSON.parse(raw)}catch{return json({error:'Dati non validi'},400)}
            if(pagamenti){
              const dati=salvaModalita.safeParse(parsed)
              if(!dati.success)return json({error:'Controlla la descrizione della modalità di pagamento.'},400)
              const {id,revisione,descrizione,attiva}=dati.data
              const saved=await db.query('SELECT agenzia.salva_modalita($1,$2,$3,$4,$5) AS id',[mandante,id,revisione,descrizione,attiva])
              return json({id:saved.rows[0].id,dati:await elencoPagamenti()},id?200:201)
            }
            const result=schemaSalvaCliente.safeParse(parsed)
            if(!result.success)return json({error:'Controlla i campi obbligatori, i limiti e il formato email.'},400)
            if(!!scheda !== (result.data.revisione!==null))return json({error:'Revisione non valida'},400)
            if(!scheda&&result.data.dati.codice_cliente)return json({error:'Il codice cliente viene assegnato automaticamente.'},400)
            const {collega,verificaIva,dati}=result.data
            if(scheda&&(collega||verificaIva))return json({error:'Collegamento consentito solo per una nuova scheda.'},400)
            if(verificaIva){
              const match=await db.query(`SELECT c.id,c.codice_cliente,c.ragione_sociale,c.citta,c.indirizzo,c.attivo,
                 d.nome AS mandante,c.mandante_id=$2 AS locale
                FROM agenzia.clienti_mandanti c JOIN agenzia.mandanti_correnti() d ON d.id=c.mandante_id
                WHERE c.agenzia_id=$1 AND agenzia.iva_normalizzata(c.partita_iva)=agenzia.iva_normalizzata($3)
                  AND agenzia.puo_leggere($1,c.mandante_id,'clienti.leggi')
                ORDER BY locale DESC,c.attivo DESC,c.codice_cliente,c.id LIMIT 50`,[user.agenzia_id,mandante,dati.partita_iva])
              return json({corrispondenze:match.rows})
            }
            const saved=await db.query('SELECT agenzia.salva_cliente($1,$2,$3,$4::jsonb) AS id',[mandante,scheda?.[1]??null,result.data.revisione,JSON.stringify({...dati,collega})])
            const created=await db.query('SELECT id,codice_cliente FROM agenzia.clienti_mandanti WHERE id=$1 AND mandante_id=$2',[saved.rows[0].id,mandante])
            return json(created.rows[0],scheda?200:201)
          }
          if(scheda){
            const result=await db.query('SELECT '+columns+' FROM agenzia.clienti_mandanti WHERE mandante_id=$1 AND id=$2',[mandante,scheda[1]])
            return result.rows.length?json(result.rows[0]):json({error:'Cliente non trovato'},404)
          }
          const q=url.searchParams.get('q')?.trim()??''
          if(q.length>100)return json({error:'Ricerca troppo lunga'},400)
          if(articoli){
            const [cod,desc,fam]=['codice','descrizione','famiglia'].map(k=>url.searchParams.get(k)?.trim()??'')
            if([cod,desc,fam].some(s=>s.length>100))return json({error:'Filtro non valido'},400)
            const result=await db.query(`SELECT id,codice,descrizione,famiglia,
             (SELECT f.descrizione FROM agenzia.famiglie_articoli f WHERE f.agenzia_id=a.agenzia_id AND f.mandante_id=a.mandante_id AND f.codice=a.famiglia) AS descrizione_famiglia
             FROM agenzia.articoli a
             WHERE mandante_id=$1 AND ($2='' OR strpos(lower(codice),lower($2))>0 OR
               strpos(replace(lower(codice),'.',''),nullif(replace(lower($2),'.',''),''))>0 OR
               ${containsName('descrizione')} OR strpos(lower(coalesce(famiglia,'')),lower($2))>0)
             AND (strpos(lower(codice),lower($3))>0 OR strpos(replace(lower(codice),'.',''),nullif(replace(lower($3),'.',''),''))>0)
             AND strpos(lower(descrizione),lower($4))>0 AND strpos(lower(coalesce(famiglia,'')),lower($5))>0
             ORDER BY (lower(codice)=lower($2)) DESC,(replace(lower(codice),'.','')=replace(lower($2),'.','')) DESC,
              (strpos(lower(codice),lower($2))=1) DESC,codice,id LIMIT $6 OFFSET $7`,[mandante,q,cod,desc,fam,+limit+1,+offset])
            return json({dati:result.rows.slice(0,+limit),altre:result.rows.length>+limit,limit:+limit,offset:+offset})
          }
          const search=`SELECT id,codice_cliente,ragione_sociale,citta,attivo FROM agenzia.clienti_mandanti
               WHERE mandante_id=$1 AND (NOT $5::boolean OR attivo)
               AND ($2='' OR strpos(lower(codice_cliente),lower($2))>0 OR ${containsName('ragione_sociale')} OR strpos(lower(citta),lower($2))>0)
               ORDER BY (lower(codice_cliente)=lower($2)) DESC,${containsName('ragione_sociale')} DESC,ragione_sociale,id LIMIT $3 OFFSET $4`
          const result=await db.query(search,[mandante,q,+limit+1,+offset,url.searchParams.get('attivi')==='1'])
          return json({dati:result.rows.slice(0,+limit),altre:result.rows.length>+limit,limit:+limit,offset:+offset})
        }
        const ordini = url.pathname === '/api/ordini'
        const privilege = ordini ? 'ordini.leggi' : 'fatture.leggi'
        const allowed = await db.query('SELECT agenzia.puo_leggere($1,$2,$3) AS consentito', [user.agenzia_id, mandante, privilege])
        if (!allowed.rows[0]?.consentito) return json({ error: 'Accesso negato' }, 403)
        if(authenticate&&url.searchParams.has('q')){
          const q=url.searchParams.get('q')?.trim()??''
          if(q.length>100)return json({error:'Ricerca troppo lunga'},400)
          const line=`EXISTS(SELECT FROM agenzia.righe_ordine r WHERE r.ordine_id=o.id AND r.mandante_id=o.mandante_id
            AND (strpos(lower(r.codice_snapshot),lower($2))>0 OR
              strpos(replace(lower(r.codice_snapshot),'.',''),nullif(replace(lower($2),'.',''),''))>0))`
          const linked=ordini?line:`EXISTS(SELECT FROM agenzia.fatture_ordini fo JOIN agenzia.ordini o ON o.id=fo.ordine_id
             WHERE fo.fattura_id=f.id AND o.mandante_id=f.mandante_id AND o.cliente_mandante_id=f.cliente_mandante_id
             AND (strpos(lower(o.numero),lower($2))>0 OR ${line}))`
          const alias=ordini?'o':'f',data=ordini?'data_ordine':'data_documento'
          const criterio=url.searchParams.get('ordina')??'data',verso=url.searchParams.get('verso')??'desc'
          const ordiniSql={
            data:`${alias}.${data}`,
            cliente:'lower(c.ragione_sociale)',
            numero:`CASE WHEN ${alias}.numero ~ '^[0-9]{1,30}$' THEN ${alias}.numero::numeric END`,
            imponibile:`${alias}.imponibile`,stato:ordini?'o.stato':'f.natura'
          }
          if(!Object.hasOwn(ordiniSql,criterio)||!['asc','desc'].includes(verso))return json({error:'Ordinamento non valido'},400)
          const dir=verso==='asc'?'ASC':'DESC'
          const ordineSql=ordiniSql[criterio as keyof typeof ordiniSql]+' '+dir+' NULLS LAST'+
           (criterio==='numero'?`,lower(${alias}.numero) ${dir}`:'')
          const esatto=url.searchParams.has('ordina')?'':`(lower(${alias}.numero)=lower($2)) DESC,`
          const stmt=`SELECT ${alias}.id,${alias}.numero,${alias}.imponibile,${alias}.valuta,${alias}.${data}::text AS ${data},
            ${ordini?'o.stato,o.cliente_mandante_id,c.codice_cliente,b.numero AS bozza_numero,b.revisione AS bozza_rev':`f.natura,f.verificato,f.cliente_mandante_id,c.codice_cliente,
             (SELECT jsonb_agg(jsonb_build_object('id',o.id,'numero',o.numero,'valuta',o.valuta,'data_ordine',o.data_ordine) ORDER BY o.data_ordine DESC,o.id)
              FROM agenzia.fatture_ordini fo JOIN agenzia.ordini o ON o.id=fo.ordine_id
              WHERE fo.fattura_id=f.id AND o.mandante_id=f.mandante_id AND o.cliente_mandante_id=f.cliente_mandante_id) AS collegati`},c.ragione_sociale
            FROM agenzia.${ordini?'ordini o':'documenti_fatturazione f'}
            LEFT JOIN agenzia.clienti_mandanti c ON c.id=${alias}.cliente_mandante_id AND c.mandante_id=${alias}.mandante_id
            ${ordini?'LEFT JOIN agenzia.bozze_ordini b ON b.id=o.id AND b.mandante_id=o.mandante_id':''}
            WHERE ${alias}.mandante_id=$1 AND ($2='' OR strpos(lower(${alias}.numero),lower($2))>0
             OR ${containsName('c.ragione_sociale')} OR ${linked})
            ORDER BY ${esatto}${ordineSql},${alias}.${data} DESC,${alias}.id LIMIT $3 OFFSET $4`
          const {rows}=await db.query(stmt,[mandante,q,+limit+1,+offset])
          return json({dati:rows.slice(0,+limit),altre:rows.length>+limit,limit:+limit,offset:+offset})
        }
        const statement = ordini
          ? 'SELECT id,mandante_id,cliente_mandante_id,numero,data_ordine,stato,valuta,imponibile FROM agenzia.ordini WHERE mandante_id=$1 ORDER BY data_ordine DESC,id LIMIT $2 OFFSET $3'
          : 'SELECT id,mandante_id,cliente_mandante_id,numero,data_documento,natura,valuta,imponibile,verificato FROM agenzia.documenti_fatturazione WHERE mandante_id=$1 ORDER BY data_documento DESC,id LIMIT $2 OFFSET $3'
        const result = await db.query(statement, [mandante, +limit, +offset])
        return json({ dati: result.rows, limit: +limit, offset: +offset })
      },write)
    } catch (e) {
      const code=(e as {code?:string})?.code
      if(code==='P0031')return json({error:'Lo stesso file è presente più volte o è già nello storico. Rimuovi il duplicato e riprova.'},409)
      if(code==='23505'&&utenti)return json({error:'Indirizzo già associato o in attesa di accesso.'},409)
      if(code==='23505'&&link)return json({error:'Questo indirizzo è già nei tuoi preferiti.'},409)
      if(code==='23505'&&pagamenti)return json({error:'Modalità già presente. Verifica anche quelle disattivate.'},409)
      if(code==='P0022')return json({error:'Serve un listino valido per l’anno corrente per verificare le fasce.'},400)
      if(code==='P0023')return json({error:'Il netto deve essere positivo e inferiore al prezzo disponibile in tutta la fascia. Controlla sconti, promozioni e soglie precedenti.'},400)
      if(code==='P0026')return json({error:'Partita IVA già associata a una scheda o collegamento cambiato. Verifica prima di salvare.'},409)
      if(code==='P0027')return json({error:'Questa sede è già registrata. Apri la scheda esistente oppure specifica un indirizzo distinto per la nuova sede.'},409)
      if(code==='P0025')return json({error:'Netto o imponibile nullo. Controlla quantità, prezzi e sconti.'},400)
      if(code==='P0024')return json({error:'La modifica aumenterebbe il prezzo rispetto alla fascia già salvata.'},400)
      if(code==='P0012')return json({error:'Modalità di pagamento non disponibile. Riapri l’elenco e scegli una modalità attiva.'},409)
      if(code==='23505'&&scriviDitta){
        const key=(e as {constraint?:string}).constraint
        const campo=key==='mandanti_iva'?'Partita IVA':key==='mandanti_denominazione'?'Ragione sociale':'Codice mandante'
        return json({error:campo+' già presente. Verifica le ditte registrate.'},409)
      }
      if(code==='23505')return json({error:url.pathname.startsWith('/api/bozze')?'Identificativo bozza già utilizzato. Riapri la lista.':'Codice cliente già presente per questo mandante.'},409)
      if(code==='P0003')return json({error:'Manca il prezzo di listino per almeno un articolo nell’anno selezionato.'},400)
      if(code==='P0004')return json({error:'Condizioni commerciali incoerenti o sovrapposte: impossibile calcolare il prezzo.'},409)
      if(code==='P0005')return json({error:'Prezzi o dati aggiornati: ricalcola prima di salvare.'},409)
      if(code==='40001')return json({error:'Scheda modificata da un altro utente. Riaprila prima di salvare.'},409)
      if(code==='42501')return json({error:'Accesso negato'},403)
      if(code==='P0002')return json({error:'Scheda non trovata'},404)
      if(code==='22023')return json({error:'Dati non validi'},400)
      // Non esporre SQL, connessioni, token o dati grezzi.
      return json({ error: 'Servizio non disponibile' }, 503)
    }
  }
}

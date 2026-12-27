import {channelFromEnv} from './mail'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, extname, sep } from 'node:path'
import { MAX_POST_BOZZA } from '../src/lib/originali'
import { MAX_BYTE_BOZZA } from '../src/lib/bozze'
import { createApi } from './api'
import { createAuthenticator } from './auth'
import { connectPostgres } from './postgres'

if (!process.env.VITE_NEON_AUTH_URL || process.env.VITE_NEON_AUTH_URL !== process.env.NEON_AUTH_BASE_URL) throw new Error('Configurazione collaudo non coerente')
const db = connectPostgres(process.env.DATABASE_URL ?? '')
const api = createApi(db.withIdentity, createAuthenticator(process.env.NEON_AUTH_BASE_URL ?? ''),channelFromEnv(process.env))
const root = resolve('dist')
const types: Record<string,string> = { '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.gz':'application/octet-stream','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2' }
const server = createServer(async (req,res) => {
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Frame-Options','DENY')
  res.setHeader('Cache-Control','no-store')
  try {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (url.pathname === '/health' || url.pathname.startsWith('/api/')) {
      const method=req.method??'GET'
      let body:string|undefined
      if(method==='POST'||method==='PUT'){
        const chunks:Buffer[]=[];let size=0
        const mandante=method==='POST'?url.pathname==='/api/mandanti':/^\/api\/mandanti\/[0-9a-f-]{36}$/i.test(url.pathname)
        const limite=req.headers.authorization&&(mandante||url.pathname==='/api/segnalazioni')?460000:
        method==='POST'&&req.headers.authorization
          ? url.pathname==='/api/campagne'?460000
            : ['/api/email','/api/repository'].includes(url.pathname)?14100000
            : url.pathname==='/api/bozze'?MAX_POST_BOZZA
            : url.pathname==='/api/bozze/calcola'?MAX_BYTE_BOZZA:24000
          : 24000
        for await(const chunk of req){
          const buf=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk)
          size+=buf.length
          if(size>limite){res.writeHead(413,{'Content-Type':'application/json'}).end(JSON.stringify({error:'Richiesta troppo grande'}));return}
          chunks.push(buf)
        }
        body=Buffer.concat(chunks).toString('utf8')
      }
      const response = await api(new Request(url, {method, headers: {authorization: req.headers.authorization ?? '', 'content-type':req.headers['content-type']??''},body}))
      res.writeHead(response.status,Object.fromEntries(response.headers))
      res.end(await response.text())
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return }
    if(url.pathname === '/auth/sign-in') {res.writeHead(302,{Location:'/'}).end();return}
    const path = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)
    const file = resolve(root,'.'+path)
    if (!file.startsWith(root+sep) || !types[extname(file)]) { res.writeHead(404).end(); return }
    const content = await readFile(file)
    res.setHeader('Content-Type',types[extname(file)])
    res.end(req.method === 'HEAD' ? undefined : content)
  } catch { if (!res.headersSent) res.writeHead(404); res.end() }
})
// Non usare una connessione owner a runtime, né eseguire migrazioni all'avvio.
await db.withIdentity({issuer:'health.invalid',subject:'health.invalid'}, async client => {
  const {rows} = await client.query('SELECT current_user AS role, (SELECT count(*) FROM agenzia.identita_corrente()) AS identities')
  if (rows[0]?.role !== 'agenziapro_runtime' || Number(rows[0]?.identities) !== 0) throw new Error('Ruolo o isolamento non valido')
})
server.listen(Number(process.env.PORT ?? 10000),'0.0.0.0')
process.on('SIGTERM', () => server.close(() => void db.close()))

import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'
import {createLocalJWKSet, exportJWK, generateKeyPair, SignJWT} from 'jose'
import {createAuthenticator,type VerifiedIdentity} from './server/auth'
import {createApi,type WithIdentity} from './server/api'

const origin='https://auth.example.invalid'
const {privateKey,publicKey}=await generateKeyPair('EdDSA')
const jwk=await exportJWK(publicKey)
const verify=createAuthenticator(origin+'/auth',createLocalJWKSet({keys:[{...jwk,kid:'test'}]}))
const token=(subject:string,issuer=origin,audience=origin,expiry='15m')=>new SignJWT({}).setProtectedHeader({alg:'EdDSA',kid:'test'}).setIssuer(issuer).setAudience(audience).setSubject(subject).setIssuedAt().setExpirationTime(expiry).sign(privateKey)
const valid=await token('user-a'), other=await token('user-b')
assert.deepEqual(await verify('Bearer '+valid),{issuer:origin,subject:'user-a'})
assert.equal(await verify('Bearer '+await token('user-a','https://other.invalid')),null)
assert.equal(await verify('Bearer '+await token('user-a',origin,'wrong')),null)
assert.equal(await verify('Bearer '+await token('user-a',origin,origin,'-1s')),null)
assert.equal(await verify('Bearer '+valid.slice(0,-8)+'AAAAAAAA'),null)
assert.equal(await verify('Bearer '+ 'a'.repeat(64)),null)
assert.equal(await verify(''),null)
const db=new PGlite()
const id=(n:number)=>'22222222-2222-4222-8222-'+String(n).padStart(12,'0')
const a=id(1), b=id(2), ma=id(11), mb=id(12), ua=id(21), ub=id(22), ca=id(31), cb=id(32), cma=id(41), cmb=id(42), oa=id(51), ob=id(52)
try {
  for(const name of ['001_core.sql','002_neon_identity.sql'])await db.exec(await readFile(new URL('./db/migrations/'+name,import.meta.url),'utf8'))
  await db.query('INSERT INTO agenzia.agenzie(id,nome) VALUES ($1,\'A\'),($2,\'B\')',[a,b])
  await db.query('INSERT INTO agenzia.mandanti(id,agenzia_id,codice,nome) VALUES ($1,$2,\'A\',\'Mandante A\'),($3,$4,\'B\',\'Mandante B\')',[ma,a,mb,b])
  await db.query('INSERT INTO agenzia.utenti(id,agenzia_id,issuer,subject,nome) VALUES ($1,$2,$3,\'user-a\',\'A\'),($4,$5,$3,\'user-b\',\'B\')',[ua,a,origin,ub,b])
  await db.query('INSERT INTO agenzia.abilitazioni VALUES ($1,$2,$3,\'ordini.leggi\'),($4,$5,$6,\'fatture.leggi\')',[a,ua,ma,b,ub,mb])
  await db.query('INSERT INTO agenzia.clienti VALUES ($1,$2,\'A\'),($3,$4,\'B\')',[ca,a,cb,b])
  await db.query('INSERT INTO agenzia.clienti_mandanti VALUES ($1,$2,$3,$4,\'A\'),($5,$6,$7,$8,\'B\')',[cma,a,ma,ca,cmb,b,mb,cb])
  await db.query("INSERT INTO agenzia.ordini(id,agenzia_id,mandante_id,cliente_mandante_id,numero,data_ordine,stato,valuta,imponibile) VALUES ($1,$2,$3,$4,'A',current_date,'inoltrato','EUR',100),($5,$6,$7,$8,'B',current_date,'inoltrato','EUR',200)",[oa,a,ma,cma,ob,b,mb,cmb])
  const withIdentity:WithIdentity<VerifiedIdentity>=(identity,fn)=>db.transaction(async tx=>{
    await tx.exec('SET LOCAL ROLE agenziapro_runtime')
    await tx.query('SELECT set_config($1,$2,true),set_config($3,$4,true)',['agenziapro.issuer',identity.issuer,'agenziapro.subject',identity.subject])
    return fn(tx)
  })
  const api=createApi(withIdentity,verify)
  const call=(path:string,jwt?:string)=>api(new Request('https://app.invalid'+path,{headers:jwt?{authorization:'Bearer '+jwt}:{}}))
  assert.equal((await call('/api/me')).status,401)
  assert.equal((await call('/api/me',await token('unmapped'))).status,401)
  assert.equal((await call('/api/me',valid)).status,200)
  assert.deepEqual(((await (await call('/api/mandanti',valid)).json()) as {dati:unknown}).dati,[{id:ma,nome:'Mandante A',ordini:true,fatture:false}])
  assert.equal((await call('/api/ordini?mandante='+ma,valid)).status,200)
  assert.equal((await call('/api/ordini?mandante='+mb,valid)).status,403)
  assert.equal((await call('/api/ordini/'+ob+'/righe',valid)).status,404)
  assert.equal((await call('/api/fatture?mandante='+ma,valid)).status,403)
  assert.equal((await call('/api/fatture?mandante='+mb,other)).status,200)
  assert.equal((await call('/api/ordini?mandante='+mb,other)).status,403)
  assert.equal((await withIdentity({issuer:origin,subject:'user-b'},tx=>tx.query('SELECT id FROM agenzia.ordini'))).rows.length,0)
  await db.query('UPDATE agenzia.utenti SET attivo=false WHERE id=$1',[ua])
  assert.equal((await call('/api/me',valid)).status,401)
  await db.query('UPDATE agenzia.utenti SET attivo=true WHERE id=$1',[ua])
  await db.query('INSERT INTO agenzia.utenti(agenzia_id,issuer,subject,nome) VALUES ($1,$2,\'user-a\',\'Ambiguo\')',[b,origin])
  assert.equal((await call('/api/me',valid)).status,401)
  console.log('AUTH: 20 controlli superati (JWT, identità, RLS, revoca utente)')
}finally{await db.close()}

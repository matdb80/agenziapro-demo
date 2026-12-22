import {readFile} from 'node:fs/promises'
import {PGlite,type Transaction} from '@electric-sql/pglite'
import {leggiCSV,ErroreStorico,impronta,schemaMappa,type Mappa,type RecordAnalizzato} from './tracciato'

// Una sola agenzia fittizia per ambiente locale. Nessuna connessione remota.
const agenzia='22222222-2222-4222-8222-000000000001'
export async function apriProva(){
  const db=new PGlite()
  try {
    await db.exec(await readFile(new URL('../../db/migrations/001_core.sql',import.meta.url),'utf8'))
    await db.query("INSERT INTO agenzia.agenzie(id,nome) VALUES ($1,'Prova locale')",[agenzia])
    return db
  } catch(e) {await db.close();throw e}
}

// Le anomalie di gruppo sono ipotesi, mai motivi per fondere o eliminare righe.
async function verifica(tx:Transaction,id:string,profilo:string){
  const res=await tx.query<{
    registrati:number; ripetizioniInterne:number; esempiRipetizioni:number[][]; giaInAltriFile:number
    gruppiCandidati:number; massimoRigheCodificate:number; oltre60:number; oltre500:number
    posizioniRipetute:number; denominazioniDiverse:number
  }>(`
    WITH correnti AS MATERIALIZED (
      SELECT posizione,dati_originali->>'firma' AS firma, dati_originali->'gruppo' AS gruppo,
             dati_originali->>'cliente' AS cliente, dati_originali->>'riga' AS riga,
             (dati_originali->>'articolo')::boolean AS articolo
      FROM agenzia.record_staging WHERE lotto_id=$1
    ), gruppi AS (
      SELECT gruppo,count(*) FILTER(WHERE articolo) AS n,
        count(riga) FILTER(WHERE articolo)>count(DISTINCT riga) FILTER(WHERE articolo) AS conflitto,
        count(DISTINCT cliente)>1 AS clienti
      FROM correnti WHERE gruppo<>'null'::jsonb GROUP BY gruppo
    ), precedenti AS (
      SELECT DISTINCT r.dati_originali->>'firma' AS firma
      FROM agenzia.record_staging r JOIN agenzia.lotti_import l ON r.lotto_id=l.id
      WHERE l.agenzia_id=$2 AND l.id<>$1 AND l.stato<>'scartato'
        AND l.sorgente='filemaker-ordini' AND l.versione_mappatura=$3
    )
    SELECT (SELECT count(*)::int FROM correnti) AS registrati,
      (SELECT (count(*)-count(DISTINCT firma))::int FROM correnti) AS "ripetizioniInterne",
      (SELECT coalesce(json_agg(posizioni),'[]'::json) FROM (
        SELECT (array_agg(posizione ORDER BY posizione))[1:10] AS posizioni FROM correnti
        GROUP BY firma HAVING count(*)>1 ORDER BY min(posizione) LIMIT 10
      ) esempi) AS "esempiRipetizioni",
      (SELECT count(*)::int FROM correnti JOIN precedenti USING (firma)) AS "giaInAltriFile",
      count(*)::int AS "gruppiCandidati",coalesce(max(n),0)::int AS "massimoRigheCodificate",
      count(*) FILTER(WHERE n>60)::int AS "oltre60",count(*) FILTER(WHERE n>500)::int AS "oltre500",
      count(*) FILTER(WHERE conflitto)::int AS "posizioniRipetute",
      count(*) FILTER(WHERE clienti)::int AS "denominazioniDiverse"
    FROM gruppi`,[id,agenzia,profilo])
  return res.rows[0]
}

export async function simula(db:PGlite,file:string,config:Mappa){
  const m=schemaMappa.parse(config)
  // Una prima lettura senza scritture permette di evitare duplicati anche dopo una rinomina.
  const verificaFile=await leggiCSV(file,m)
  return db.transaction(async tx=>{
    const inserito=await tx.query<{id:string}>(`
      INSERT INTO agenzia.lotti_import(agenzia_id,sorgente,sha256,versione_mappatura)
      VALUES ($1,'filemaker-ordini',$2,$3) ON CONFLICT DO NOTHING RETURNING id`,
      [agenzia,verificaFile.sha256,verificaFile.versione])
    const [lotto]=inserito.rows
    if(!lotto){
      const precedente=await tx.query<{id:string;stato:string}>(`
        SELECT id,stato FROM agenzia.lotti_import WHERE agenzia_id=$1 AND sorgente='filemaker-ordini'
         AND sha256=$2 AND versione_mappatura=$3`,[agenzia,verificaFile.sha256,verificaFile.versione])
      const [primo]=precedente.rows
      if(!primo||primo.stato==='scartato')throw new ErroreStorico('Lotto assente o già annullato in questa simulazione.')
      return {id:primo.id,aggiunti:0,rapporto:verificaFile,controlli:await verifica(tx,primo.id,verificaFile.versione)}
    }
    const p=m.posizioni
    let pacchetto:string[]=[],dimensione=0
    async function invia(){
      if(!pacchetto.length)return
      await tx.query(`
        INSERT INTO agenzia.record_staging(lotto_id,file_relativo,posizione,dati_originali,esito,motivo)
        SELECT $1,'ordini.csv',(x->>'n')::bigint,x->'dati',
          CASE WHEN x->>'motivo'='' THEN 'da_verificare' ELSE 'ambiguo' END,
          nullif(x->>'motivo','')
        FROM jsonb_array_elements($2::jsonb) AS e(x)`,[lotto.id,'['+pacchetto.join(',')+']'])
      pacchetto=[];dimensione=0
    }
    async function aggiungi({posizione,campi,problemi}:RecordAnalizzato){
      const col=(k:keyof typeof p)=>campi[p[k]-1]
      const gruppo=[col('anno'),col('numero'),col('sigla2')]
      const dati={
        campi,firma:impronta(JSON.stringify(campi)),articolo:!!col('codice').trim(),
        gruppo:gruppo.every(s=>s.trim())?gruppo:null,
        cliente:col('cliente').trim()||null,
        riga:/^\d+$/.test(col('riga'))?col('riga').replace(/^0+(?=\d)/,''):null
      }
      const str=JSON.stringify({n:posizione,dati,motivo:problemi.join(',')})
      pacchetto.push(str);dimensione+=str.length
      if(pacchetto.length>=400||dimensione>=512000)await invia()
    }
    const rapporto=await leggiCSV(file,m,aggiungi)
    await invia()
    if(rapporto.sha256!==verificaFile.sha256)throw new ErroreStorico('Il file è cambiato durante la prova.')
    const controlli=await verifica(tx,lotto.id,rapporto.versione)
    if(controlli.registrati!==rapporto.record)throw new ErroreStorico('Quadratura del lotto non riuscita.')
    return {id:lotto.id,aggiunti:controlli.registrati,rapporto,controlli}
  })
}

// Annullamento logico, conservando la traccia e senza intervenire su ordini o bozze.
export async function annulla(db:PGlite,id:string){
  const res=await db.query(`UPDATE agenzia.lotti_import SET stato='scartato'
    WHERE agenzia_id=$1 AND id=$2 AND sorgente='filemaker-ordini' AND stato='staging' RETURNING id`,[agenzia,id])
  if(res.rows.length!==1)throw new ErroreStorico('Lotto non annullabile.')
}

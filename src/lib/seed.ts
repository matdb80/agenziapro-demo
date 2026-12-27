import type {
  Agenzia, Articolo, Cliente, DB, Ditta, Ordine, Promo, RigaOrdine, InvioPromo, Utente,
} from '@/types'
import { PRIVILEGI } from '@/types'
import { aggiungiGiorni, oggiISO } from './format'
import { calcolaRiga, ricalcolaOrdine } from './pricing'

// RNG deterministico: gli stessi dati ad ogni ripristino
function mulberry32(seed: number) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rnd = mulberry32(20260101)
const pick = <T,>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)]
const int = (min: number, max: number) => min + Math.floor(rnd() * (max - min + 1))
const chance = (p: number) => rnd() < p
const round2 = (n: number) => Math.round(n * 100) / 100

const CITTA: Array<[string, string, string]> = [
  ['Milano', '20121', 'MI'], ['Monza', '20900', 'MB'], ['Bergamo', '24121', 'BG'],
  ['Brescia', '25121', 'BS'], ['Torino', '10121', 'TO'], ['Novara', '28100', 'NO'],
  ['Genova', '16121', 'GE'], ['Savona', '17100', 'SV'], ['Bologna', '40121', 'BO'],
  ['Modena', '41121', 'MO'], ['Parma', '43121', 'PR'], ['Rimini', '47921', 'RN'],
  ['Firenze', '50121', 'FI'], ['Prato', '59100', 'PO'], ['Pisa', '56121', 'PI'],
  ['Arezzo', '52100', 'AR'], ['Roma', '00118', 'RM'], ['Latina', '04100', 'LT'],
  ['Napoli', '80121', 'NA'], ['Salerno', '84121', 'SA'], ['Caserta', '81100', 'CE'],
  ['Bari', '70121', 'BA'], ['Lecce', '73100', 'LE'], ['Taranto', '74100', 'TA'],
  ['Foggia', '71121', 'FG'], ['Catania', '95121', 'CT'], ['Palermo', '90121', 'PA'],
  ['Cagliari', '09121', 'CA'], ['Padova', '35121', 'PD'], ['Verona', '37121', 'VR'],
  ['Vicenza', '36100', 'VI'], ['Treviso', '31100', 'TV'], ['Udine', '33100', 'UD'],
  ['Ancona', '60121', 'AN'], ['Perugia', '06121', 'PG'], ['Pescara', '65121', 'PE'],
  ['Trento', '38121', 'TN'], ['Bolzano', '39100', 'BZ'], ['Como', '22100', 'CO'],
  ['Varese', '21100', 'VA'],
]

const COGNOMI = ['Rossi', 'Bianchi', 'Ferrari', 'Esposito', 'Romano', 'Colombo', 'Ricci', 'Marino', 'Greco', 'Bruno', 'Gallo', 'Conti', 'De Luca', 'Mancini', 'Costa', 'Giordano', 'Rizzo', 'Lombardi', 'Moretti', 'Barbieri', 'Fontana', 'Santoro', 'Mariani', 'Rinaldi', 'Caruso', 'Ferrara', 'Galli', 'Martini', 'Leone', 'Longo', 'Gentile', 'Martinelli', 'Vitale', 'Lombardo', 'Serra', 'Coppola', 'De Santis', 'Marchetti', 'Parisi', 'Villa', 'Conte', 'Ferraro', 'Ferri', 'Fabbri', 'Bianco', 'Marini', 'Grasso', 'Valentini', 'Messina', 'Sala']
const NOMI = ['Mario', 'Giuseppe', 'Antonio', 'Francesco', 'Alessandro', 'Andrea', 'Vincenzo', 'Salvatore', 'Franco', 'Domenico', 'Bruno', 'Paolo', 'Michele', 'Giorgio', 'Luigi', 'Anna', 'Maria', 'Giulia', 'Laura', 'Paola', 'Rosa', 'Carmela', 'Elena', 'Sara', 'Valentina', 'Chiara', 'Federica', 'Silvia']
const AGGETTIVI = ['Centrale', 'Aurora', 'Bellavista', 'San Marco', 'Del Borgo', 'Nuova', 'Moderna', 'Della Torre', 'Al Ponte', 'Del Sole', 'Della Rovere', 'San Pietro', 'Vittoria', 'Delle Rose', 'Al Castello', 'Da Gino', 'La Perla', 'Il Faro', 'Del Corso', 'Santa Lucia']

const slug = (s: string) =>
  s.toLowerCase().replace(/[àá]/g, 'a').replace(/[èé]/g, 'e').replace(/[ì]/g, 'i')
    .replace(/[ò]/g, 'o').replace(/[ù]/g, 'u').replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.|\.$/g, '').slice(0, 24)

interface ModelloDitta {
  famiglie: string[]
  modelliArticolo: Array<{ famiglia: string; base: string; varianti: string[]; prezzoMin: number; prezzoMax: number; um: string }>
  prefissiCliente: string[]
  umDefault: string
}

const MODELLI: Record<string, ModelloDitta> = {
  bianchi: {
    famiglie: ['Valvole a sfera', 'Valvole a farfalla', 'Raccordi filettati', 'Raccordi a pressare', 'Flessibili e tubi', 'Manometri e strumenti', 'Filtri e scarichi'],
    modelliArticolo: [
      { famiglia: 'Valvole a sfera', base: 'Valvola a sfera', varianti: ['DN15 PN25 ottone', 'DN20 PN25 ottone', 'DN25 PN16 ottone', 'DN32 PN16 ottone', 'DN40 PN16 ottone', 'DN50 PN16 ottone', 'DN65 PN16 flangiata', 'DN80 PN16 flangiata', 'DN100 PN16 flangiata', 'DN15 a farfalla'], prezzoMin: 8, prezzoMax: 260, um: 'pz' },
      { famiglia: 'Valvole a farfalla', base: 'Valvola a farfalla', varianti: ['DN50 EPDM', 'DN65 EPDM', 'DN80 EPDM', 'DN100 EPDM', 'DN125 EPDM', 'DN150 EPDM', 'DN200 EPDM'], prezzoMin: 45, prezzoMax: 420, um: 'pz' },
      { famiglia: 'Raccordi filettati', base: 'Raccordo filettato', varianti: ['gomito 90° 1/2"', 'gomito 90° 3/4"', 'manicotto 1/2"', 'manicotto 1"', 'nipplo 3/4"', 'tee 1/2"', 'tee 1"', 'bocchettone 3/4"', 'tappo 1/2"', 'riduzione 1"x3/4"'], prezzoMin: 1.5, prezzoMax: 24, um: 'pz' },
      { famiglia: 'Raccordi a pressare', base: 'Raccordo a pressare', varianti: ['curva 90° Ø16', 'curva 90° Ø20', 'curva 90° Ø26', 'dritto Ø16', 'dritto Ø20', 'tee Ø26', 'manicotto Ø32'], prezzoMin: 2, prezzoMax: 30, um: 'pz' },
      { famiglia: 'Flessibili e tubi', base: 'Tubo flessibile', varianti: ['acciaio DN15 30 cm', 'acciaio DN20 40 cm', 'acciaio DN25 50 cm', 'multistrato Ø16 rotolo 50 m', 'multistrato Ø20 rotolo 50 m', 'PEX Ø16 rotolo 100 m', 'PEX Ø20 rotolo 100 m'], prezzoMin: 4, prezzoMax: 180, um: 'pz' },
      { famiglia: 'Manometri e strumenti', base: 'Manometro', varianti: ['radiale 0-10 bar Ø63', 'radiale 0-16 bar Ø63', 'assiale 0-10 bar Ø50', 'glicerina 0-25 bar Ø63', 'termomanometro 0-4 bar'], prezzoMin: 6, prezzoMax: 55, um: 'pz' },
      { famiglia: 'Filtri e scarichi', base: 'Filtro', varianti: ['a Y DN15 ottone', 'a Y DN20 ottone', 'a Y DN25 ottone', 'autopulente 3/4"', 'scarico fango DN50', 'valvola scarico rapido 1/2"'], prezzoMin: 7, prezzoMax: 95, um: 'pz' },
    ],
    prefissiCliente: ['Idraulica', 'Termoidraulica', 'Ferramenta', 'Idrosanitari', 'Officina Meccanica', 'Rubinetterie', 'Centro Idraulico', 'Impianti'],
    umDefault: 'pz',
  },
  laborfarma: {
    famiglie: ['Integratori', 'Cosmetica', 'Igiene e cura', 'Dispositivi medici', 'Fitoterapia', 'Prima infanzia'],
    modelliArticolo: [
      { famiglia: 'Integratori', base: 'Integratore', varianti: ['magnesio e potassio 24 bustine', 'vitamina C 1000 mg 20 cpr', 'vitamina D3 2000 UI 60 cps', 'ferro e acido folico 30 cpr', 'probiotici 12 flaconcini', 'omega 3 60 perle', 'multivitaminico 30 cpr', 'collagene 20 bustine'], prezzoMin: 6, prezzoMax: 38, um: 'conf' },
      { famiglia: 'Cosmetica', base: 'Crema', varianti: ['idratante viso 50 ml', 'antirughe notte 50 ml', 'corpo nutriente 200 ml', 'mani riparatrice 75 ml', 'solare SPF50 150 ml', 'contorno occhi 15 ml'], prezzoMin: 8, prezzoMax: 42, um: 'pz' },
      { famiglia: 'Igiene e cura', base: 'Prodotto', varianti: ['bagnoschiuma delicato 500 ml', 'shampoo uso frequente 250 ml', 'dentifricio protezione totale 75 ml', 'collutorio 500 ml', 'sapone intimo 250 ml', 'gel igienizzante mani 100 ml'], prezzoMin: 3, prezzoMax: 18, um: 'pz' },
      { famiglia: 'Dispositivi medici', base: 'Dispositivo', varianti: ['termometro digitale', 'sfigmomanometro automatico', 'aerosol a pistone', 'saturimetro da dito', 'cerotti assortiti 40 pz', 'garze sterili 18x40 10 pz', 'benda elastica 10 cm'], prezzoMin: 2.5, prezzoMax: 89, um: 'pz' },
      { famiglia: 'Fitoterapia', base: 'Preparato fitoterapico', varianti: ['tintura madre echinacea 50 ml', 'tisana digestiva 20 filtri', 'estratto di valeriana 60 cps', 'olio essenziale lavanda 10 ml', 'sciroppo tosse 150 ml'], prezzoMin: 5, prezzoMax: 26, um: 'pz' },
      { famiglia: 'Prima infanzia', base: 'Articolo infanzia', varianti: ['latte in polvere 1 800 g', 'pannolini taglia 3 30 pz', 'salviette baby 72 pz', 'biberon 250 ml', 'ciuccio silicone 2 pz', 'pasta lenitiva 100 ml'], prezzoMin: 3, prezzoMax: 32, um: 'pz' },
    ],
    prefissiCliente: ['Farmacia', 'Parafarmacia', 'Farmacia Comunale', 'Parafarmacia Benessere'],
    umDefault: 'pz',
  },
  molini: {
    famiglie: ['Farine tipo 0', 'Farine tipo 00', 'Semole', 'Farine speciali', 'Mix e preparati'],
    modelliArticolo: [
      { famiglia: 'Farine tipo 0', base: 'Farina tipo 0', varianti: ['Manitoba sacco 25 kg', 'forza W350 sacco 25 kg', 'per pizza sacco 25 kg', 'per pane comune sacco 25 kg', 'macinata a pietra 10 kg'], prezzoMin: 14, prezzoMax: 34, um: 'sacco' },
      { famiglia: 'Farine tipo 00', base: 'Farina tipo 00', varianti: ['classica sacco 25 kg', 'per dolci sacco 25 kg', 'per pasta fresca 10 kg', 'rinforzata sacco 25 kg'], prezzoMin: 13, prezzoMax: 30, um: 'sacco' },
      { famiglia: 'Semole', base: 'Semola', varianti: ['rimacinata sacco 25 kg', 'di grano duro sacco 25 kg', 'per pane di Altamura 25 kg'], prezzoMin: 16, prezzoMax: 38, um: 'sacco' },
      { famiglia: 'Farine speciali', base: 'Farina speciale', varianti: ['integrale sacco 25 kg', 'di segale 10 kg', 'di farro 10 kg', 'di grano saraceno 5 kg', 'multicerale 10 kg', 'senza glutine 5 kg'], prezzoMin: 12, prezzoMax: 42, um: 'sacco' },
      { famiglia: 'Mix e preparati', base: 'Preparato', varianti: ['per pane ai cereali 10 kg', 'per focaccia 10 kg', 'per grissini 10 kg', 'miglioratore per panificio 5 kg'], prezzoMin: 18, prezzoMax: 48, um: 'sacco' },
    ],
    prefissiCliente: ['Panificio', 'Panificazione', 'Pasticceria', 'Forno', 'Panetteria', 'Dolceria', 'Laboratorio Pasticceria'],
    umDefault: 'sacco',
  },
  alberghiere: {
    famiglie: ['Biancheria letto', 'Biancheria bagno', 'Tovagliato', 'Attrezzature cucina', 'Linea cortesia'],
    modelliArticolo: [
      { famiglia: 'Biancheria letto', base: 'Biancheria letto', varianti: ['lenzuolo singolo percalle', 'lenzuolo matrimoniale percalle', 'federa cotone 52x82', 'copripiumino matrimoniale', 'coperta lana singola', 'piumino 4 stagioni matrimoniale'], prezzoMin: 6, prezzoMax: 120, um: 'pz' },
      { famiglia: 'Biancheria bagno', base: 'Biancheria bagno', varianti: ['asciugamano 100x150 spugna 500 g', 'telo bagno 90x140', 'ospite 40x60', 'tappeto bagno 50x80', 'accappatoio nido d\'ape taglia L'], prezzoMin: 3, prezzoMax: 45, um: 'pz' },
      { famiglia: 'Tovagliato', base: 'Tovagliato', varianti: ['tovaglia 120x120 cotone', 'tovaglia 140x180 cotone', 'tovagliolo 45x45 conf. 12', 'runner tavolo 40x140', 'coprimacchia 100x100'], prezzoMin: 4, prezzoMax: 65, um: 'pz' },
      { famiglia: 'Attrezzature cucina', base: 'Attrezzatura cucina', varianti: ['gastronorm GN 1/1 h65 inox', 'gastronorm GN 1/2 h100 inox', 'teglia alluminio 60x40', 'coltello chef 25 cm', 'tagliere PE 50x30', 'termometro sonda -50/+300'], prezzoMin: 8, prezzoMax: 95, um: 'pz' },
      { famiglia: 'Linea cortesia', base: 'Linea cortesia', varianti: ['saponetta 20 g conf. 100', 'shampoo doccia 30 ml conf. 50', 'cuffia doccia conf. 100', 'set cucito conf. 50', 'ciabattine spugna conf. 25 paia'], prezzoMin: 9, prezzoMax: 60, um: 'conf' },
    ],
    prefissiCliente: ['Hotel', 'Albergo', 'Ristorante', 'B&B', 'Agriturismo', 'Trattoria', 'Pizzeria', 'Residence', 'Locanda', 'Osteria'],
    umDefault: 'pz',
  },
}

const PAGAMENTI = ['30 gg d.f.f.m.', '60 gg d.f.f.m.', '90 gg d.f.f.m.', 'Riba 30/60 gg', 'Bonifico 30 gg', 'Bonifico anticipato', '60/90 gg d.f.f.m.']

function generaDitte(): Ditta[] {
  return [
    { id: 'ditta_bianchi', ragioneSociale: 'F.lli Bianchi S.p.A.', settore: 'Valvole e raccorderia idraulica', partitaIva: '08234960157', codiceFiscale: '08234960157', via: 'Via delle Fornaci 12', cap: '20100', citta: 'Milano', provincia: 'MI', telefono: '02 87365210', emailOrdini: 'ordini@fratellibianchi.example', pec: 'bianchi@pec.example', sdi: 'A4707H7', porto: 'Franco destino', pagamento: '60 gg d.f.f.m.', note: 'Giorno visita agente: martedì. Referente ordini: sig. Brambilla.', attiva: true },
    { id: 'ditta_laborfarma', ragioneSociale: 'Laborfarma S.r.l.', settore: 'Prodotti per farmacie e parafarmacie', partitaIva: '03789651201', codiceFiscale: '03789651201', via: 'Via San Donato 45', cap: '40127', citta: 'Bologna', provincia: 'BO', telefono: '051 6347820', emailOrdini: 'ordini@laborfarma.example', pec: 'laborfarma@pec.example', sdi: 'KRRH6B9', porto: 'Franco partenza', pagamento: '30/60 gg d.f.f.m.', note: 'Giorno visita agente: mercoledì. Attenzione: scadenze ravvicinate sui lotti.', attiva: true },
    { id: 'ditta_molini', ragioneSociale: 'Molini del Sud', settore: 'Farine e semole per panifici e pasticcerie', partitaIva: '06413580724', codiceFiscale: '06413580724', via: 'Corso Italia 210', cap: '70123', citta: 'Bari', provincia: 'BA', telefono: '080 5219847', emailOrdini: 'ordini@molini.example', pec: 'molini@pec.example', sdi: 'SUBM70N', porto: 'Franco destino', pagamento: 'Riba 30/60 gg', note: 'Giorno visita agente: giovedì. Consegne solo su bancali.', attiva: true },
    { id: 'ditta_alberghiere', ragioneSociale: 'Forniture Alberghiere S.r.l.', settore: 'Biancheria e attrezzature per hotel e ristoranti', partitaIva: '05872960482', codiceFiscale: '05872960482', via: 'Via dei Serragli 18', cap: '50124', citta: 'Firenze', provincia: 'FI', telefono: '055 2103468', emailOrdini: 'ordini@forniturealberghiere.example', pec: 'forniture@pec.example', sdi: 'M5UXCR1', porto: 'Franco destino', pagamento: '90 gg d.f.f.m.', note: 'Giorno visita agente: venerdì. Campionature su richiesta.', attiva: true },
  ]
}

function generaArticoli(ditta: Ditta, chiave: string): Articolo[] {
  const m = MODELLI[chiave]
  const articoli: Articolo[] = []
  let n = 0
  for (const modello of m.modelliArticolo) {
    for (const variante of modello.varianti) {
      n++
      const prezzo = round2(modello.prezzoMin + rnd() * (modello.prezzoMax - modello.prezzoMin))
      articoli.push({
        id: `art_${ditta.id}_${n}`,
        dittaId: ditta.id,
        codice: `ART-${String(1000 + n).slice(1).padStart(4, '0')}`,
        descrizione: `${modello.base} ${variante}`,
        famiglia: modello.famiglia,
        um: modello.um,
        prezzoListino: prezzo,
        listino: 'Listino 2026',
      })
    }
  }
  // Integrazione fino ad almeno 32 articoli (KNOWLEDGE §8.3: 30–80 articoli per ditta)
  const QUALIFICHE = ['linea professionale', 'formato risparmio', 'linea premium', 'confezione doppia', 'versione rinforzata', 'linea economica']
  let guardia = 0
  while (articoli.length < 32 && guardia++ < 200) {
    const modello = pick(m.modelliArticolo)
    const descrizione = `${modello.base} ${pick(modello.varianti)} — ${pick(QUALIFICHE)}`
    if (articoli.some((a) => a.descrizione === descrizione)) continue
    n++
    const prezzo = round2(modello.prezzoMin + rnd() * (modello.prezzoMax - modello.prezzoMin))
    articoli.push({
      id: `art_${ditta.id}_${n}`,
      dittaId: ditta.id,
      codice: `ART-${String(1000 + n).slice(1).padStart(4, '0')}`,
      descrizione,
      famiglia: modello.famiglia,
      um: modello.um,
      prezzoListino: prezzo,
      listino: 'Listino 2026',
    })
  }
  return articoli
}

function generaClienti(ditta: Ditta, chiave: string, articoli: Articolo[], quanti: number): Cliente[] {
  const m = MODELLI[chiave]
  const usati = new Set<string>()
  const clienti: Cliente[] = []
  for (let i = 0; i < quanti; i++) {
    let ragione = ''
    do {
      const stile = rnd()
      if (stile < 0.45) ragione = `${pick(m.prefissiCliente)} ${pick(COGNOMI)}`
      else if (stile < 0.75) ragione = `${pick(m.prefissiCliente)} ${pick(AGGETTIVI)}`
      else ragione = `${pick(m.prefissiCliente)} ${pick(AGGETTIVI)} di ${pick(CITTA)[0]}`
    } while (usati.has(ragione))
    usati.add(ragione)
    const [citta, cap, provincia] = pick(CITTA)
    const referente = `${pick(NOMI)} ${pick(COGNOMI)}`
    const cliente: Cliente = {
      id: `cli_${ditta.id}_${i}`,
      dittaId: ditta.id,
      ragioneSociale: ragione,
      via: `Via ${pick(COGNOMI)} ${int(1, 180)}`,
      cap, citta, provincia,
      telefono: `0${int(10, 99)} ${int(1000000, 9999999)}`,
      email: `${slug(ragione)}@esempio.example`,
      referente,
      scontoRiga: chance(0.6) ? int(5, 15) : 0,
      scontoTestata: chance(0.25) ? int(2, 8) : 0,
      pagamento: pick(PAGAMENTI),
      note: '',
      attivo: !chance(0.06),
      scontiSpeciali: [],
      prezziNetti: [],
      quantitaMinime: [],
      premiFineAnno: [],
    }
    // Premi a fine anno (circa il 30% dei clienti ne ha uno), 1-3 livelli
    if (chance(0.3)) {
      const numLivelli = pick([1, 2, 3])
      const livelli: { obiettivoFatturato: number; percentualePremio: number }[] = []
      const obiettivoBase = pick([25000, 50000, 75000, 100000])
      const pctBase = pick([1, 1.5, 2, 2.5])
      for (let l = 0; l < numLivelli; l++) {
        livelli.push({
          obiettivoFatturato: obiettivoBase + l * 25000,
          percentualePremio: pctBase + l * 0.5,
        })
      }
      cliente.premiFineAnno.push({
        id: `pfa_${cliente.id}_0`,
        dittaId: ditta.id,
        livelli,
        note: numLivelli > 1
          ? `${numLivelli} livelli: premi crescenti al crescere dell’ordinato.`
          : 'Premio standard sull’ordinato.',
      })
    }
    if (chance(0.65)) {
      const quantiS = int(3, 8)
      const scelti = new Set<number>()
      for (let s = 0; s < quantiS && s < articoli.length; s++) {
        let idx: number
        do { idx = int(0, articoli.length - 1) } while (scelti.has(idx))
        scelti.add(idx)
        const suFamiglia = chance(0.3)
        const senzaScadenza = chance(0.5)
        const tipoPerc = chance(0.8)
        cliente.scontiSpeciali.push({
          id: `ss_${cliente.id}_${s}`,
          target: suFamiglia ? 'famiglia' : 'articolo',
          codiceArticolo: suFamiglia ? undefined : articoli[idx].codice,
          famiglia: suFamiglia ? articoli[idx].famiglia : undefined,
          tipo: tipoPerc ? 'percentuale' : 'netto',
          valore: tipoPerc ? int(3, 12) : round2(articoli[idx].prezzoListino * (0.82 + rnd() * 0.1)),
          dal: senzaScadenza ? undefined : aggiungiGiorni(oggiISO(), -int(30, 200)),
          al: senzaScadenza ? undefined : (chance(0.6) ? aggiungiGiorni(oggiISO(), int(10, 180)) : aggiungiGiorni(oggiISO(), -int(1, 20))),
        })
      }
    }
    if (chance(0.35)) {
      const quantiP = int(1, 5)
      const scelti = new Set<number>()
      for (let p = 0; p < quantiP; p++) {
        let idx: number
        do { idx = int(0, articoli.length - 1) } while (scelti.has(idx))
        scelti.add(idx)
        cliente.prezziNetti.push({
          id: `pn_${cliente.id}_${p}`,
          codiceArticolo: articoli[idx].codice,
          prezzo: round2(articoli[idx].prezzoListino * (0.78 + rnd() * 0.12)),
          dal: chance(0.7) ? undefined : aggiungiGiorni(oggiISO(), -int(10, 100)),
          al: chance(0.7) ? undefined : aggiungiGiorni(oggiISO(), int(30, 200)),
        })
      }
    }
    if (chance(0.3)) {
      const quantiQ = int(1, 4)
      for (let q = 0; q < quantiQ; q++) {
        const art = articoli[int(0, articoli.length - 1)]
        cliente.quantitaMinime.push({
          id: `qm_${cliente.id}_${q}`,
          codiceArticolo: art.codice,
          minima: pick([5, 10, 20, 25, 50]),
        })
      }
    }
    clienti.push(cliente)
  }
  return clienti
}

function generaPromo(ditta: Ditta, articoli: Articolo[]): Promo[] {
  const oggi = oggiISO()
  const art1 = articoli[int(0, articoli.length - 1)]
  const art2 = articoli[int(0, articoli.length - 1)]
  const art3 = articoli[int(0, articoli.length - 1)]
  return [
    {
      id: `promo_${ditta.id}_1`, dittaId: ditta.id,
      descrizione: `Extra sconto −15% oltre 20 pz su ${art1.descrizione}`,
      target: 'articolo', codiceArticolo: art1.codice, inPromo: true,
      dal: aggiungiGiorni(oggi, -15), al: aggiungiGiorni(oggi, 45),
      modalita: 1, valore: 15, soglia: 20,
    },
    {
      id: `promo_${ditta.id}_2`, dittaId: ditta.id,
      descrizione: `Prezzo promo su ${art2.descrizione} (da 50 pz)`,
      target: 'articolo', codiceArticolo: art2.codice, inPromo: true,
      dal: aggiungiGiorni(oggi, 20), al: aggiungiGiorni(oggi, 80),
      modalita: 2, valore: round2(art2.prezzoListino * 0.85), soglia: 50,
    },
    {
      id: `promo_${ditta.id}_3`, dittaId: ditta.id,
      descrizione: `Extra sconto −10% senza vincoli su ${art3.descrizione}`,
      target: 'articolo', codiceArticolo: art3.codice, inPromo: true,
      dal: aggiungiGiorni(oggi, -60), al: aggiungiGiorni(oggi, -10),
      modalita: 3, valore: 10,
    },
    {
      id: `promo_${ditta.id}_4`, dittaId: ditta.id,
      descrizione: `Prezzo fisso di lancio su famiglia ${art1.famiglia}`,
      target: 'famiglia', famiglia: art1.famiglia, inPromo: true,
      dal: aggiungiGiorni(oggi, -5), al: aggiungiGiorni(oggi, 25),
      modalita: 4, valore: round2(art1.prezzoListino * 0.9),
    },
  ]
}

function generaOrdini(db: Pick<DB, 'ditte' | 'clienti' | 'articoli' | 'promo'>): { ordini: Ordine[]; prossimo: number } {
  const oggi = oggiISO()
  const ordini: Ordine[] = []
  const stati: Array<{ stato: Ordine['stato']; dataOffset: number; inoltratoOffset?: number }> = [
    { stato: 'Inoltrato', dataOffset: -28, inoltratoOffset: -28 },
    { stato: 'Inoltrato', dataOffset: -19, inoltratoOffset: -18 },
    { stato: 'Inoltrato', dataOffset: -9, inoltratoOffset: -9 },
    { stato: 'Da inoltrare', dataOffset: -3 },
    { stato: 'Da inoltrare', dataOffset: -1 },
    { stato: 'Bozza', dataOffset: 0 },
    { stato: 'Bozza', dataOffset: -2 },
  ]
  let numero = 1
  for (const cfg of stati) {
    const ditta = pick(db.ditte)
    const clientiDitta = db.clienti.filter((c) => c.dittaId === ditta.id && c.attivo)
    const cliente = clientiDitta[int(0, clientiDitta.length - 1)]
    const articoliDitta = db.articoli.filter((a) => a.dittaId === ditta.id)
    const dataOrdine = aggiungiGiorni(oggi, cfg.dataOffset)
    const nRighe = int(2, 4)
    const righe: RigaOrdine[] = []
    const usati = new Set<string>()
    for (let r = 0; r < nRighe; r++) {
      let art: Articolo
      do { art = articoliDitta[int(0, articoliDitta.length - 1)] } while (usati.has(art.codice))
      usati.add(art.codice)
      const qty = pick([5, 10, 12, 20, 25, 40, 60])
      righe.push(calcolaRiga(art, cliente, db.promo, qty, dataOrdine))
    }
    const base = {
      id: `ord_${numero}`, numero: `2026-${String(numero).padStart(4, '0')}`,
      data: dataOrdine, clienteId: cliente.id, dittaId: ditta.id,
      riferimento: `Banco n. ${int(1, 8)} — Sig. ${pick(COGNOMI)}`,
      righe, stato: cfg.stato,
      dataInoltro: cfg.inoltratoOffset !== undefined ? aggiungiGiorni(oggi, cfg.inoltratoOffset) : undefined,
    }
    ordini.push(ricalcolaOrdine(base, cliente.scontoTestata))
    numero++
  }
  return { ordini, prossimo: numero }
}

function generaInviiPromo(ditte: Ditta[], clienti: Cliente[]): InvioPromo[] {
  const oggi = oggiISO()
  const conta = (dittaId: string) => clienti.filter((c) => c.dittaId === dittaId && c.attivo).length
  return [
    { id: 'inv_1', data: aggiungiGiorni(oggi, -35), dittaId: ditte[0].id, destinatari: conta(ditte[0].id), tipoContenuto: 'pdf', nomeFile: 'Volantino_Autunno_Bianchi.pdf', oggetto: 'Promozioni autunno 2026 — F.lli Bianchi', messaggio: 'Gentile cliente, in allegato il volantino con le promozioni di stagione.', stato: 'Inviato' },
    { id: 'inv_2', data: aggiungiGiorni(oggi, -12), dittaId: ditte[1].id, destinatari: conta(ditte[1].id), tipoContenuto: 'testo', testo: 'Per tutto il mese: −10% sulla linea integratori. Approfittatene per il riassortimento del banco.', oggetto: 'Offerta integratori — Laborfarma', messaggio: '', stato: 'Inviato' },
    { id: 'inv_3', data: aggiungiGiorni(oggi, -4), dittaId: ditte[3].id, destinatari: conta(ditte[3].id), tipoContenuto: 'pdf', nomeFile: 'Listino_Cortesia_2026.pdf', oggetto: 'Nuova linea cortesia 2026', messaggio: 'Vi presentiamo la nuova linea cortesia per la stagione.', stato: 'Inviato' },
  ]
}

function generaUtenti(): Utente[] {
  return [
    { id: 'ute_1', nome: 'Mario Rossi', email: 'mario.rossi@agenziapro.example', username: 'mario.rossi', ruolo: 'Amministratore', password: 'demo123', privilegi: [...PRIVILEGI] },
    { id: 'ute_2', nome: 'Luisa Verdi', email: 'luisa.verdi@agenziapro.example', username: 'luisa.verdi', ruolo: 'Ufficio ordini', password: 'demo123', privilegi: ['ordini.crea','ordini.modifica','ordini.inoltra','ordini.elimina','clienti.gestisci','promo.gestisci','promo.invia','anagrafica_agenzia.gestisci','report.visualizza'] },
    { id: 'ute_3', nome: 'Paolo Neri', email: 'paolo.neri@agenziapro.example', username: 'paolo.neri', ruolo: 'Sola lettura', password: 'demo123', privilegi: ['report.visualizza'] },
  ]
}

function generaAgenzia(): Agenzia {
  return {
    ragioneSociale: 'Rossi & Associati S.r.l. — Agenzia Commerciale',
    via: 'Via Roma 42',
    cap: '20121',
    citta: 'Milano',
    provincia: 'MI',
    telefono: '02 3456789',
    email: 'ordini@rossiassociati.example',
    pec: 'rossiassociati@pec.example',
    partitaIva: '12345678901',
    codiceFiscale: '12345678901',
    rea: 'MI-1234567',
    capitaleSociale: '€ 50.000,00 i.v.',
    rappresentante: 'Mario Rossi',
    ruoloRappresentante: 'Amministratore Delegato',
  }
}

export function generaSeed(): DB {
  const ditte = generaDitte()
  const articoli: Articolo[] = []
  const clienti: Cliente[] = []
  const chiavi = ['bianchi', 'laborfarma', 'molini', 'alberghiere']
  ditte.forEach((ditta, i) => {
    const arts = generaArticoli(ditta, chiavi[i])
    articoli.push(...arts)
    clienti.push(...generaClienti(ditta, chiavi[i], arts, int(165, 215)))
  })
  const promo = ditte.flatMap((d) => generaPromo(d, articoli.filter((a) => a.dittaId === d.id)))
  const { ordini, prossimo } = generaOrdini({ ditte, clienti, articoli, promo })
  return {
    version: 2,
    agenzia: generaAgenzia(),
    ditte, clienti, articoli, promo, ordini,
    inviiPromo: generaInviiPromo(ditte, clienti),
    utenti: generaUtenti(),
    prossimoNumeroOrdine: prossimo,
  }
}

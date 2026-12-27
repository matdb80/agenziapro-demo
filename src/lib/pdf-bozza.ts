import {jsPDF} from 'jspdf'
import type {BozzaSalvata} from './bozze'
import {dateIt,money,priceSource} from './order-entry'

// Only persisted, server-calculated snapshots are accepted by the UI.
export function pdfBozza(b:BozzaSalvata,mandante:string,conferma=false){
 const pdf=new jsPDF({unit:'mm',format:'a4'}),c=b.calcolo,d=b.dati
 const left=14,right=196
 let y=14
 pdf.setProperties({title:(conferma?'Riepilogo ordine raccolto B-':'AgenziaPro - Bozza B-')+b.numero,subject:conferma?'Riepilogo ordine raccolto':'Collaudo - non inviare'})
 function ensure(h:number){if(y+h>277){pdf.addPage();header();return true}return false}
 function header(){
   pdf.setFillColor(22,45,79);pdf.rect(0,0,210,28,'F');pdf.setTextColor(255);pdf.setFont('helvetica','bold');pdf.setFontSize(19);pdf.text('AgenziaPro',left,12)
   pdf.setFontSize(10);pdf.text(conferma?'RIEPILOGO ORDINE RACCOLTO':'BOZZA DI COLLAUDO',right,12,{align:'right'});pdf.setFont('helvetica','normal');pdf.setFontSize(9);pdf.text('B-'+b.numero+'  /  Rev. '+b.revisione+'  /  '+dateIt(d.data_ordine),right,19,{align:'right'});pdf.text(conferma?'Copia cliente - ordine da verificare':'Collaudo - non inoltrare',left,19);pdf.setTextColor(28,44,65);y=36
 }
 function textField(label:string,value:string){
   if(!value.trim())return
   pdf.setFontSize(9);pdf.setFont('helvetica','bold');ensure(12);pdf.text(label,left,y);y+=5;pdf.setFont('helvetica','normal')
   const lines=pdf.splitTextToSize(value,182) as string[]
   for(const line of lines){ensure(5);pdf.text(line,left,y);y+=5}
   y+=2
 }
 function tableHead(){pdf.setFillColor(231,239,250);pdf.rect(left,y,182,8,'F');pdf.setFontSize(8);pdf.setFont('helvetica','bold');pdf.text('Articolo / condizione',left+2,y+5);pdf.text('Q.tà',113,y+5,{align:'right'});pdf.text('Listino',138,y+5,{align:'right'});pdf.text('Netto',164,y+5,{align:'right'});pdf.text('Importo',right-2,y+5,{align:'right'});y+=8}
 header();textField('Mandante',mandante);textField('Cliente',c.cliente.codice+' - '+c.cliente.nome);textField('Indirizzo', [c.cliente.indirizzo,c.cliente.cap,c.cliente.citta,c.cliente.provincia].filter(Boolean).join(' '));textField('Pagamento',c.cliente.pagamento);textField('Listino',String(d.anno_listino));textField('Riferimento',d.riferimento);textField('Tipo ordine',d.tipo_ordine);textField('Consegna',d.consegna);textField('Destinatario',d.destinatario);textField('Destinazione',d.indirizzo_destinazione)
 ensure(15);tableHead()
 for(const [i,r] of c.righe.entries()){
   pdf.setFontSize(8.5);pdf.setFont('helvetica','normal')
   const lines=pdf.splitTextToSize(r.codice+' - '+r.descrizione+'\n'+priceSource(r.fonte)+' / '+r.sconto+(r.sotto_minima?' / MINIMO '+r.minima+' '+r.um:''),87) as string[]
   // Render unusually long descriptions in chunks, preserving numeric values on first chunk.
   let start=0
   while(start<lines.length){
     if(ensure(15))tableHead()
     const count=Math.min(lines.length-start,Math.max(1,Math.floor((277-y-4)/4.2))),height=Math.max(11,count*4.2+4)
     if(i%2===0){pdf.setFillColor(247,249,252);pdf.rect(left,y,182,height,'F')}
     pdf.setFont('helvetica','normal');pdf.setFontSize(8.5);pdf.text(lines.slice(start,start+count),left+2,y+5,{lineHeightFactor:1.15})
     if(start===0){pdf.text(String(r.quantita)+' '+r.um,113,y+5,{align:'right'});pdf.text(money(r.listino,3),138,y+5,{align:'right'});pdf.text(money(r.netto,3),164,y+5,{align:'right'});pdf.setFont('helvetica','bold');pdf.text(money(r.importo),right-2,y+5,{align:'right'})}
     y+=height;start+=count
   }
 }
 y+=6;if(!conferma)textField('Note ordine',d.note);ensure(30);pdf.setFillColor(239,244,251);pdf.rect(104,y,92,27,'F');pdf.setFontSize(10);pdf.setFont('helvetica','normal');pdf.text('Somma righe',108,y+6);pdf.text(money(c.lordo),192,y+6,{align:'right'});pdf.text('Sconto testata',108,y+13);pdf.text(c.sconto_testata+'%',192,y+13,{align:'right'});pdf.setFont('helvetica','bold');pdf.setFontSize(12);pdf.text('Imponibile',108,y+22);pdf.text(money(c.imponibile),192,y+22,{align:'right'});y+=31
 if(!c.minime_rispettate){ensure(10);pdf.setTextColor(155,40,30);pdf.setFontSize(9);pdf.text('Quantità minime non rispettate - bozza non pronta all’inoltro.',left,y)}
 for(let i=1;i<=pdf.getNumberOfPages();i++){pdf.setPage(i);pdf.setTextColor(90,105,125);pdf.setFont('helvetica','normal');pdf.setFontSize(8);pdf.text(conferma?'In attesa di accettazione della mandante - B-'+b.numero+' / Rev. '+b.revisione:'COLLAUDO - non valido come ordine definitivo',left,288);pdf.text(i+' / '+pdf.getNumberOfPages(),right,288,{align:'right'})}
 return pdf
}

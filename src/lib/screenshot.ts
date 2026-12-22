import {MAX_IMMAGINE} from './segnalazioni'

// Solo il contenuto visibile dell'app. L'immagine resta nel browser fino all'invio.
function comprimi(source:HTMLCanvasElement|ImageBitmap){
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
 if(!ctx||source.width<1||source.height<1)throw Error('Immagine non leggibile.')
 for(let scala=Math.min(1,1600/source.width,1600/source.height);scala>0.02;scala*=0.75){
  canvas.width=Math.max(1,Math.round(source.width*scala))
  canvas.height=Math.max(1,Math.round(source.height*scala))
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(source,0,0,canvas.width,canvas.height)
  for(const quality of [.91,.76,.58]){
   const data=canvas.toDataURL('image/webp',quality)
   if(data.startsWith('data:image/')&&data.split(',')[1].length<=MAX_IMMAGINE*4/3)return data
  }
 }
 throw Error('Occorre un’immagine più piccola.')
}
export async function daFile(file:File){
 if(!['image/jpeg','image/webp','image/png'].includes(file.type)||file.size>12*1024*1024)
  throw Error('Scegli un’immagine JPG, PNG o WebP fino a 12 MB.')
 const bitmap=await createImageBitmap(file)
 try{return comprimi(bitmap)}finally{bitmap.close()}
}
export async function cattura(){
 const {default:render}=await import('html2canvas-pro')
 const width=window.innerWidth,height=window.innerHeight
 const canvas=await render(document.body,{
  width,height,x:window.scrollX,y:window.scrollY,scale:Math.min(1.5,1600/Math.max(width,height)),
  logging:false,backgroundColor:'#f6f9fc',imageTimeout:3500,
  // I dialoghi sono centrati tramite translate. Nella copia fissiamo il bordo
  // della finestra per evitare che la libreria ritagli la metà destra e inferiore.
  onclone:doc=>{
   for(const dialog of doc.querySelectorAll<HTMLElement>('[data-slot="dialog-content"]')){
    Object.assign(dialog.style,{animation:'none',transform:'none',translate:'none',opacity:'1',scale:'none'})
    dialog.style.left=Math.max(0,(width-dialog.offsetWidth)/2)+'px'
    dialog.style.top=Math.max(0,(height-dialog.offsetHeight)/2)+'px'
   }
  },
  ignoreElements:el=>el.matches('[data-segnala], [data-html2canvas-ignore], iframe, input[type="password"], input[type="file"], [data-privato]')
 })
 return comprimi(canvas)
}

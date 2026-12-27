import {useEffect} from 'react'
import './suggerimenti.css'

// Un solo tooltip anche nelle tabelle lunghe e nelle finestre aperte in un portale.
// data-tooltip personalizza il testo. Per le icone semplici basta aria-label.
export function Suggerimenti(){
 useEffect(()=>{
  const tip=document.createElement('div')
  tip.id='ap-suggerimento'
  tip.setAttribute('role','tooltip')
  tip.setAttribute('data-html2canvas-ignore','true')
  let current:HTMLElement|null=null
  let timer:number|undefined
  const observer=new ResizeObserver(()=>{if(!current?.getClientRects().length)hide()})
  function hide(){
   window.clearTimeout(timer)
   observer.disconnect()
   if(current?.getAttribute('aria-describedby')===tip.id)current.removeAttribute('aria-describedby')
   current=null
   tip.remove()
  }
  function show(el:HTMLElement){
   if(current!==el||!el.getClientRects().length)return hide()
   const label=el.getAttribute('aria-label')
   const text=el.dataset.tooltip||label||el.innerText.trim()
   if(!text)return hide()
   tip.textContent=text
   document.body.append(tip)
   if(text!==label&&!el.hasAttribute('aria-describedby'))el.setAttribute('aria-describedby',tip.id)
   const r=el.getBoundingClientRect(),width=document.documentElement.clientWidth
   const x=Math.min(width-tip.offsetWidth-8,r.left+(r.width-tip.offsetWidth)/2)
   const y=r.top-tip.offsetHeight-8
   tip.style.left=Math.max(8,x)+'px'
   tip.style.top=Math.max(8,y>=8?y:Math.min(r.bottom+8,innerHeight-tip.offsetHeight-8))+'px'
   observer.observe(el)
  }
  function enter(event:PointerEvent|FocusEvent){
   const pointer='pointerType' in event
   if(pointer&&(event.pointerType==='touch'||event.buttons))return
   if(!(event.target instanceof Element))return
   const el=event.target.closest<HTMLElement>('[data-tooltip],button,a[href]')
   if(!el||el===current||el.hasAttribute('title'))return
   if(!el.hasAttribute('data-tooltip')&&!el.querySelector('svg.lucide'))return
   if(!pointer&&!el.matches(':focus-visible'))return
   hide()
   current=el
   timer=window.setTimeout(()=>show(el),pointer?270:80)
  }
  function leave(event:PointerEvent|FocusEvent){
   if(current&&event.target instanceof Node&&current.contains(event.target)&&
     !(event.relatedTarget instanceof Node&&current.contains(event.relatedTarget)))hide()
  }
  const controller=new AbortController()
  const opts={capture:true,signal:controller.signal}
  document.addEventListener('pointerover',enter,opts)
  document.addEventListener('pointerout',leave,opts)
  document.addEventListener('focusin',enter,opts)
  document.addEventListener('focusout',leave,opts)
  for(const name of ['scroll','resize','blur','pointerdown','click'])window.addEventListener(name,hide,{...opts,capture:name!=='blur'})
  window.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&tip.isConnected){e.preventDefault();e.stopPropagation()}
   hide()
  },opts)
  return ()=>{controller.abort();hide()}
 },[])
 return null
}

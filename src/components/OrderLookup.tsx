import {useEffect,useId,useRef,useState,type RefObject} from 'react'
import {Search,ChevronRight} from 'lucide-react'

export type LookupItem={id:string;code:string;name:string;detail?:string;descrizioneFamiglia?:string|null}
type Props={label:string;placeholder:string;search:(q:string,offset:number)=>Promise<{items:LookupItem[];more:boolean}>;select:(item:LookupItem)=>void;inputRef:RefObject<HTMLInputElement|null>;disabled?:boolean;selected?:string;exactCode?:boolean}

// Exact code wins on Enter. Partial matches require an explicit choice.
export default function OrderLookup({label,placeholder,search,select,inputRef,disabled,selected,exactCode=true}:Props){
 const [query,setQuery]=useState(''),[results,setResults]=useState<LookupItem[]>([]),[open,setOpen]=useState(false),[active,setActive]=useState(-1),[loading,setLoading]=useState(false),[error,setError]=useState('')
 const [more,setMore]=useState(false)
 const sequence=useRef(0),lastSearch=useRef(search),debounce=useRef<number|undefined>(undefined)
 const inputId=useId(),listId=useId()
 useEffect(()=>{lastSearch.current=search},[search])
 useEffect(()=>()=>{sequence.current++;window.clearTimeout(debounce.current)},[disabled])
 function choose(item:LookupItem){window.clearTimeout(debounce.current);sequence.current++;setOpen(false);setLoading(false);setQuery('');setResults([]);setActive(-1);setError('');select(item)}
 async function lookup(enter=false,append=false){
   window.clearTimeout(debounce.current);const seq=++sequence.current
   if(!append)inputRef.current?.scrollIntoView({block:'center'})
   setOpen(true);setLoading(true);setError('');if(!append){setResults([]);setActive(-1)}
   try{const {items,more}=await lastSearch.current(query.trim(),append?results.length:0);if(seq!==sequence.current)return
     setMore(more)
     const exact=items.filter(r=>exactCode&&r.code.toLowerCase()===query.trim().toLowerCase())
     if(enter&&exact.length===1){choose(exact[0]);return}
     setResults(append?[...results,...items]:items)
   }catch(e){if(seq===sequence.current)setError(e instanceof Error?e.message:'Ricerca non disponibile')}
   finally{if(seq===sequence.current)setLoading(false)}
 }
 useEffect(()=>{
   if(!query.trim()||disabled)return
   const timer=window.setTimeout(()=>{if(!inputRef.current||document.activeElement!==inputRef.current)return;const seq=++sequence.current;setOpen(true);setLoading(true);setError('');setResults([]);setActive(-1);void lastSearch.current(query.trim(),0).then(({items,more})=>{if(seq===sequence.current){setResults(items);setMore(more)}}).catch(e=>{if(seq===sequence.current)setError(e instanceof Error?e.message:'Ricerca non disponibile')}).finally(()=>{if(seq===sequence.current)setLoading(false)})},300);debounce.current=timer
   return()=>window.clearTimeout(timer)
 },[query,disabled,inputRef])
 return <div className="ap-lookup" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)){window.clearTimeout(debounce.current);sequence.current++;setOpen(false);setLoading(false);setQuery('')}}}>
   <div className="ap-label"><label htmlFor={inputId}>{label}</label><div className="ap-input-group"><input id={inputId} ref={inputRef} aria-label={label} aria-expanded={open} role="combobox" aria-autocomplete="list" aria-controls={open?listId:undefined} aria-activedescendant={open&&active>=0?listId+'-'+active:undefined} autoComplete="off" disabled={disabled} maxLength={100} value={query} placeholder={selected||placeholder} onChange={e=>{sequence.current++;setQuery(e.target.value);setResults([]);setActive(-1);setError('');setOpen(false);setLoading(false)}} onKeyDown={e=>{
     if(e.nativeEvent.isComposing||e.altKey||e.metaKey||e.ctrlKey||(e.shiftKey&&e.key==='F2'))return
     if(e.key==='Escape'&&(open||query)){e.preventDefault();e.stopPropagation();window.clearTimeout(debounce.current);sequence.current++;setOpen(false);setLoading(false)}
     else if(e.key==='ArrowDown'||e.key==='ArrowUp'){if(open&&results.length){e.preventDefault();if(e.key==='ArrowDown'&&active===results.length-1&&more&&!loading){void lookup(false,true);return}const next=Math.max(0,Math.min(results.length-1,active+(e.key==='ArrowDown'?1:-1)));setActive(next);document.getElementById(listId+'-'+next)?.scrollIntoView({block:'nearest'})}}
     else if(e.key==='Enter'||e.key==='F2'||e.key==='F3'){e.preventDefault();e.stopPropagation();if(e.repeat)return;const exact=results.filter(r=>exactCode&&r.code.toLowerCase()===query.trim().toLowerCase());if(e.key==='Enter'&&open&&active>=0&&results[active])choose(results[active]);else if(e.key==='Enter'&&open&&exact.length===1)choose(exact[0]);else void lookup(e.key==='Enter')}
   }}/><button type="button" className="ap-icon-btn" data-f2="lookup" aria-label={`Cerca: ${label} (F2)`} title="Ricerca (F2)" disabled={disabled} onClick={()=>{inputRef.current?.focus();void lookup()}}><Search size={17}/><kbd>F2</kbd></button></div></div>
   {selected&&<small className="ap-selected-client">Selezionato: {selected}</small>}
   {open&&<div id={listId} className="ap-results" role="listbox" aria-label="Risultati ricerca">
    {loading&&!results.length?<div className="ap-empty">Ricerca in corso…</div>:error?<div className="ap-error">{error}</div>:!results.length?<div className="ap-empty">Nessun risultato. Prova con un testo più breve.</div>:results.map((r,i)=><button id={listId+'-'+i} type="button" role="option" tabIndex={-1} aria-selected={i===active} key={r.id} className={'ap-result '+(i===active?'active':'')} onMouseDown={e=>e.preventDefault()} onClick={()=>choose(r)}><span><strong>{r.code}</strong> · {r.name}{r.detail&&<small>{r.detail}</small>}</span><ChevronRight size={16}/></button>)}
   {more&&!!results.length&&!error&&<button type="button" className="ap-secondary w-full" disabled={loading} onMouseDown={e=>e.preventDefault()} onClick={()=>{inputRef.current?.focus();void lookup(false,true)}}>{loading?'Caricamento…':'Mostra altri risultati'}</button>}
   </div>}
 </div>
}

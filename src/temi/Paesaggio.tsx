import {memo, useId} from 'react'
import type {Stagione,Tema} from '../lib/aspetto'
import './paesaggio.css'

const tinte = {
 inverno: ['#294d78','#ffcebf','#f8fbff','#9baac9','#577096','#334f75','#9cbadc','#dbe7fd','#274870','#132e4c','#fff2d6'],
 primavera: ['#71adbe','#ffe4cc','#fff7f1','#b2b5bd','#637f8e','#407768','#75b7bc','#b4d57d','#296256','#173f45','#fff7df'],
 estate: ['#1894c1','#ffeab8','#ffefcc','#80a7af','#41778a','#167675','#21aab5','#9cac4a','#095e62','#043c51','#ffed97'],
 autunno: ['#ae6572','#ffcf80','#ffdda8','#c07d6c','#895969','#763f44','#aa7272','#eda648','#a64729','#472238','#ffecad']
} as const
const numeri=(n:number)=>Array.from({length:n},(_,i)=>i)
const r=(i:number)=>Math.abs((Math.sin(i*107.52+9.26)*41927.456)%1)

function Archi({id,mini}:{id:string;mini:boolean}){
 return <>
  <defs>
   <linearGradient id={id+'base'} x2="95%" y2="35%">
    <stop stopColor="#0d0a11"/><stop offset=".48" stopColor="#301120"/><stop offset=".78" stopColor="#701b41"/><stop offset="1" stopColor="#240f20"/>
   </linearGradient>
   <linearGradient id={id+'linea'} x2="98%" y2="15%">
    <stop stopColor="#a92b61" stopOpacity=".1"/><stop offset=".47" stopColor="#fc98bd"/><stop offset=".78" stopColor="#ffbdd9"/><stop offset="1" stopColor="#d4437e"/>
   </linearGradient>
   <radialGradient id={id+'luce'}><stop stopColor="#f879aa" stopOpacity=".46"/><stop offset="1" stopColor="#f566a0" stopOpacity="0"/></radialGradient>
  </defs>
  <rect width="1200" height="260" fill={'url(#'+id+'base)'}/>
  <ellipse cx="876" cy="174" rx="342" ry="176" fill={'url(#'+id+'luce)'}/>
  <g fill="none" stroke={'url(#'+id+'linea)'}>
   {numeri(mini?14:38).map(i=><path key={i} opacity={.13+.2*r(i)} strokeWidth=".85"
     d={'M 180 '+(186+4*i)+' C 510 '+(415-3*i)+' 790 '+(-350+8*i)+' 1270 '+(89+7*i)}/>)}
   {numeri(3).map(i=><g key={i} transform={'translate(0 '+(i*15)+')'}>
    <ellipse cx="864" cy="320" rx="402" ry="290" strokeWidth="2" opacity=".8"/>
    {!mini&&<ellipse className="at-scorrimento" style={{animationDelay:-i*3+'s'}} cx="864" cy="320" rx="402" ry="290"
      stroke="#fff4fa" strokeWidth="2.8" strokeLinecap="round" strokeDasharray="64 2180"/>}
   </g>)}
   {numeri(mini?14:38).map(i=><path key={i} opacity={.15+i*.009} strokeWidth=".9" d={'M 420 '+(368-2*i)+' Q 800 '+(100-3*i)+' 1220 '+(290-8*i)}/>)}
  </g>
  <path d="M470 260 Q711 216 863 176 Q1082 110 1200 15 V260Z" fill="#210d1c" opacity=".22"/>
  {numeri(26).map(i=><circle key={i} cx={350+r(i+3)*850} cy={8+r(i)*240} r={.7+r(i+7)} fill="#ffbdda" opacity={.23+r(i)*.45}/>)}
 </>
}

function Rami({id,t}:{id:string;t:Stagione}) {
 const fiore=t==='primavera'
 return <g>
  <path fill="none" stroke={fiore?'#603c44':'#492139'} strokeWidth="5" strokeLinecap="round" d="M1210 2 Q1150 62 1040 46 M1146 37 Q1100 34 1062 14 M1174 22 Q1156 74 1116 92"/>
  {numeri(54).map(i=>{
   const a=i/54, x=1030+a*180+r(i)*16, y=(i%3===0?32:47)+Math.sin(a*4)*12+r(i+6)*29-a*43
   return <use key={i} href={'#'+id+(fiore?'fiore':'foglia')} transform={'translate('+x+' '+y+') rotate('+(i*32)+') scale('+(.48+r(i+18)*.69)+')'}
     fill={(fiore?['#ffadd2','#ffe0e9','#fff6eb']:['#ec5a1c','#ffab32','#b33724'])[i%3]}/>
  })}
 </g>
}

function Montagne({id,t,mini}:{id:string;t:Stagione;mini:boolean}){
 const [cielo,alba,luce,roccia,ombra,colle,acqua,prato,bosco,scuro,sole]=tinte[t]
 const neve=t==='inverno',estate=t==='estate',fiori=t==='primavera'
 const soleX=682
 return <>
  <defs>
   <linearGradient id={id+'sky'} x2="0" y2="100%"><stop stopColor={cielo}/><stop offset=".68" stopColor={alba}/></linearGradient>
   <linearGradient id={id+'lake'} x2="0" y2="100%"><stop stopColor={alba}/><stop offset=".58" stopColor={acqua}/><stop offset="1" stopColor={bosco}/></linearGradient>
   <radialGradient id={id+'aura'}><stop stopColor={sole} stopOpacity=".95"/><stop offset="1" stopColor={sole} stopOpacity="0"/></radialGradient>
   <g id={id+'pino'}>
    <path d="M0 -50 L-7 -32 L-4 -34 L-10 -22 L-5 -24 L-13 -10 L-8 -13 L-16 -2 L-1 -5 L-1 0 H1 V-5 L14 -3 L8 -13 L12 -11 L5 -24 L9 -22 L4 -35 L7 -32Z"/>
    {neve&&<path d="M0 -49 L-6 -33 L-1 -37 V-42 L5 -35 Z M-6 -28 L-10 -22 L-1 -27 L-4 -28Z M6 -20 L12 -11 L2 -15Z" fill="#dfedf9" opacity=".88"/>}
   </g>
   <g id={id+'foglia'}><path d="M0 10 -2 5 -10 4 -8 1 -12 -3 -5 -3 -6 -8 -2 -6 0 -13 3 -6 6 -8 5 -3 12 -3 8 1 11 4 2 5Z"/><path d="M0 -7V10M-6 0 0 4 6 0" fill="none" stroke="#812916" strokeWidth=".8"/></g>
   <g id={id+'fiore'}>{numeri(5).map(i=><ellipse key={i} cx="0" cy="-5" rx="4" ry="5.6" transform={'rotate('+(72*i)+')'}/>)}<circle r="2" fill="#dc7a72"/></g>
   <g id={id+'fiocco'} stroke="#fff" strokeWidth="1.3" strokeLinecap="round" fill="none">{numeri(6).map(i=><path key={i} transform={'rotate('+(i*60)+')'} d="M0 0V-8 M-2.5 -6 -0 -4 2.5 -6"/>)}</g>
   <path id={id+'nuvola'} d="M0 0 Q11 -8 35 -7 Q48 -21 70 -15 Q85 -32 123 -22 Q139 -18 144 -8 Q175 -10 206 0Z" fill="#fffdf3"/>
   <g id={id+'casa'}><path fill={luce} d="M0 0V-11 L8 -18 15 -11 V0Z"/><path fill={ombra} d="M15 -11 H29V0H15Z"/><path fill={neve?'#fff':'#9a4933'} d="M-2 -10 7 -19 20 -19 31 -10 15 -10 7 -16Z"/><path d="M5 0V-7H9V0 M18 -8H21V-4H18 M24 -8H27V-4H24" fill={neve?'#faac45':scuro}/></g>
  </defs>
  <rect width="1200" height="260" fill={'url(#'+id+'sky)'}/>
  <circle cx={soleX} cy="91" r="127" fill={'url(#'+id+'aura)'} opacity=".65"/>
  <circle cx={soleX} cy="91" r={estate?39:31} fill={sole}/>
  {neve&&numeri(40).map(i=><circle key={i} cx={1200*r(i)} cy={105*r(i+2)} r=".95" fill="#fff" opacity=".76"/>)}
  <g className={estate?'at-nuvole':undefined} opacity={neve?.19:.52}>
   <use href={'#'+id+'nuvola'} transform="translate(486 74) scale(.8 .46)"/>
   <use href={'#'+id+'nuvola'} transform="translate(918 56) scale(.86 .69)"/>
   <use href={'#'+id+'nuvola'} transform="translate(696 106) scale(.56 .29)"/>
  </g>
  <path fill={roccia} opacity=".68" d="M0 98 390 120 469 60 510 99 555 78 620 125 655 147 708 124 724 128 770 85 842 128 942 60 979 104 1036 67 1109 125 1200 76V206H0Z"/>
  <path fill={ombra} d="M0 115 251 91 339 120 429 70 477 106 538 96 610 144 697 164 746 130 778 111 796 85 805 51 814 48 825 92 841 79 852 37 859 39 868 16 881 20 889 64 901 71 913 47 921 47 931 101 952 90 983 128 1007 115 1043 81 1105 124 1200 65V214H0Z"/>
  <path fill={neve?'#c3d8ed':roccia} d="M367 132 429 70 417 98 452 114 468 144 536 97 527 112 561 123 586 156 664 177 620 176Z M664 185 778 111 796 85 805 51 814 48 809 93 786 136 820 114 841 79 852 37 859 39 868 16 875 18 869 90 889 64 858 124 892 102 913 47 921 47 915 89 902 119 952 90 939 111 900 142 881 177 792 185Z M972 153 1043 81 1035 98 1051 115 1045 131Z"/>
  <path fill={luce} opacity={neve?1:.82} d="M778 111 796 85 805 51 814 48 810 60 804 67 798 99 792 92Z M794 138 838 84 852 37 859 39 868 16 881 20 874 32 868 29 859 57 854 50 843 96 834 91 815 129 820 112Z M878 117 901 71 913 47 921 47 915 55 905 87 902 78Z M913 126 952 90 941 108 939 103Z"/>
  {neve && <path fill={luce} opacity=".87" d="M692 169 757 134 806 103 784 140 827 118 842 95 833 141 817 154 850 141 907 111 926 118 969 109 945 137 857 172Z"/>}
  <path fill={colle} d="M0 118 Q177 79 328 122 T580 155 Q718 196 839 159 Q1012 117 1068 130 L1200 104V228H0Z"/>
  <path fill={prato} d="M0 141 Q221 127 382 157 T644 184 Q707 196 811 167 T973 155 Q1092 167 1200 133V238H0Z"/>
  <path fill={bosco} opacity=".58" d="M0 170 Q325 137 531 179 Q640 203 793 177 L864 166 Q920 151 1004 178 L1168 140 1200 151 V226H0Z"/>
  {!mini && numeri(102).map(i=><use key={i} href={'#'+id+'pino'} fill={bosco} transform={'translate('+(430+i*7.9)+' '+(188+Math.cos(i*.13)*10+r(i)*6)+') scale('+(.16+r(i)*.32)+')'}/>)}
  <path fill={prato} d="M0 193 Q312 161 510 196 Q614 214 753 192 T962 177 Q1072 187 1200 157 V230H0Z"/>
  <g transform="translate(852 186)">
    <path fill={luce} d="M-7 0V-34H6V-18L23 -9V0Z"/>
    <path fill={ombra} d="M0 0V-34H7V-11H26V0Z"/>
    <path fill={scuro} d="M-9 -34 0 -59 9 -34Z M-5 -24V-30 H-2V-24Z"/>
    <path fill={neve?'#fcfeff':'#8c382c'} d="M5 -20 20 -19 30 -9 6 -9Z"/>
    <path d="M0 -54V-64 M-3 -61H3" stroke={scuro}/>
  </g>
  {numeri(9).map(i=><use key={i} href={'#'+id+'casa'} transform={'translate('+(772+i*18)+' '+(192-7*Math.sin(i/4)+r(i)*6)+') scale('+(.52+r(i)*.37)+')'}/>)}
  <path fill={'url(#'+id+'lake)'} d="M0 210 Q640 206 766 195 Q930 187 1200 191 V260H0Z"/>
  <g className={estate?'at-riflessi':undefined}>
   {numeri(mini?10:43).map(i=><rect key={i} x={558+r(i)*433} y={199+r(i+5)*57} width={6+r(i+9)*57} height={.45+r(i+6)} fill={i%3?luce:scuro} opacity={.14+r(i+4)*.43} rx="1"/>)}
   {numeri(12).map(i=><path key={i} d={'M'+(651+r(i)*25)+' '+(207+4*i)+' h'+(14+r(i+1)*35)} stroke={sole} strokeWidth="1.8" opacity=".74"/>)}
  </g>
  <path fill={bosco} d="M0 181 Q320 117 542 204 L647 219 517 227 613 260H0Z M914 211Q1049 183 1200 165V232Z"/>
  <path fill={scuro} d="M0 191 495 216 734 260H0Z M844 260 Q972 223 1040 225 L1130 212 1200 185 V260Z"/>
  {numeri(mini?12:38).map(i=>{
    const v=i/(mini?11:37)
    const x=i%2===0?260+v*310:967+v*242, y=i%2===0?220+v*26:241-v*33
    return <use key={i} href={'#'+id+'pino'} transform={'translate('+x+' '+y+') scale('+((.3+1.9*(i%2?v:1-v)*r(i+8)))+')'} fill={i%3?scuro:bosco}/>
  })}
  {(fiori||t==='autunno')&&<Rami id={id} t={t}/>}
  {estate&&<g stroke={scuro} strokeLinecap="round" strokeWidth="2" fill="none"><path d="M690 36q7 0 10 5q2 -6 10 -8 M735 48q8 -1 11 4q1 -5 9 -8 M722 23q4 0 6 3q2 -4 7 -6"/></g>}
  {!mini&&!estate&&numeri(neve?60:17).map(i=>{
   const x=300+r(i+12)*940, k=.36+r(i+3)*.65
   return <g key={i} transform={'translate('+x+' 0)'}>
    <g className={neve?'at-neve':'at-vento'} style={{animationDuration:(neve?12:13)+r(i+5)*12+'s',animationDelay:(-36*r(i+48))+'s'}}>
     <g transform={'scale('+k+') rotate('+i*23+')'} opacity={.6+r(i+4)*.4}>
      {neve?(i%4?<circle r={1.6+r(i)*2.1} fill="#fff"/>:<use href={'#'+id+'fiocco'}/>)
       :fiori?<path d="M0 8Q-12 0 -6 -7L0 -5 4 -8Q11 -1 0 8" fill={i%2?'#fbb2cb':'#fff3f6'}/>
       :<use href={'#'+id+'foglia'} fill={i%2?'#ff8b23':'#c53c1e'}/>}
     </g>
    </g>
   </g>
  })}
 </>
}

export const Paesaggio=memo(function Paesaggio({tema,animato=false,mini=false}:{tema:Tema;animato?:boolean;mini?:boolean}){
 const id='paese'+useId().replace(/[^a-z0-9]/gi,'')
 return <svg viewBox="0 0 1200 260" role="presentation" aria-hidden="true" focusable="false"
   className={'at-scena'+(animato&&!mini?' at-animata':'')+(mini?' at-mini':'')} preserveAspectRatio="xMaxYMid slice">
   {tema==='agenda'?<Archi id={id} mini={mini}/>:<Montagne id={id} t={tema} mini={mini}/>}
 </svg>
})

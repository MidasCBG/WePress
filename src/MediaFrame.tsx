import React,{useRef} from 'react';
import type {ArticleImagePosition} from './lib/articleImagePositions';

export type MediaFocus={key:string;title:string;position:ArticleImagePosition};
const handles=[
 ['nw','왼쪽 위',-1,-1],['n','위',0,-1],['ne','오른쪽 위',1,-1],
 ['e','오른쪽',1,0],['se','오른쪽 아래',1,1],['s','아래',0,1],
 ['sw','왼쪽 아래',-1,1],['w','왼쪽',-1,0]
] as const;
export const clampWidth=(n:number)=>Math.min(100,Math.max(25,Math.round(n)));
type Session={base:number;id:number;x:number;y:number;width:number;height:number;next:number;scrollX:number;scrollY:number};
export function MediaFrame({src,title,width,row,offsetPct,printMode,maxHeight,active,focus,commit,preview}:{
 src:string;title:string;width:number;row:boolean;offsetPct:number;printMode:boolean;maxHeight:string|number;
 active:boolean;focus?:()=>void;commit?:(width:number)=>void;preview:(width?:number)=>void
}){
 const box=useRef<HTMLDivElement>(null);
 const drag=useRef<Session|null>(null);
 const cancel=()=>{drag.current=null;preview();};
 // Keep the hit targets in screen pixels even inside the scaled A4/A3 preview.
 React.useLayoutEffect(()=>{
   const el=box.current;
   if(!el||!commit){
     if(drag.current)cancel();
     return;
   }
   const measure=()=>{
     const rect=el.getBoundingClientRect();
     if(!rect.width||!el.offsetWidth)return;
     el.style.setProperty('--wp-inverse',String(el.offsetWidth/rect.width));
     el.style.setProperty('--wp-inset-x',Math.max(2,Math.min(6,(rect.width-46)/2))+'px');
     el.style.setProperty('--wp-inset-y',Math.max(2,Math.min(6,(rect.height-46)/2))+'px');
     el.dataset.small=rect.width<50||rect.height<50?'true':'false';
   };
   measure();
   const observer=new ResizeObserver(measure);
   observer.observe(el);
   const sheet=el.closest('.wp-proof-page');
   if(sheet)observer.observe(sheet);
   window.addEventListener('resize',measure);
   return ()=>{observer.disconnect();window.removeEventListener('resize',measure);};
 },[!!commit]);
 const scrollDelta=()=>{
   const scroller=box.current?.closest('.wp-sheet-scroll');
   const tile=box.current?.closest('.wp-live-tile');
   return {scrollX:window.scrollX+(scroller?.scrollLeft??0)+(tile?.scrollLeft??0),
           scrollY:window.scrollY+(scroller?.scrollTop??0)+(tile?.scrollTop??0)};
 };
 return <div className={'wp-media-frame'+(commit?' can-resize':'')+(active?' is-selected':'')} ref={box}
    style={{width:row?width+'%':'100%',marginLeft:row?(100-width)*offsetPct/100+'%':0}}
    title={commit?'안쪽을 끌어 위치 이동 · 방향키로 이동 · 테두리 점으로 크기 조절':undefined}
    tabIndex={commit?0:undefined} onFocus={focus} onClick={focus}
    onPointerDown={focus} aria-label={commit?title+' 선택':undefined}>
    <img src={src} alt={title} draggable={false} className={printMode?'wepress-print-photo':''}
      style={{display:'block',width:'100%',height:'auto',objectFit:'contain',maxHeight,margin:0}}/>
    {commit&&active&&<output aria-label="현재 이미지 너비" className="wp-width-note">{width}%</output>}
    {commit&&handles.map(([name,label,h,v])=><button key={name} type="button" draggable={false}
      className={'wp-scale wp-scale-'+name} role="slider" aria-label={title+' '+label+' 크기 조절 손잡이'}
      aria-valuemin={25} aria-valuemax={100} aria-valuenow={width} aria-valuetext={width+'%'}
      title={label+' 손잡이 · 끌거나 방향키로 크기 조절'}
      style={{left:'calc('+(h+1)*50+'% - '+h+' * var(--wp-inset-x,0px) * var(--wp-inverse,1))',
             top:'calc('+(v+1)*50+'% - '+v+' * var(--wp-inset-y,0px) * var(--wp-inverse,1))',cursor:name+'-resize'}}
      onDragStart={e=>{e.stopPropagation();e.preventDefault();}}
      onKeyDown={e=>{
        if(!['ArrowUp','ArrowRight','ArrowDown','ArrowLeft','Home','End'].includes(e.key))return;
        e.preventDefault();e.stopPropagation();
        const next=e.key==='Home'?25:e.key==='End'?100:clampWidth(width+(['ArrowUp','ArrowRight'].includes(e.key)?1:-1)*(e.shiftKey?5:1));
        if(next!==width)commit(next);
      }}
      onPointerDown={e=>{
        if(!e.isPrimary||e.button!==0||drag.current)return;
        e.preventDefault();e.stopPropagation();focus?.();
        const rect=box.current!.getBoundingClientRect();
        if(!rect.width||!rect.height)return;
        drag.current={...scrollDelta(),base:width,id:e.pointerId,x:e.clientX,y:e.clientY,width:rect.width/width,height:rect.height/width,next:width};
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e=>{
        const d=drag.current;if(!d||d.id!==e.pointerId)return;
        const {scrollX,scrollY}=scrollDelta();
        const dx=h*(e.clientX-d.x+scrollX-d.scrollX)*(row?2:1)/Math.max(.01,d.width);
        const dy=v*(e.clientY-d.y+scrollY-d.scrollY)/Math.max(.01,d.height);
        d.next=clampWidth(d.base+(Math.abs(dx)>Math.abs(dy)?dx:dy));
        if(d.next!==width)preview(d.next);
      }}
      onPointerUp={e=>{
        const d=drag.current;if(!d||d.id!==e.pointerId)return;
        cancel();if(d.next!==d.base&&box.current?.isConnected)commit(d.next);
      }}
      onPointerCancel={cancel} onLostPointerCapture={()=>{if(drag.current)cancel();}}
    />)}
  </div>
}
export function MediaOptions({item,paragraphCount,change,disabled,children}:{
  item:MediaFocus;paragraphCount:number;change:(next:ArticleImagePosition)=>void;disabled:boolean;children?:React.ReactNode
}){
 const p=item.position;
 return <fieldset disabled={disabled} className="wp-media-options" aria-label="사진과 그래프 서식">
   <strong title={item.title}>{item.title}</strong>
   <span role="group" aria-label="글 배치" className="wp-flow-icons">
     {(['WRAP','ROW'] as const).map(flow=>{
       const wrap=flow==='WRAP';
       const label=wrap?'어울림':'자리 차지';
       const help=wrap?'그림을 왼쪽이나 오른쪽에 놓고 빈 옆 공간으로 글을 흘립니다.':'그림 양옆을 비우고 위아래에만 글을 놓습니다.';
       return <button key={flow} type="button" aria-label={label} title={label+' · '+help}
         aria-pressed={p.flow===flow} onClick={()=>{
           if(p.flow===flow)return;
           // An attachment after the last paragraph has no following text to wrap.
           change(wrap&&p.afterParagraph>=paragraphCount?
             {...p,flow,afterParagraph:Math.max(0,paragraphCount-1),line:0}:{...p,flow});
         }}>
         <svg viewBox="0 0 26 22" width="26" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
           <path d="M2 2h22M2 20h22"/>
           {wrap&&<path d="M15 6h9m-9 5h9m-9 5h9"/>}
           <g transform={wrap?'translate(2,6)':'translate(8,6)'}>
             <rect width="10" height="10" rx="1.6" fill="currentColor" stroke="none"/>
             <circle cx="3" cy="3" r="1.1" fill="white" stroke="none"/>
             <path d="M1.5 8l2.2-2.2 1.5 1.4 2-2.7L9 8" stroke="white" strokeWidth="1.1"/>
           </g>
         </svg><span>{label}</span>
       </button>;
     })}
   </span>
   {children}
 </fieldset>
}

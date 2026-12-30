import React,{useRef} from 'react';
import type {ArticleImagePosition} from './lib/articleImagePositions';

export type MediaFocus={key:string;title:string;position:ArticleImagePosition};
const handles=[
 ['nw','왼쪽 위',-1,-1],['n','위',0,-1],['ne','오른쪽 위',1,-1],
 ['e','오른쪽',1,0],['se','오른쪽 아래',1,1],['s','아래',0,1],
 ['sw','왼쪽 아래',-1,1],['w','왼쪽',-1,0]
] as const;
export const clampWidth=(n:number)=>Math.min(100,Math.max(25,Math.round(n)));
type Session={base:number;id:number;x:number;y:number;width:number;height:number;next:number};
export function MediaFrame({src,title,width,row,printMode,maxHeight,active,focus,commit,preview}:{
 src:string;title:string;width:number;row:boolean;printMode:boolean;maxHeight:string|number;
 active:boolean;focus?:()=>void;commit?:(width:number)=>void;preview:(width?:number)=>void
}){
 const box=useRef<HTMLDivElement>(null);
 const drag=useRef<Session|null>(null);
 const cancel=()=>{drag.current=null;preview();};
 return <div className={'wp-media-frame'+(active?' is-selected':'')} ref={box}
    style={{width:row?width+'%':'100%',margin:row?'0 auto':0}}
    tabIndex={commit?0:undefined} onFocus={focus} onClick={focus}
    onPointerDown={focus} aria-label={commit?title+' 선택':undefined}>
    <img src={src} alt={title} draggable={false} className={printMode?'wepress-print-photo':''}
      style={{display:'block',width:'100%',height:'auto',objectFit:'contain',maxHeight,margin:0}}/>
    {commit&&handles.map(([name,label,h,v])=><button key={name} type="button" draggable={false}
      className={'wp-scale wp-scale-'+name} role="slider" aria-label={title+' '+label+' 크기 조절 손잡이'}
      aria-valuemin={25} aria-valuemax={100} aria-valuenow={width} aria-valuetext={width+'%'}
      title={label+' 손잡이 · 끌거나 방향키로 크기 조절'}
      style={{left:(h+1)*50+'%',top:(v+1)*50+'%',cursor:name+'-resize'}}
      onDragStart={e=>{e.stopPropagation();e.preventDefault();}}
      onKeyDown={e=>{
        if(!['ArrowUp','ArrowRight','ArrowDown','ArrowLeft','Home','End'].includes(e.key))return;
        e.preventDefault();e.stopPropagation();
        const next=e.key==='Home'?25:e.key==='End'?100:clampWidth(width+(['ArrowUp','ArrowRight'].includes(e.key)?1:-1)*(e.shiftKey?5:1));
        if(next!==width)commit(next);
      }}
      onPointerDown={e=>{
        if(!e.isPrimary||e.button!==0)return;
        e.preventDefault();e.stopPropagation();focus?.();
        const rect=box.current!.getBoundingClientRect();
        drag.current={base:width,id:e.pointerId,x:e.clientX,y:e.clientY,width:rect.width/width,height:rect.height/width,next:width};
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e=>{
        const d=drag.current;if(!d||d.id!==e.pointerId)return;
        const dx=h*(e.clientX-d.x)*(row?2:1)/Math.max(.01,d.width);
        const dy=v*(e.clientY-d.y)/Math.max(.01,d.height);
        d.next=clampWidth(d.base+(Math.abs(dx)>Math.abs(dy)?dx:dy));
        preview(d.next);
      }}
      onPointerUp={e=>{
        const d=drag.current;if(!d||d.id!==e.pointerId)return;
        cancel();if(d.next!==d.base)commit(d.next);
      }}
      onPointerCancel={cancel} onLostPointerCapture={()=>{if(drag.current)cancel();}}
    />)}
  </div>
}
export function MediaOptions({item,change,disabled,children}:{
  item:MediaFocus;change:(next:ArticleImagePosition)=>void;disabled:boolean;children?:React.ReactNode
}){
 const p=item.position;
 return <fieldset disabled={disabled} className="wp-media-options" aria-label="사진과 그래프 서식">
   <strong title={item.title}>{item.title}</strong>
   <button type="button" aria-label="이미지 축소" disabled={p.width<=25} onClick={()=>change({...p,width:clampWidth(p.width-5)})}>−</button>
   <output>{p.width}%</output>
   <button type="button" aria-label="이미지 확대" disabled={p.width>=100} onClick={()=>change({...p,width:clampWidth(p.width+5)})}>＋</button>
   <select aria-label="글 배치" value={p.flow==='ROW'?'ROW':p.side} onChange={e=>{
     const value=e.target.value;change({...p,flow:value==='ROW'?'ROW':'WRAP',side:value==='ROW'?p.side:value==='right'?'right':'left'});
   }}>
    <option value="ROW">위아래로 글 배치</option><option value="left">왼쪽 그림</option><option value="right">오른쪽 그림</option>
   </select>
   {children}
 </fieldset>
}

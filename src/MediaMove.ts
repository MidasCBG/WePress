import React from 'react';
import type {ArticleImagePosition as Position} from './lib/articleImagePositions';

type Target={paragraph:number;line:number;top:number;before?:string};
type Point={x:number;y:number};
const clamp=(v:number,min:number,max:number)=>Math.min(max,Math.max(min,v));

// Test against the original layout while dragging. The preview never changes
// line breaks or pushes the next drop target out from under the pointer.
function destination(body:HTMLElement,source:HTMLElement,y:number):Target{
  const paragraphs=body.querySelectorAll<HTMLElement>('[data-article-paragraph]');
  for(const fig of body.querySelectorAll<HTMLElement>('figure[data-picture]')){
    if(fig===source)continue;
    const r=fig.querySelector('.wp-media-frame')!.getBoundingClientRect();
    if(y>=r.top&&y<=r.bottom){
      const above=y<r.top+r.height/2;
      return {paragraph:Number(fig.dataset.slot),line:Number(fig.dataset.line),
        top:above?r.top:r.bottom,before:above?fig.dataset.picture:fig.nextElementSibling?.tagName==='FIGURE'?
          (fig.nextElementSibling as HTMLElement).dataset.picture:undefined};
    }
  }
  // Binary search also works for large documents with many short paragraphs.
  let lo=0,hi=paragraphs.length;
  while(lo<hi){
    const mid=(lo+hi)>>1;
    if(paragraphs[mid].getBoundingClientRect().bottom<=y)lo=mid+1;else hi=mid;
  }
  if(lo===paragraphs.length)return {paragraph:lo,line:0,
    top:paragraphs[lo-1]?.getBoundingClientRect().bottom??body.getBoundingClientRect().top};
  const el=paragraphs[lo],r=el.getBoundingClientRect();
  const lh=(parseFloat(getComputedStyle(el).lineHeight)||20)*r.height/Math.max(1,el.offsetHeight);
  const original=source.querySelector('.wp-media-frame')!.getBoundingClientRect();
  // Ignore the space occupied by the old full-width picture when moving
  // farther down the same paragraph.
  const skipped=source.dataset.flow==='ROW'&&Number(source.dataset.slot)===lo&&
    Number(source.dataset.line)>0&&y>=original.bottom?original.height:0;
  const line=clamp(Math.floor((y-r.top-skipped)/lh),0,Math.max(0,Math.round((r.height-skipped)/lh)-1));
  return {paragraph:lo,line,top:r.top+lh*line+skipped};
}

export function useMediaMove(root:React.RefObject<HTMLDivElement>,enabled:boolean){
  const abort=React.useRef<(()=>void)|null>(null);
  React.useLayoutEffect(()=>()=>abort.current?.(),[enabled]);
  return (e:React.PointerEvent<HTMLElement>,p:Position,save:(next:Position,before?:string)=>void)=>{
    const body=root.current,source=e.currentTarget;
    if(!enabled||!body||!e.isPrimary||e.button!==0||abort.current||
       !(e.target as Element).closest('.wp-media-frame')||(e.target as Element).closest('button'))return;
    const frame=source.querySelector<HTMLElement>('.wp-media-frame')!;
    const id=e.pointerId,origin={x:e.clientX,y:e.clientY},rect=frame.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    e.preventDefault();e.stopPropagation();
    frame.focus({preventScroll:true});
    source.setPointerCapture(id);
    let point:Point=origin,preview:HTMLDivElement|undefined,timer=0;
    const writing=body.closest<HTMLElement>('[data-writing-area]');
    const tile=body.closest<HTMLElement>('.wp-live-tile');
    const sheet=body.closest<HTMLElement>('.wp-sheet-scroll');
    const update=()=>{
      if(!preview)return;
      const r=body.getBoundingClientRect();
      const limit=(tile||writing||body).getBoundingClientRect();
      const valid=point.x>=r.left-6&&point.x<=r.right+6&&point.y>=limit.top-6&&point.y<=limit.bottom+6;
      preview.hidden=!valid;
      if(!valid)return;
      const horizontal=Math.abs(point.y-origin.y)<6;
      const target:Target=horizontal?{paragraph:p.afterParagraph,line:p.line??0,top:frame.getBoundingClientRect().top,
        before:(source.nextElementSibling as HTMLElement|null)?.dataset.picture}:destination(body,source,point.y);
      const space=Math.max(0,r.width-rect.width);
      const ratio=space>2?(rect.left+point.x-origin.x-r.left)/space:(point.x-r.left)/r.width;
      const side=point.x<r.left+r.width/2?'left':'right';
      const pct=p.flow==='WRAP'?(side==='left'?0:100):Math.abs(ratio-.5)<.05?50:clamp(Math.round(ratio*100),0,100);
      preview.style.left=r.left+space*pct+'px';
      preview.style.top=target.top+'px';
      preview.dataset.label=(pct===0?'왼쪽':pct===100?'오른쪽':pct===50?'가운데':pct+'%')+' · '+(p.flow==='WRAP'?'어울림':'자리 차지');
      return {item:{...p,afterParagraph:target.paragraph,line:target.line,offsetPct:pct,
        side:(pct===50?side:pct<50?'left':'right') as Position['side']},before:target.before};
    };
    const autoScroll=()=>{
      if(!preview)return;
      for(const container of [tile,sheet,document.scrollingElement]){
        if(!container||container.scrollHeight<=container.clientHeight)continue;
        const viewport=container===document.scrollingElement;
        const {top,bottom}=viewport?{top:0,bottom:window.innerHeight}:container.getBoundingClientRect();
        const delta=point.y<Math.max(0,top)+26?-8:point.y>Math.min(window.innerHeight,bottom)-26?8:0;
        if(!delta)continue;
        const prev=container.scrollTop;
        container.scrollTop+=delta;
        if(prev!==container.scrollTop){update();break;}
      }
      timer=requestAnimationFrame(autoScroll);
    };
    const move=(ev:PointerEvent)=>{
      if(ev.pointerId!==id)return;
      point={x:ev.clientX,y:ev.clientY};
      if(!preview){
        if(Math.hypot(point.x-origin.x,point.y-origin.y)<5)return;
        preview=document.createElement('div');
        preview.className='wp-drop-preview';preview.setAttribute('aria-hidden','true');
        preview.style.width=rect.width+'px';preview.style.height=rect.height+'px';
        preview.append(frame.querySelector('img')!.cloneNode());
        document.body.append(preview);source.classList.add('wp-moving');
        timer=requestAnimationFrame(autoScroll);
      }
      update();
    };
    const cancel=()=>{
      cancelAnimationFrame(timer);
      preview?.remove();source.classList.remove('wp-moving');
      source.removeEventListener('pointermove',move);
      source.removeEventListener('pointerup',finish);
      source.removeEventListener('pointercancel',cancel);
      source.removeEventListener('lostpointercapture',cancel);
      window.removeEventListener('keydown',escape,true);
      window.removeEventListener('blur',cancel);
      if(source.hasPointerCapture(id))source.releasePointerCapture(id);
      abort.current=null;
    };
    const escape=(ev:KeyboardEvent)=>{if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();cancel();}};
    const finish=(ev:PointerEvent)=>{
      if(ev.pointerId!==id)return;
      point={x:ev.clientX,y:ev.clientY};
      const result=update();
      cancel();
      if(result&&body.isConnected)save(result.item,result.before);
    };
    abort.current=cancel;
    source.addEventListener('pointermove',move);
    source.addEventListener('pointerup',finish);
    source.addEventListener('pointercancel',cancel);
    source.addEventListener('lostpointercapture',cancel);
    window.addEventListener('keydown',escape,true);
    window.addEventListener('blur',cancel);
  };
}

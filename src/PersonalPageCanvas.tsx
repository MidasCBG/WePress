import React,{useRef} from 'react';
import type {EditorialArticle,PaperLayoutItem} from './lib/personalEditorial';
import type {NewspaperDesign} from './lib/personalDesign';
import {placeArticle,resizeBoundary,estimateOverflow,fontSizeForArticle,type Boundary} from './lib/personalMagneticLayout';

type EdgeSession={
  id:string;side:Boundary;pointerId:number;x:number;y:number;original:PaperLayoutItem[];
};

export default function PersonalPageCanvas({articles,items,photos,onChange,disabled,design,selected,onSelect}:{
  articles:EditorialArticle[];items:PaperLayoutItem[];photos:Record<string,string>;
  onChange:(items:PaperLayoutItem[])=>void;disabled:boolean;
  design:NewspaperDesign;selected:string|null;onSelect:(id:string|null)=>void;
}){
  const area=useRef<HTMLDivElement|null>(null);
  const edge=useRef<EdgeSession|null>(null);
  const {masthead}=design;
  const moveTo=(id:string,target?:string)=>{
    if(disabled)return;
    try{onChange(placeArticle(items,id,target));onSelect(id);}catch{/* Full page or stale item is kept unchanged. */}
  };
  const onPageDrop=(event:React.DragEvent)=>{
    event.preventDefault();event.stopPropagation();
    const id=event.dataTransfer.getData('application/x-wepress-article');
    if(id&&articles.some(a=>a.id===id&&a.submitted))moveTo(id);
  };
  const startEdge=(event:React.PointerEvent<HTMLDivElement>,id:string,side:Boundary)=>{
    if(disabled)return;
    event.preventDefault();event.stopPropagation();
    edge.current={id,side,pointerId:event.pointerId,x:event.clientX,y:event.clientY,original:items};
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onEdgeMove=(event:React.PointerEvent<HTMLDivElement>)=>{
    const current=edge.current;
    if(!current||current.pointerId!==event.pointerId||!area.current)return;
    const bounds=area.current.getBoundingClientRect();
    if(!bounds.width||!bounds.height)return;
    const dx=(event.clientX-current.x)/bounds.width*100;
    const dy=(event.clientY-current.y)/bounds.height*100;
    onChange(resizeBoundary(current.original,current.id,current.side,
      current.side==='left'||current.side==='right'?dx:dy));
  };
  const edgeStop=(event:React.PointerEvent<HTMLDivElement>)=>{
    if(edge.current?.pointerId===event.pointerId)edge.current=null;
  };
  return <section className="space-y-2 min-w-0" aria-label="신문 기사 편집 지면">
    <p className="text-xs text-slate-600">{disabled?'신문 지면 읽기':'기사 제목 막대를 잡아 다른 기사 위로 놓으면 순서를 바꾸고 빈틈없이 붙습니다. 경계선에 마우스를 대면 크기를 조절할 수 있습니다.'}</p>
    <div className="w-full aspect-[1/1.414] border border-stone-400 shadow-md overflow-hidden relative"
      style={{background:masthead.background}} onDragOver={e=>e.preventDefault()} onDrop={onPageDrop}>
      <div className="absolute inset-x-0 top-0 px-[5%] pt-[4%] pb-[2%] border-b-2" style={{borderColor:masthead.accent,
        height:'24%',color:masthead.accent,textAlign:masthead.align}}>
        {masthead.kicker&&<p className="uppercase tracking-widest font-bold text-[10px]">{masthead.kicker}</p>}
        <div className="font-black leading-tight break-words" style={{fontSize:'clamp(14px,'+(masthead.titleSize/5)+'vw, '+masthead.titleSize+'px)'}}>{masthead.paperTitle}</div>
        {masthead.tagline&&<p className="text-xs mt-1">{masthead.tagline}</p>}
        <div className="text-[10px] flex flex-wrap mt-2 gap-x-3" style={{justifyContent:masthead.align==='center'?'center':masthead.align==='right'?'flex-end':'flex-start'}}>
          {masthead.date&&<span>발간일 {masthead.date}</span>}
          {masthead.publishers&&<span>발간 {masthead.publishers}</span>}
        </div>
      </div>
      <div ref={area} className="absolute left-[3%] right-[3%] top-[25%] bottom-[2%] touch-none"
        onDragOver={e=>e.preventDefault()} onDrop={onPageDrop}>
        {items.map(item=>{
          const article=articles.find(a=>a.id===item.articleId);
          const active=selected===item.articleId;
          const font=fontSizeForArticle(design.fonts,item.articleId);
          const tooLong=estimateOverflow(article?.content||'',item.height,item.width,font);
          return <article key={item.articleId} data-article={item.articleId}
            className={'absolute bg-white/90 border shadow-sm overflow-hidden transition-[left,top,width,height] duration-150 '+
              (active?'border-indigo-500 ring-1 ring-indigo-300':'border-stone-400')}
            style={{left:item.x+'%',top:item.y+'%',width:item.width+'%',height:item.height+'%'}}
            onDragOver={e=>{e.preventDefault();e.stopPropagation();}}
            onDrop={e=>{
              e.preventDefault();e.stopPropagation();
              const id=e.dataTransfer.getData('application/x-wepress-article');
              if(id&&id!==item.articleId)moveTo(id,item.articleId);
            }}>
            <div role="button" tabIndex={0} draggable={!disabled}
              onClick={()=>onSelect(item.articleId)}
              onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(item.articleId);}}}
              onDragStart={e=>{
                if(disabled){e.preventDefault();return;}
                e.dataTransfer.setData('application/x-wepress-article',item.articleId);
                e.dataTransfer.effectAllowed='move';
              }}
              className={'px-2 py-1.5 border-b border-stone-300 bg-stone-100/80 text-xs font-extrabold select-none '+
                (!disabled?'cursor-grab active:cursor-grabbing':'cursor-default')}
              title="기사 헤드를 잡아 다른 기사 위로 옮기기">
              <span className="line-clamp-2">{article?.title||'원고 없음'}</span>
            </div>
            <div className="p-2 overflow-hidden" style={{fontSize:font+'px',lineHeight:1.35}}>
              {article?.subtitle&&<p className="font-semibold italic mb-1">{article.subtitle}</p>}
              {photos[item.articleId]&&<img src={photos[item.articleId]} alt="" draggable={false}
                className="max-h-20 max-w-full object-contain my-1"/>}
              <p className="whitespace-pre-wrap break-words">{article?.content||''}</p>
            </div>
            {tooLong&&<span title="글이 넘칠 수 있습니다. 왼쪽 글자 크기를 조절하거나 수정 요청하세요."
              className="absolute bottom-1 left-1 right-1 bg-amber-100 text-amber-900 text-[10px] p-1 text-center pointer-events-none">
              원고 길이 확인 필요
            </span>}
            {!disabled&&(['left','right','top','bottom'] as const).map(side=><div key={side}
              role="separator" aria-label={side==='left'?'왼쪽 경계':side==='right'?'오른쪽 경계':side==='top'?'위쪽 경계':'아래쪽 경계'}
              onPointerDown={e=>startEdge(e,item.articleId,side)}
              onPointerMove={onEdgeMove} onPointerUp={edgeStop} onPointerCancel={edgeStop}
              className={'absolute z-10 hover:bg-indigo-500/30 '+
                ((side==='left'||side==='right')?'top-0 bottom-0 w-2 cursor-ew-resize ':'left-0 right-0 h-2 cursor-ns-resize ')+
                (side==='left'?'left-0':side==='right'?'right-0':side==='top'?'top-0':'bottom-0')}
              style={{touchAction:'none'}}/>)}
          </article>;
        })}
        {items.length===0&&<div className="absolute inset-0 flex items-center justify-center border-2 border-dashed border-stone-300 text-stone-500 text-sm text-center p-4">
          오른쪽 제출 기사에서 제목을 잡아 이곳에 놓으세요
        </div>}
      </div>
    </div>
  </section>;
}

import React,{useRef} from 'react';
import type {EditorialArticle} from './lib/personalEditorial';
import type {ArticleChart} from './lib/personalArticleCharts';
import type {NewspaperDesign,MediaPlacement} from './lib/personalDesign';
import {estimateOverflow,fontSizeForArticle} from './lib/personalMagneticLayout';
import {type NewspaperSlot,assignArticle,resizeSlotEdge,type SlotEdge} from './lib/personalSlots';

type EdgeSession={
  id:string;side:SlotEdge;pointerId:number;x:number;y:number;original:NewspaperSlot[];
};

export default function PersonalPageCanvas({articles,slots,photos,charts={},reporterNames={},page=1,onChange,onCommit,onMediaChange,disabled,design,selected,onSelect}:{
  articles:EditorialArticle[];slots:NewspaperSlot[];photos:Record<string,string>;charts?:Record<string,ArticleChart[]>;reporterNames?:Record<string,string>;page?:number;
  onChange:(slots:NewspaperSlot[])=>void;onCommit?:(slots:NewspaperSlot[])=>void;
  onMediaChange?:(articleId:string,key:string,placement:MediaPlacement)=>void;disabled:boolean;
  design:NewspaperDesign;selected:string|null;onSelect:(id:string|null)=>void;
}){
  const area=useRef<HTMLDivElement|null>(null);
  const edge=useRef<EdgeSession|null>(null);
  const latest=useRef(slots);
  latest.current=slots;
  const {masthead}=design;
  const moveTo=(id:string,target:string)=>{
    if(disabled)return;
    try{
      const next=assignArticle(slots,id,target);
      latest.current=next;onChange(next);onSelect(id);
      onCommit?.(next);
    }catch{/* Unavailable slot is not changed. */}
  };
  const onPageDrop=(event:React.DragEvent)=>{
    event.preventDefault();event.stopPropagation();
    const id=event.dataTransfer.getData('application/x-wepress-article');
    const empty=slots.find(slot=>(slot.page||1)===page&&slot.articleId===null);
    if(id&&empty&&articles.some(a=>a.id===id&&a.submitted))moveTo(id,empty.slotId);
  };
  const startEdge=(event:React.PointerEvent<HTMLDivElement>,id:string,side:SlotEdge)=>{
    if(disabled)return;
    event.preventDefault();event.stopPropagation();
    edge.current={id,side,pointerId:event.pointerId,x:event.clientX,y:event.clientY,original:slots};
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onEdgeMove=(event:React.PointerEvent<HTMLDivElement>)=>{
    const current=edge.current;
    if(!current||current.pointerId!==event.pointerId||!area.current)return;
    const bounds=area.current.getBoundingClientRect();
    if(!bounds.width||!bounds.height)return;
    const dx=(event.clientX-current.x)/bounds.width*100;
    const dy=(event.clientY-current.y)/bounds.height*100;
    const next=resizeSlotEdge(current.original,current.id,current.side,
      current.side==='left'||current.side==='right'?dx:dy);
    latest.current=next;
    onChange(next);
  };
  const edgeStop=(event:React.PointerEvent<HTMLDivElement>)=>{
    if(edge.current?.pointerId===event.pointerId){
      edge.current=null;
      onCommit?.(latest.current);
    }
  };
  return <section className="space-y-2 min-w-0" aria-label="신문 기사 편집 지면">
    <p className="text-xs text-slate-600">{disabled?'신문 지면 읽기':'기사 제목 막대를 잡아 다른 기사 위로 놓으면 순서를 바꾸고 빈틈없이 붙습니다. 경계선에 마우스를 대면 크기를 조절할 수 있습니다.'}</p>
    <div className={"w-full aspect-[1/1.414] border border-stone-400 shadow-md overflow-hidden relative "+(masthead.background==="#f8f3e8"?"wepress-newsprint-sheet":"")}
      style={{background:masthead.background}} onDragOver={e=>e.preventDefault()} onDrop={onPageDrop}>
      <div className="absolute inset-x-0 top-0 px-[5%] pt-[4%] pb-[2%] border-b-2" style={{borderColor:masthead.accent,
        height:'24%',color:masthead.accent,textAlign:masthead.align}}>
        {masthead.kicker&&<p className="uppercase tracking-widest font-bold text-[10px]">{masthead.kicker}</p>}
        <div className="flex items-center gap-2" style={{justifyContent:masthead.align==='center'?'center':masthead.align==='right'?'flex-end':'flex-start'}}>
          {masthead.logoDataUrl&&<img src={masthead.logoDataUrl} alt="신문 마크" className="w-10 h-10 sm:w-14 sm:h-14 object-contain shrink-0"/>}
          <div className="font-black leading-tight break-words min-w-0" style={{fontSize:'clamp(14px,'+(masthead.titleSize/5)+'vw, '+masthead.titleSize+'px)'}}>{masthead.paperTitle}</div>
        </div>
        {masthead.tagline&&<p className="text-xs mt-1">{masthead.tagline}</p>}
        <div className="text-[10px] flex flex-wrap mt-2 gap-x-3" style={{justifyContent:masthead.align==='center'?'center':masthead.align==='right'?'flex-end':'flex-start'}}>
          {masthead.date&&<span>발간일 {masthead.date}</span>}
          {masthead.publishers&&<span>발간 {masthead.publishers}</span>}
        </div>
      </div>
      <div ref={area} className="absolute left-[3%] right-[3%] top-[25%] bottom-[2%] touch-none"
        onDragOver={e=>e.preventDefault()} onDrop={onPageDrop}>
        {slots.filter(slot=>(slot.page||1)===page).map(slot=>{
          const item=slot;
          const article=articles.find(a=>a.id===item.articleId);
          const active=selected===item.articleId;
          const font=fontSizeForArticle(design.fonts,item.articleId||'');
          const tooLong=estimateOverflow(article?.content||'',item.height,item.width,font);
          return <article key={slot.slotId} data-slot={slot.slotId}
            className={'absolute bg-white/90 border shadow-sm overflow-hidden transition-[left,top,width,height] duration-150 '+
              (active?'border-indigo-500 ring-1 ring-indigo-300':'border-stone-400')}
            style={{left:item.x+'%',top:item.y+'%',width:item.width+'%',height:item.height+'%'}}
            onDragOver={e=>{e.preventDefault();e.stopPropagation();}}
            onDrop={e=>{
              e.preventDefault();e.stopPropagation();
              const id=e.dataTransfer.getData('application/x-wepress-article');
              if(id&&id!==item.articleId)moveTo(id,slot.slotId);
            }}>
            {item.articleId?<div role="button" tabIndex={0} draggable={!disabled}
              onClick={()=>onSelect(item.articleId)}
              onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(item.articleId);}}}
              onDragStart={e=>{
                if(disabled){e.preventDefault();return;}
                e.dataTransfer.setData('application/x-wepress-article',item.articleId||'');
                e.dataTransfer.effectAllowed='move';
              }}
              className={'px-2 py-1.5 border-b border-stone-300 bg-stone-100/80 text-xs font-extrabold select-none '+
                (!disabled?'cursor-grab active:cursor-grabbing':'cursor-default')}
              title="기사 헤드를 잡아 다른 기사 위로 옮기기">
              <span className="line-clamp-2">{article?.title||'원고 없음'}</span>
            </div>:<div className="bg-indigo-50/60 text-indigo-800 p-2 text-[10px] font-bold border-b border-dashed border-indigo-200">
              {slot.reservedArticleId?'수정 중인 기사 자리 · 재제출 대기':'빈 기사 영역 '+slot.slotId.replace('slot-','')}
            </div>}
            {item.articleId&&<div className="p-2 overflow-hidden" style={{fontSize:font+'px',lineHeight:1.35}}>
              {article?.subtitle&&<p className="font-semibold italic mb-1">{article.subtitle}</p>}
              {[
                ...(photos[item.articleId||'']?[{key:'photo',src:photos[item.articleId||''],title:'기사 사진'}]:[]),
                ...(charts[item.articleId||'']||[]).map(chart=>({key:chart.id,src:chart.imageData,title:chart.title}))
              ].map((media,index)=>({
                ...media,
                placement:design.media?.[item.articleId||'']?.[media.key]||
                  {width:60,align:'left' as const,order:index}
              })).sort((a,b)=>a.placement.order-b.placement.order).map(media=>
                <figure key={media.key}
                  draggable={!disabled&&!!onMediaChange}
                  onDragStart={e=>{
                    e.stopPropagation();
                    e.dataTransfer.setData('application/x-wepress-media',media.key);
                    e.dataTransfer.effectAllowed='move';
                  }}
                  onDragOver={e=>{e.preventDefault();e.stopPropagation();}}
                  onDrop={e=>{
                    e.preventDefault();e.stopPropagation();
                    if(disabled||!onMediaChange||!item.articleId)return;
                    const source=e.dataTransfer.getData('application/x-wepress-media');
                    if(!source||source===media.key)return;
                    const sourceIndex=source==='photo'?0:
                      (photos[item.articleId]?1:0)+
                      Math.max(0,(charts[item.articleId]||[]).findIndex(chart=>chart.id===source));
                    const sourcePlacement=design.media?.[item.articleId]?.[source]||
                      {width:60,align:'left' as const,order:sourceIndex};
                    onMediaChange(item.articleId,source,{...sourcePlacement,order:media.placement.order});
                    onMediaChange(item.articleId,media.key,{...media.placement,order:sourcePlacement.order});
                  }}
                  style={{width:media.placement.width+'%',
                    float:media.placement.align,
                    margin:media.placement.align==='left'?'0 9px 7px 0':'0 0 7px 9px'}}
                  className="relative mb-1 bg-white/80 border border-stone-300 rounded-sm">
                  <img src={media.src} alt={media.title} draggable={false}
                    className="block w-full max-h-32 object-contain"/>
                  {!disabled&&active&&onMediaChange&&item.articleId&&
                    <figcaption className="text-[9px] bg-white p-1 space-y-1">
                      <span className="block truncate" title={media.title}>{media.title}</span>
                      <label className="flex gap-1 items-center">폭
                        <input type="range" min="25" max="100" step="5"
                          aria-label={media.title+' 너비'} value={media.placement.width}
                          onChange={e=>onMediaChange(item.articleId!,media.key,{
                            ...media.placement,width:Number(e.target.value)})}
                          className="w-full min-w-0"/>
                      </label>
                      <label className="flex gap-1 items-center">위치
                        <select value={media.placement.align} aria-label={media.title+' 정렬'}
                          onChange={e=>onMediaChange(item.articleId!,media.key,{
                            ...media.placement,align:e.target.value as 'left'|'right'})}
                          className="min-w-0 border rounded bg-white">
                          <option value="left">왼쪽</option><option value="right">오른쪽</option>
                        </select>
                      </label>
                      <span className="block text-indigo-700">드래그하여 이미지 순서 변경</span>
                    </figcaption>}
                </figure>
              )}
              <p className="whitespace-pre-wrap break-words">{article?.content||''}</p>
            </div>}
            {item.articleId&&article&&reporterNames[article.authorUid]&&
              <div className="absolute bottom-1 right-2 bg-white/85 px-1 text-[10px] font-semibold text-stone-800">
                {reporterNames[article.authorUid]} 기자
              </div>}
            {item.articleId&&tooLong&&<span title="글이 넘칠 수 있습니다. 왼쪽 글자 크기를 조절하거나 수정 요청하세요."
              className="absolute bottom-1 left-1 right-1 bg-amber-100 text-amber-900 text-[10px] p-1 text-center pointer-events-none">
              원고 길이 확인 필요
            </span>}
            {!disabled&&(['left','right','top','bottom'] as const).map(side=><div key={side}
              role="separator" aria-label={side==='left'?'왼쪽 경계':side==='right'?'오른쪽 경계':side==='top'?'위쪽 경계':'아래쪽 경계'}
              onPointerDown={e=>startEdge(e,slot.slotId,side)}
              onPointerMove={onEdgeMove} onPointerUp={edgeStop} onPointerCancel={edgeStop}
              className={'absolute z-10 hover:bg-indigo-500/30 '+
                ((side==='left'||side==='right')?'top-0 bottom-0 w-2 cursor-ew-resize ':'left-0 right-0 h-2 cursor-ns-resize ')+
                (side==='left'?'left-0':side==='right'?'right-0':side==='top'?'top-0':'bottom-0')}
              style={{touchAction:'none'}}/>)}
          </article>;
        })}
        {slots.filter(slot=>(slot.page||1)===page).length===0&&<div className="absolute inset-0 flex items-center justify-center border-2 border-dashed border-stone-300 text-stone-500 text-sm text-center p-4">
          오른쪽 제출 기사에서 제목을 잡아 이곳에 놓으세요
        </div>}
      </div>
    </div>
  </section>;
}

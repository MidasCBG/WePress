import React,{useRef,useState} from 'react';
import type {EditorialArticle} from './lib/personalEditorial';
import type {ArticleChart} from './lib/personalArticleCharts';
import type {NewspaperDesign,MediaPlacement} from './lib/personalDesign';
import ArticleVisualBody from './ArticleVisualBody';
import {normalizeArticleAppearance} from './lib/articleAppearance';
import {displayTypoPatches} from './lib/editorProofs';
import {mapPositions,type ArticleImagePosition} from './lib/articleImagePositions';
import {usePrintFit} from './PrintFitProbe';
import {fontSizeForArticle} from './lib/personalMagneticLayout';
import {type NewspaperSlot,assignArticle,resizeSlotEdge,setSlotRectangle,type SlotEdge} from './lib/personalSlots';

type EdgeSession={
  id:string;side:SlotEdge;pointerId:number;x:number;y:number;original:NewspaperSlot[];
};

const noPhotos:Record<string,string>={};
const noExtras:Record<string,ArticleChart[]>={};
const noPositions:Record<string,ArticleImagePosition[]>={};

export default function PersonalPageCanvas({articles,slots,photos,charts=noExtras,imagePositions=noPositions,reporterNames=noPhotos,mediaReady=true,page=1,onChange,onCommit,onMediaChange,onMastheadHeightChange,disabled,design,selected,onSelect}:{
  articles:EditorialArticle[];slots:NewspaperSlot[];photos:Record<string,string>;charts?:Record<string,ArticleChart[]>;imagePositions?:Record<string,ArticleImagePosition[]>;reporterNames?:Record<string,string>;mediaReady?:boolean;page?:number;
  onChange:(slots:NewspaperSlot[])=>void;onCommit?:(slots:NewspaperSlot[])=>void;
  onMediaChange?:(articleId:string,key:string,placement:MediaPlacement)=>void;
  onMastheadHeightChange?:(height:number)=>void;disabled:boolean;
  design:NewspaperDesign;selected:string|null;onSelect:(id:string|null)=>void;
}){
  const input=React.useMemo(()=>({
    data:{paperId:'local',title:design.masthead.paperTitle,status:'EDITING' as const,
      version:1,items:[],articles,design,
      slots:slots.filter(s=>(s.page||1)===page).map(s=>({...s,page:1}))},
    photos,charts,imagePositions,reporterNames
  }),[articles,slots,design,page,photos,charts,imagePositions,reporterNames]);
  const {values,probe}=usePrintFit(input,mediaReady);
  const placed=input.data.slots.flatMap(s=>articles.filter(a=>a.id===s.articleId&&a.submitted));
  const overflow=placed.filter(a=>values[a.id]==='overflow');
  const failed=placed.filter(a=>values[a.id]==='error');
  const selectedId=placed.find(a=>a.id===selected)?.id;
  const visuals=selectedId?[
    ...(photos[selectedId]?[{key:'photo',name:'사진 1'}]:[]),
    ...(charts[selectedId]||[]).map(v=>({key:v.id,name:v.id==='photo-2'?'사진 2':'설문 · '+v.title}))
  ]:[];
  const area=useRef<HTMLDivElement|null>(null);
  const sheet=useRef<HTMLDivElement|null>(null);
  const mastheadDrag=useRef<number|null>(null);
  const edge=useRef<EdgeSession|null>(null);
  const [keyboardNotice,setKeyboardNotice]=useState('');
  const latest=useRef(slots);
  latest.current=slots;
  const {masthead}=design;
  const mastheadHeight=masthead.headerHeightPct??24;
  const resizeMasthead=(clientY:number)=>{
    if(disabled||!sheet.current||!onMastheadHeightChange)return;
    const bounds=sheet.current.getBoundingClientRect();
    if(!bounds.height)return;
    onMastheadHeightChange(Math.max(15,Math.min(40,Math.round((clientY-bounds.top)/bounds.height*100))));
  };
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
    {probe}
    <p className="text-xs text-slate-600">{disabled?'신문 지면 읽기':'기사 제목 막대를 잡아 다른 기사 위로 놓으면 순서를 바꾸고 빈틈없이 붙습니다. 경계선에 마우스를 대면 크기를 조절할 수 있습니다.'}</p>
    <div ref={sheet} className={"w-full aspect-[1/1.414] border border-stone-400 shadow-md overflow-hidden relative "+ (masthead.background==="#f8f3e8"?"wepress-newsprint-sheet":"")}
      style={{background:masthead.background}} onDragOver={e=>e.preventDefault()} onDrop={onPageDrop}>
      <div className="absolute inset-x-0 top-0 px-[5%] pt-[4%] pb-[2%] border-b-2" style={{borderColor:masthead.accent,
        height:mastheadHeight+'%',color:masthead.accent,textAlign:masthead.align}}>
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
      {!disabled&&onMastheadHeightChange&&<div role="separator" aria-label="신문 제목 아래 구분선 높이 조절"
        aria-orientation="horizontal" aria-valuemin={15} aria-valuemax={40} aria-valuenow={mastheadHeight}
        tabIndex={0} title="위아래로 끌어 신문 제목 영역의 높이를 바꾸세요"
        className="absolute z-30 inset-x-0 h-4 -translate-y-1/2 cursor-ns-resize touch-none group print:hidden"
        style={{top:mastheadHeight+'%'}}
        onPointerDown={e=>{e.preventDefault();e.stopPropagation();mastheadDrag.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);}}
        onPointerMove={e=>{if(mastheadDrag.current===e.pointerId)resizeMasthead(e.clientY);}}
        onPointerUp={e=>{if(mastheadDrag.current===e.pointerId){resizeMasthead(e.clientY);mastheadDrag.current=null;e.currentTarget.releasePointerCapture(e.pointerId);}}}
        onPointerCancel={()=>{mastheadDrag.current=null;}}
        onKeyDown={e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();onMastheadHeightChange(Math.max(15,Math.min(40,mastheadHeight+(e.key==='ArrowUp'?-1:1))));}}}>
        <div className="absolute inset-x-0 top-1/2 border-b-2 border-transparent group-hover:border-indigo-500 group-focus:border-indigo-500"/>
        <span className="absolute right-3 top-1/2 -translate-y-1/2 rounded bg-indigo-900 px-2 py-0.5 text-[10px] font-bold text-white opacity-0 group-hover:opacity-100 group-focus:opacity-100">↕ 제목 영역 {mastheadHeight}%</span>
      </div>}
      <div ref={area} className="absolute left-[3%] right-[3%] bottom-[2%] touch-none" style={{top:(mastheadHeight+1)+'%'}}
        onDragOver={e=>e.preventDefault()} onDrop={onPageDrop}>
        {slots.filter(slot=>(slot.page||1)===page).map(slot=>{
          const item=slot;
          const article=articles.find(a=>a.id===item.articleId);
          const active=selected===item.articleId;
          const font=fontSizeForArticle(design.fonts,item.articleId||'');
          const state=article?.submitted?values[article.id]:undefined;
          const border=state==='safe'?'#047857':state==='overflow'?'#be123c':undefined;
          return <article key={slot.slotId} data-slot={slot.slotId}
            data-print-fit={article?.submitted?state||'checking':undefined}
            className={'absolute bg-white/90 border shadow-sm overflow-hidden transition-[left,top,width,height] duration-150 '+
              (active?'border-indigo-500 ring-1 ring-indigo-300':'border-stone-400')}
            style={{left:item.x+'%',top:item.y+'%',width:item.width+'%',height:item.height+'%',
              borderColor:border,boxShadow:border?'inset 0 0 0 2px '+border:undefined,
              outline:active?'2px dashed #4338ca':undefined,outlineOffset:2}}
            onDragOver={e=>{e.preventDefault();e.stopPropagation();}}
            onDrop={e=>{
              e.preventDefault();e.stopPropagation();
              const id=e.dataTransfer.getData('application/x-wepress-article');
              if(id&&id!==item.articleId)moveTo(id,slot.slotId);
            }}>
            {item.articleId?<div role="button" tabIndex={0} draggable={!disabled}
              onClick={()=>onSelect(item.articleId)}
              onKeyDown={e=>{
                if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(item.articleId);return;}
                if(disabled)return;
                const step=e.shiftKey?2:0.5;
                const deltaX=e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0;
                const deltaY=e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0;
                if(!deltaX&&!deltaY)return;
                e.preventDefault();e.stopPropagation();
                try{
                  const next=setSlotRectangle(slots,slot.slotId,{
                    ...(deltaX?{x:item.x+deltaX}:{}),...(deltaY?{y:item.y+deltaY}:{})
                  });
                  if(next!==slots){onChange(next);onCommit?.(next);onSelect(item.articleId);}
                  setKeyboardNotice('기사 영역을 이동했습니다.');
                }catch(error){
                  setKeyboardNotice(error instanceof Error?error.message:'지면 밖이나 다른 기사와 겹쳐 이동할 수 없습니다.');
                }
              }}
              onDragStart={e=>{
                if(disabled){e.preventDefault();return;}
                e.dataTransfer.setData('application/x-wepress-article',item.articleId||'');
                e.dataTransfer.effectAllowed='move';
              }}
              className={'px-2 py-1.5 border-b border-stone-300 bg-stone-100/80 text-xs font-extrabold select-none '+
                (!disabled?'cursor-grab active:cursor-grabbing':'cursor-default')}
              title="기사 선택: Enter · 기사 위치 조절: 방향키(Shift+방향키는 크게 이동) · 다른 기사와 겹치지 않는 범위">
              {article?.submitted&&<span className="float-right ml-1 text-[11px] font-bold"
                style={{color:border||'#475569'}}>{state==='safe'?'✓ 인쇄 안전':state==='overflow'?'! 넘침':state==='error'?'이미지 오류':'확인 중'}</span>}
              <span className="line-clamp-2">{article?.title||'원고 없음'}</span>
            </div>:<div className="bg-indigo-50/60 text-indigo-800 p-2 text-[10px] font-bold border-b border-dashed border-indigo-200">
              {slot.reservedArticleId?'수정 중인 기사 자리 · 재제출 대기':'빈 기사 영역 '+slot.slotId.replace('slot-','')}
            </div>}
            {item.articleId&&<div className="p-2 overflow-hidden"
              style={{fontSize:font*(article?.appearance?normalizeArticleAppearance(article.appearance).fontSizePct/100:1)+'px',padding:(design.articleStyles?.[item.articleId]?.paddingMm??2)+'mm',
                color:article?.appearance?normalizeArticleAppearance(article.appearance).color:(design.ink?.[item.articleId]||'#111827'),
                fontFamily:article?.appearance?normalizeArticleAppearance(article.appearance).fontFamily:(design.faces?.[item.articleId]||'sans-serif'),
                fontWeight:design.articleStyles?.[item.articleId]?.bold?'bold':undefined,
                fontStyle:design.articleStyles?.[item.articleId]?.italic?'italic':undefined,
                textDecoration:design.articleStyles?.[item.articleId]?.underline?'underline':undefined,
                textAlign:article?.appearance?normalizeArticleAppearance(article.appearance).textAlign:(design.articleStyles?.[item.articleId]?.align||'left'),
                lineHeight:design.articleStyles?.[item.articleId]?.lineHeight||1.35}}>
              {article?.subtitle&&<p className="font-semibold italic mb-1">{article.subtitle}</p>}
              <ArticleVisualBody body={article?displayTypoPatches(article.content,design.proofs?.[article.id]):''}
                inlineMarks={design.inlineMarks?.[item.articleId||'']}
                compact
                visuals={[
                  ...(photos[item.articleId||'']?[{key:'photo',src:photos[item.articleId||''],title:'기사 사진'}]:[]),
                  ...(charts[item.articleId||'']||[]).map(chart=>({key:chart.id,src:chart.imageData,title:chart.title}))
                ]}
                positions={mapPositions(imagePositions[item.articleId||'']||[])}
                widthStyles={design.media?.[item.articleId||'']||{}}
                allowWidthEdit={!disabled&&active&&!!onMediaChange}
                onWidthChange={(key,width)=>{
                  if(!item.articleId||!onMediaChange)return;
                  const previous=design.media?.[item.articleId]?.[key];
                  onMediaChange(item.articleId,key,{width,
                    align:previous?.align||'left',order:previous?.order||0});
                }}
                onStyleChange={!disabled&&active&&onMediaChange?(key,patch)=>{
                  if(!item.articleId)return;
                  const previous=design.media?.[item.articleId]?.[key];
                  onMediaChange(item.articleId,key,{
                    width:patch.width??previous?.width??75,
                    align:patch.align??previous?.align??'left',
                    order:patch.order??previous?.order??0
                  });
                }:undefined}/>
            </div>}
            {item.articleId&&article&&reporterNames[article.authorUid]&&
              <div className="absolute bottom-1 right-2 bg-white/85 px-1 text-[10px] font-semibold text-stone-800">
                {reporterNames[article.authorUid]} 기자
              </div>}
            {border&&<span aria-hidden="true" className="pointer-events-none absolute inset-0 z-10" style={{boxShadow:'inset 0 0 0 2px '+border}}/>}
            {!disabled&&(['left','right','top','bottom'] as const).map(side=><div key={side}
              role="separator" tabIndex={0}
              aria-orientation={side==='left'||side==='right'?'vertical':'horizontal'}
              aria-label={side==='left'?'왼쪽 경계 · 방향키로 조절':side==='right'?'오른쪽 경계 · 방향키로 조절':side==='top'?'위쪽 경계 · 방향키로 조절':'아래쪽 경계 · 방향키로 조절'}
              onKeyDown={e=>{
                const axis=side==='left'||side==='right'?'horizontal':'vertical';
                const delta=axis==='horizontal'?(e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0):
                  (e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0);
                if(!delta||disabled)return;
                e.preventDefault();
                const next=resizeSlotEdge(slots,slot.slotId,side,delta*(e.shiftKey?2:0.5));
                if(next!==slots){onChange(next);onCommit?.(next);}
              }}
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
    {!!placed.length&&<div role="status" aria-live="polite" className="sticky bottom-0 z-20 rounded-xl border bg-white p-3 text-xs leading-relaxed shadow-sm">
      {overflow.length>0&&<div className="text-rose-900">
        <strong>인쇄할 때 잘리는 기사 {overflow.length}개</strong>
        <div className="flex flex-wrap gap-2 my-1">{overflow.map(a=>
          <button type="button" className="rounded border border-rose-300 bg-rose-50 px-2 py-1 font-bold break-all"
            key={a.id} onClick={()=>onSelect(a.id)}>{a.title}</button>)}</div>
        기사 칸을 넓히거나 글자 크기, 사진·설문 그래프의 크기를 줄여 보세요. 그래도 넘치면 기자에게 분량을 줄여 달라고 요청하세요.
      </div>}
      {failed.length>0&&<p className="text-amber-900">이미지를 열지 못했어요. 사진과 그래프를 다시 확인하세요. {failed.map(a=>a.title).join(' · ')}</p>}
      {placed.some(a=>!values[a.id])?<p className="text-slate-700">{mediaReady?'인쇄 크기로 확인 중…':'첨부 자료를 모두 받아야 인쇄 크기를 확인할 수 있어요.'}</p>:
        !overflow.length&&!failed.length&&<strong className="text-emerald-800">✓ 이 면의 기사 {placed.length}개가 모두 인쇄 칸에 들어갑니다.</strong>}
    </div>}
    {!disabled&&selectedId&&onMediaChange&&visuals.length>0&&<fieldset className="rounded-xl border p-3 bg-white space-y-2">
      <legend className="px-1 font-bold text-xs">선택 기사 · 사진과 그래프 크기</legend>
      {visuals.map(({key,name},index)=>{
        const style=design.media?.[selectedId]?.[key];
        const position=imagePositions[selectedId]?.find(p=>p.key===key);
        const width=style?.width??position?.width??75;
        return <label key={key} className="flex gap-2 items-center text-xs">
          <span className="w-1/3 truncate" title={name}>{name}</span>
          <input aria-label={name+' 너비'} type="range" className="min-w-0 flex-1" min={25} max={100} value={width}
            onChange={e=>onMediaChange(selectedId,key,{width:Number(e.target.value),align:style?.align??position?.side??'left',order:style?.order??index})}/>
          <span className="w-10 text-right">{width}%</span>
        </label>;
      })}
    </fieldset>}
    <span role="status" aria-live="polite" className="sr-only">{keyboardNotice}</span>
  </section>;
}

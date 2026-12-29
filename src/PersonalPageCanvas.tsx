import React,{useRef,useState} from 'react';
import type {EditorialArticle} from './lib/personalEditorial';
import type {ArticleChart} from './lib/personalArticleCharts';
import type {NewspaperDesign,MediaPlacement} from './lib/personalDesign';
import {PaperProof} from './PaperProof';
import {defaultImagePosition,type ArticleImagePosition} from './lib/articleImagePositions';
import {usePrintFit} from './PrintFitProbe';

import {type NewspaperSlot,assignArticle,resizeSlotEdge,setSlotRectangle,type SlotEdge} from './lib/personalSlots';

type EdgeSession={
  id:string;side:SlotEdge;pointerId:number;x:number;y:number;original:NewspaperSlot[];
};

const noPhotos:Record<string,string>={};
const noExtras:Record<string,ArticleChart[]>={};
const noPositions:Record<string,ArticleImagePosition[]>={};

export default function PersonalPageCanvas({articles,slots,photos,charts=noExtras,imagePositions=noPositions,reporterNames=noPhotos,mediaReady=true,page=1,onChange,onCommit,onMediaChange,onMastheadHeightChange,onColumn,disabled,design,selected,onSelect}:{
  articles:EditorialArticle[];slots:NewspaperSlot[];photos:Record<string,string>;charts?:Record<string,ArticleChart[]>;imagePositions?:Record<string,ArticleImagePosition[]>;reporterNames?:Record<string,string>;mediaReady?:boolean;page?:number;
  onChange:(slots:NewspaperSlot[])=>void;onCommit?:(slots:NewspaperSlot[])=>void;
  onMediaChange?:(articleId:string,key:string,placement:MediaPlacement)=>void;
  onColumn?:(field:'leftPct'|'rightPct',value:number)=>void;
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
    <p className="text-xs text-slate-600">{disabled?'신문 지면 읽기':'기사 칸을 선택하면 사진과 그래프의 크기를 조절할 수 있어요. 기사를 끌어 자리를 바꾸고 경계선을 움직여 크기를 조절하세요.'}</p>
    {!disabled&&selectedId&&onMediaChange&&visuals.length>0&&<fieldset className="sticky top-0 z-30 rounded-xl border p-3 bg-white space-y-2 shadow-sm">
      <legend className="px-1 font-bold text-xs">선택 기사 · 사진과 그래프 크기</legend>
      {visuals.map(({key,name},index)=>{
        const style=design.media?.[selectedId]?.[key];
        const body=placed.find(a=>a.id===selectedId)?.content||'';
        const anchor=(k:string)=>imagePositions[selectedId]?.find(p=>p.key===k)??defaultImagePosition(k,body);
        const position=anchor(key);
        const width=style?.width??position.width;
        const stack=visuals.map((item,i)=>({...item,order:design.media?.[selectedId]?.[item.key]?.order??i}))
          .filter(item=>anchor(item.key).afterParagraph===position.afterParagraph).sort((a,b)=>a.order-b.order);
        const rank=stack.findIndex(item=>item.key===key);
        const shift=(step:number)=>{
          const moved=stack.splice(rank,1)[0];stack.splice(rank+step,0,moved);
          stack.forEach(({key:k},order)=>onMediaChange(selectedId,k,{
            width:design.media?.[selectedId]?.[k]?.width??anchor(k).width,align:anchor(k).side,order
          }));
        };
        return <label key={key} className="flex gap-2 items-center text-xs">
          <span className="w-1/3 truncate" title={name}>{name}</span>
          <input aria-label={name+' 너비'} type="range" className="min-w-0 flex-1 cursor-ew-resize touch-none" min={25} max={100} value={width}
            onChange={e=>onMediaChange(selectedId,key,{width:Number(e.target.value),align:style?.align??position?.side??'left',order:style?.order??index})}/>
          <span className="w-10 text-right">{width}%</span>
          {stack.length>1&&<>
            <button type="button" disabled={!rank} aria-label={name+' 표시 순서 앞으로'} onClick={()=>shift(-1)}>↑</button>
            <button type="button" disabled={rank===stack.length-1} aria-label={name+' 표시 순서 뒤로'} onClick={()=>shift(1)}>↓</button>
          </>}
        </label>;
      })}
    </fieldset>}
    <div ref={sheet} className={"w-full aspect-[1/1.414] border border-stone-400 shadow-md overflow-hidden relative "+ (masthead.background==="#f8f3e8"?"wepress-newsprint-sheet":"")}
      style={{background:masthead.background}} onDragOver={e=>e.preventDefault()} onDrop={onPageDrop}>
      <PaperProof input={input} edit/>
      {!disabled&&onColumn&&(['leftPct','rightPct'] as const).map(field=>{
        const value=masthead[field]??20,left=field==='leftPct';
        const set=(v:number)=>onColumn(field,Math.max(8,Math.min(35,Math.round(v))));
        return <div key={field} tabIndex={0} role="separator" aria-orientation="vertical" aria-valuenow={value}
          aria-valuemin={8} aria-valuemax={35} aria-label={left?'마크 영역 너비':'오른쪽 이미지 너비'}
          className="wp-head-handle" style={{left:(7+196*(left?value:100-value)/100)/2.1+'%',height:(mastheadHeight-5.5)+'%'}}
          onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);}}
          onPointerMove={e=>{
            if(!e.currentTarget.hasPointerCapture(e.pointerId)||!sheet.current)return;
            const box=sheet.current.getBoundingClientRect(),x=(e.clientX-box.left)/box.width*210;
            set(((left?x:210-x)-7)*100/196);
          }}
          onKeyDown={e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();set(value+(e.key==='ArrowLeft'?-1:1)*(left?1:-1));}}}/>;
      })}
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
      <div ref={area} className="absolute left-[3.3333%] right-[3.3333%] bottom-[3.7037%] touch-none" style={{top:(mastheadHeight+1)+'%'}}
        onDragOver={e=>e.preventDefault()} onDrop={onPageDrop}>
        {slots.filter(slot=>(slot.page||1)===page).map(slot=>{
          const item=slot;
          const article=articles.find(a=>a.id===item.articleId);
          const active=selected===item.articleId;

          const state=article?.submitted?values[article.id]:undefined;
          const border=state==='safe'?'#047857':state==='overflow'?'#be123c':undefined;
          return <article key={slot.slotId} data-slot={slot.slotId}
            data-print-fit={article?.submitted?state||'checking':undefined}
            className={'absolute border overflow-hidden '+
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
              aria-label={article?.title||'원고 없음'}
              className={'absolute inset-0 group select-none '+(!disabled?'cursor-grab active:cursor-grabbing':'cursor-default')}
              title="기사 선택 · 방향키로 이동 · 다른 기사로 끌어 놓아 교환">
              {article?.submitted&&<span className={'absolute top-1 right-1 rounded px-1 bg-white/95 text-[10px] font-bold '+(state==='safe'?'opacity-0 group-hover:opacity-100 group-focus:opacity-100':'')}
                style={{color:border||'#475569'}}>{state==='safe'?'✓ 인쇄 안전':state==='overflow'?'! 넘침':state==='error'?'이미지 오류':'확인 중'}</span>}
            </div>:<div className="bg-indigo-50/60 text-indigo-800 p-2 text-[10px] font-bold border-b border-dashed border-indigo-200">
              {slot.reservedArticleId?'수정 중인 기사 자리 · 재제출 대기':'빈 기사 영역 '+slot.slotId.replace('slot-','')}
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

    <span role="status" aria-live="polite" className="sr-only">{keyboardNotice}</span>
  </section>;
}

import React,{useRef,useState} from 'react';
import type {EditorialArticle,PaperLayoutItem} from './lib/personalEditorial';
import {applyPageAdjustment,type PageOperation} from './lib/personalPageGeometry';

type DragSession={
  articleId:string;mode:PageOperation;pointerId:number;
  startX:number;startY:number;initial:PaperLayoutItem[];
};

export default function PersonalPageCanvas({title,articles,items,photos,onChange,disabled}:{
  title:string;articles:EditorialArticle[];items:PaperLayoutItem[];
  photos:Record<string,string>;onChange:(items:PaperLayoutItem[])=>void;disabled:boolean;
}){
  const area=useRef<HTMLDivElement|null>(null);
  const drag=useRef<DragSession|null>(null);
  const [selected,setSelected]=useState<string|null>(null);
  const item=items.find(x=>x.articleId===selected);
  const operate=(id:string,dx:number,dy:number,mode:PageOperation)=>{
    if(disabled)return;
    const next=applyPageAdjustment(items,id,dx,dy,mode);
    if(next!==items)onChange(next);
  };
  const begin=(event:React.PointerEvent<HTMLDivElement>,id:string,mode:PageOperation)=>{
    if(disabled||!area.current)return;
    event.preventDefault();event.stopPropagation();
    setSelected(id);
    drag.current={
      articleId:id,mode,pointerId:event.pointerId,
      startX:event.clientX,startY:event.clientY,initial:items
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move=(event:React.PointerEvent<HTMLDivElement>)=>{
    const current=drag.current;
    if(!current||current.pointerId!==event.pointerId||!area.current||disabled)return;
    const bounds=area.current.getBoundingClientRect();
    if(bounds.width<=0||bounds.height<=0)return;
    const dx=100*(event.clientX-current.startX)/bounds.width;
    const dy=100*(event.clientY-current.startY)/bounds.height;
    onChange(applyPageAdjustment(current.initial,current.articleId,dx,dy,current.mode));
  };
  const stop=(event:React.PointerEvent<HTMLDivElement>)=>{
    if(drag.current?.pointerId===event.pointerId)drag.current=null;
  };
  return <section className="space-y-2" aria-label="신문 지면 자유 배치">
    <div className="flex items-center justify-between gap-2">
      <h5 className="text-xs font-extrabold">지면 미리보기 · 드래그 배치</h5>
      <span className="text-[11px] text-slate-500">{disabled?'읽기 전용':'기사 이동 또는 우측 하단 손잡이로 크기 변경'}</span>
    </div>
    <div className="relative w-full aspect-[1/1.414] border-2 border-slate-300 bg-[#f8f3e8] overflow-hidden">
      <div className="absolute inset-x-0 top-0 text-center text-sm font-serif font-black py-3 border-b border-stone-500">{title}</div>
      <div ref={area} className="absolute inset-x-3 top-14 bottom-3 touch-none">
        {items.map(placement=>{
          const article=articles.find(a=>a.id===placement.articleId);
          const active=selected===placement.articleId;
          return <div key={placement.articleId}
            onPointerDown={event=>begin(event,placement.articleId,'move')}
            onPointerMove={move} onPointerUp={stop} onPointerCancel={stop}
            onClick={()=>setSelected(placement.articleId)}
            style={{
              left:placement.x+'%',top:placement.y+'%',
              width:placement.width+'%',height:placement.height+'%',
              touchAction:'none',
            }}
            className={'absolute overflow-hidden border bg-white/80 p-2 '+
              (active?'border-indigo-600 ring-2 ring-indigo-200 ':'border-stone-400 ')+
              (!disabled?'cursor-grab active:cursor-grabbing':'')}>
            <div className="font-bold text-[11px] break-words">{article?.title||'원고 없음'}</div>
            {article?.subtitle&&<div className="text-[9px] italic break-words">{article.subtitle}</div>}
            {photos[placement.articleId]&&<img src={photos[placement.articleId]} alt="" draggable={false}
              className="w-full max-h-[38%] object-contain mt-1"/>}
            <p className="text-[9px] whitespace-pre-wrap break-words mt-1">{article?.content||''}</p>
            {!disabled&&<div onPointerDown={event=>begin(event,placement.articleId,'resize')}
              role="presentation" title="크기 조절" className="absolute bottom-0 right-0 w-5 h-5 bg-indigo-700 rounded-tl-md cursor-nwse-resize"
              style={{touchAction:'none'}}>
              <span className="absolute inset-0 text-center text-white text-xs">↘</span>
            </div>}
          </div>;
        })}
      </div>
    </div>
    {item&&!disabled&&<div className="rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-2">
      <p className="text-xs font-semibold">선택한 기사: {articles.find(a=>a.id===item.articleId)?.title||'기사'} · 이동·크기 조절</p>
      <div className="flex flex-wrap gap-2">
        {([[-2,0,'왼쪽'],[2,0,'오른쪽'],[0,-2,'위쪽'],[0,2,'아래쪽']] as const)
          .map(([dx,dy,label])=><button key={label} type="button" onClick={()=>operate(item.articleId,dx,dy,'move')}
            className="border rounded-md bg-white px-2 py-1 text-xs">{label}</button>)}
        <button type="button" onClick={()=>operate(item.articleId,4,4,'resize')}
          className="border rounded-md bg-white px-2 py-1 text-xs">크게</button>
        <button type="button" onClick={()=>operate(item.articleId,-4,-4,'resize')}
          className="border rounded-md bg-white px-2 py-1 text-xs">작게</button>
      </div>
    </div>}
    <p className="text-[11px] text-slate-500">기사는 지면 밖으로 나가거나 다른 기사와 겹치도록 이동할 수 없습니다. 변경 후 반드시 [배치 저장]을 눌러야 반영됩니다.</p>
  </section>;
}

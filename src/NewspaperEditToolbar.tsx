import React from 'react';
import {Undo2,Redo2,ZoomIn,ZoomOut,Bold,Italic,Underline,AlignLeft,AlignCenter,AlignRight} from 'lucide-react';
import type {ArticleFormatting} from './lib/personalDesign';

type Props={
  zoom:number;onZoom:(zoom:number)=>void;
  onUndo:()=>void;onRedo:()=>void;canUndo:boolean;canRedo:boolean;
  disabled:boolean;selectedTitle?:string;
  formatting?:ArticleFormatting;
  onFormat?:(patch:Partial<ArticleFormatting>)=>void;
};
const LIMIT=(value:number)=>Math.max(50,Math.min(200,Math.round(value/10)*10));
export default function NewspaperEditToolbar({
  zoom,onZoom,onUndo,onRedo,canUndo,canRedo,disabled,
  selectedTitle,formatting={},onFormat
}:Props){
  const active=(name:string,flag:boolean)=>
    'rounded border px-2 py-1.5 text-xs font-semibold flex items-center justify-center gap-1 '+
    (flag?'bg-indigo-900 border-indigo-900 text-white':'border-slate-300 bg-white text-slate-800');
  return <div className="rounded-lg border border-slate-200 bg-white p-2 space-y-2" aria-label="신문 편집 도구 모음">
    <div className="flex flex-wrap items-center gap-1.5">
      <button type="button" title="실행 취소 · Ctrl+Z" aria-label="실행 취소" onClick={onUndo}
        disabled={disabled||!canUndo} className={active('undo',false)+' disabled:opacity-40'}>
        <Undo2 size={16}/> <span>실행 취소</span>
      </button>
      <button type="button" title="다시 실행 · Ctrl+Y 또는 Ctrl+Shift+Z" aria-label="다시 실행" onClick={onRedo}
        disabled={disabled||!canRedo} className={active('redo',false)+' disabled:opacity-40'}>
        <Redo2 size={16}/> <span>다시 실행</span>
      </button>
      <span className="mx-1 h-6 border-l border-slate-200" aria-hidden="true"/>
      <button type="button" title="축소" aria-label="지면 축소" onClick={()=>onZoom(LIMIT(zoom-10))}
        disabled={zoom<=50} className={active('zoomout',false)+' disabled:opacity-40'}><ZoomOut size={16}/></button>
      <select aria-label="신문 지면 확대 비율" value={zoom}
        onChange={e=>onZoom(LIMIT(Number(e.target.value)))}
        className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs">
        {[50,60,70,80,90,100,110,120,130,140,150,160,170,180,190,200].map(v=>
          <option key={v} value={v}>{v}%</option>)}
      </select>
      <button type="button" title="확대" aria-label="지면 확대" onClick={()=>onZoom(LIMIT(zoom+10))}
        disabled={zoom>=200} className={active('zoomin',false)+' disabled:opacity-40'}><ZoomIn size={16}/></button>
      <button type="button" onClick={()=>onZoom(100)} className={active('reset',zoom===100)}
        aria-label="확대 비율 100%로 되돌리기" title="지면을 원래 크기로 보기">원래 크기</button>
    </div>
    {selectedTitle&&onFormat&&<div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2" aria-label="선택 기사 서식">
      <span className="mr-2 max-w-[160px] truncate text-xs font-semibold text-indigo-900" title={selectedTitle}>선택: {selectedTitle}</span>
      <button type="button" title="글자 굵게" aria-label="글자 굵게" aria-pressed={!!formatting.bold}
        onClick={()=>onFormat({bold:!formatting.bold})} disabled={disabled}
        className={active('bold',!!formatting.bold)+' disabled:opacity-40'}><Bold size={16}/></button>
      <button type="button" title="기울임" aria-label="기울임" aria-pressed={!!formatting.italic}
        onClick={()=>onFormat({italic:!formatting.italic})} disabled={disabled}
        className={active('italic',!!formatting.italic)+' disabled:opacity-40'}><Italic size={16}/></button>
      <button type="button" title="밑줄" aria-label="밑줄" aria-pressed={!!formatting.underline}
        onClick={()=>onFormat({underline:!formatting.underline})} disabled={disabled}
        className={active('underline',!!formatting.underline)+' disabled:opacity-40'}><Underline size={16}/></button>
      <span className="mx-1 h-6 border-l border-slate-200" aria-hidden="true"/>
      {([['left',AlignLeft,'왼쪽 정렬'],['center',AlignCenter,'가운데 정렬'],['right',AlignRight,'오른쪽 정렬']] as const)
        .map(([value,Icon,label])=><button key={value} type="button" aria-label={label} title={label}
          aria-pressed={(formatting.align||'left')===value} onClick={()=>onFormat({align:value})}
          disabled={disabled}
          className={active('alignment',(formatting.align||'left')===value)+' disabled:opacity-40'}>
          <Icon size={16}/></button>)}
      <label className="ml-2 flex items-center gap-1 text-xs text-slate-700">줄 간격
        <select aria-label="선택 기사 줄 간격" value={formatting.lineHeight||1.35}
          disabled={disabled} onChange={e=>onFormat({lineHeight:Number(e.target.value)})}
          className="rounded border border-slate-300 bg-white px-2 py-1.5">
          {[1,1.15,1.35,1.5,1.75,2].map(v=><option key={v} value={v}>{v}</option>)}
        </select>
      </label>
      <span className="text-[11px] text-slate-500">선택한 기사 전체에 적용</span>
    </div>}
  </div>;
}

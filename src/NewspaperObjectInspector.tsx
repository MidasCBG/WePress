import React,{useState} from 'react';
import {Copy,ClipboardPaste,MoveHorizontal} from 'lucide-react';
import {setSlotRectangle,type NewspaperSlot} from './lib/personalSlots';
import type {NewspaperDesign,ArticleFormatting} from './lib/personalDesign';

import type {ArticleAppearance,Part} from './lib/articleAppearance';
import type {EditorialArticle} from './lib/personalEditorial';
import {withEdit} from './lib/storyEdit';
type Properties={font:number;face?:string;ink?:string;style:ArticleFormatting;appearance:ArticleAppearance};
export default function NewspaperObjectInspector({
  slots,selected,selectedTitle,design,disabled,onSlotsChange,onDesignChange,story,appearance
}:{
  story?:EditorialArticle;appearance:ArticleAppearance;
  slots:NewspaperSlot[];selected:string|null;selectedTitle?:string;
  design:NewspaperDesign;disabled:boolean;
  onSlotsChange:(slots:NewspaperSlot[])=>void;
  onDesignChange:(design:NewspaperDesign)=>void;
}){
  const [copied,setCopied]=useState<Properties|null>(null);
  const [error,setError]=useState('');
  const slot=slots.find(s=>s.articleId===selected);
  if(!slot||!selected)return null;
  const style=design.articleStyles?.[selected]||{};
  const update=(field:'x'|'y'|'width'|'height',value:number)=>{
    if(disabled)return;
    try{
      const next=setSlotRectangle(slots,slot.slotId,{[field]:value});
      onSlotsChange(next);setError('');
    }catch(e){setError(e instanceof Error?e.message:String(e));}
  };
  const copyFormat=()=>setCopied({
    font:design.fonts[selected]||11,face:design.faces?.[selected],
    ink:design.ink?.[selected],style:{...style},appearance
  });
  const pasteFormat=()=>{
    if(!copied||disabled||!story)return;
    const faces={...design.faces},ink={...design.ink};
    if(copied.face)faces[selected]=copied.face;else delete faces[selected];
    if(copied.ink)ink[selected]=copied.ink;else delete ink[selected];
    // Offsets belong to the destination article, never to the copied text.
    const sections:ArticleAppearance['sections']={};
    for(const part of ['title','subtitle','content'] as Part[]){
      sections[part]={...copied.appearance.sections?.[part],ranges:appearance.sections?.[part]?.ranges??[]};
    }
    const next=withEdit(design,selected,{
      title:story.title,subtitle:story.subtitle,content:story.content,source:story.updatedAtToken,
      appearance:{...copied.appearance,sections}
    });
    onDesignChange({...next,faces,ink,
      fonts:{...design.fonts,[selected]:copied.font},
      articleStyles:{...design.articleStyles,[selected]:{...copied.style}}
    });
  };
  return <details open className="wp-fold rounded-lg border border-indigo-200 bg-white p-2">
    <summary className="cursor-pointer text-xs font-bold text-indigo-950">
      <MoveHorizontal size={14} className="inline mr-1"/> 기사 칸 위치·여백 · {selectedTitle||'기사'}
    </summary>
    <p className="mt-2 text-[11px] text-slate-600">신문 안에서 선택한 기사에만 적용합니다. 원고 내용·작성자는 변경하지 않습니다.</p>
    <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
      {([['x','왼쪽 위치'],['y','위쪽 위치'],['width','가로 폭'],['height','세로 높이']] as const)
        .map(([field,label])=><label key={field} className="text-[11px] font-semibold text-slate-700">
        {label} (%)
        <input key={slot.slotId+'-'+field+'-'+slot[field]}
          aria-label={label+' 퍼센트'} type="number" min={field==='width'||field==='height'?10:0}
          max="100" step="0.5" defaultValue={slot[field]}
          disabled={disabled}
          onBlur={e=>{
            const next=Number(e.currentTarget.value);
            if(Number.isFinite(next))update(field,next);
            else setError('위치와 크기를 숫자로 입력해 주세요.');
          }}
          onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}
          className="mt-1 block w-full rounded border border-slate-300 px-2 py-1.5 text-sm disabled:opacity-50"/>
      </label>)}
    </div>
    <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
      <label className="text-[11px] font-semibold text-slate-700">안쪽 여백
        <select value={style.paddingMm??2} disabled={disabled}
          onChange={e=>onDesignChange({...design,articleStyles:{...design.articleStyles,
            [selected]:{...style,paddingMm:Number(e.target.value)}}})}
          className="mt-1 block w-full rounded border p-1.5 text-xs">
          {Array.from({length:9},(_,i)=>i).map(n=><option key={n} value={n}>{n} mm</option>)}
        </select>
      </label>
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <button type="button" onClick={copyFormat} className="wp-secondary flex items-center gap-1">
        <Copy size={14}/> 기사 서식 복사
      </button>
      <button type="button" onClick={pasteFormat} disabled={!copied||disabled}
        className="wp-secondary flex items-center gap-1 disabled:opacity-40">
        <ClipboardPaste size={14}/> 선택 기사에 서식 붙여넣기
      </button>
      <span className="text-[11px] text-slate-500">기사 내용과 선택 구절의 서식은 유지합니다.</span>
    </div>
    {error&&<p role="alert" className="mt-2 text-xs font-semibold text-rose-800">{error}</p>}
  </details>;
}

import React,{useState} from 'react';
import {Copy,ClipboardPaste,MoveHorizontal} from 'lucide-react';
import {setSlotRectangle,type NewspaperSlot} from './lib/personalSlots';
import type {NewspaperDesign,ArticleFormatting} from './lib/personalDesign';

type Properties={font:number;face:string;ink:string;style:ArticleFormatting};
export default function NewspaperObjectInspector({
  slots,selected,selectedTitle,design,disabled,onSlotsChange,onDesignChange
}:{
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
  const change=(field:'font'|'face'|'ink'|'padding',value:string|number)=>{
    if(disabled)return;
    if(field==='font')onDesignChange({...design,fonts:{...design.fonts,[selected]:Number(value)}});
    else if(field==='face')onDesignChange({...design,faces:{...(design.faces||{}),[selected]:String(value)}});
    else if(field==='ink')onDesignChange({...design,ink:{...(design.ink||{}),[selected]:String(value)}});
    else onDesignChange({...design,articleStyles:{...(design.articleStyles||{}),
      [selected]:{...style,paddingMm:Number(value)}}});
  };
  const copyFormat=()=>setCopied({
    font:design.fonts[selected]||11,face:design.faces?.[selected]||'sans-serif',
    ink:design.ink?.[selected]||'#111827',style:{...style}
  });
  const pasteFormat=()=>{
    if(!copied||disabled)return;
    onDesignChange({...design,
      fonts:{...design.fonts,[selected]:copied.font},
      faces:{...(design.faces||{}),[selected]:copied.face},
      ink:{...(design.ink||{}),[selected]:copied.ink},
      articleStyles:{...(design.articleStyles||{}),[selected]:{...copied.style}}
    });
  };
  return <details className="rounded-lg border border-indigo-200 bg-white p-3" open>
    <summary className="cursor-pointer text-xs font-bold text-indigo-950">
      <MoveHorizontal size={14} className="inline mr-1"/> 선택 기사 속성 · {selectedTitle||'기사'}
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
      <label className="text-[11px] font-semibold text-slate-700">글자 크기
        <select value={design.fonts[selected]||11} disabled={disabled}
          onChange={e=>change('font',e.target.value)}
          className="mt-1 block w-full rounded border p-1.5 text-xs">
          {Array.from({length:11},(_,i)=>i+8).map(size=><option key={size} value={size}>{size} px</option>)}
        </select>
      </label>
      <label className="text-[11px] font-semibold text-slate-700">글꼴
        <select value={design.faces?.[selected]||'sans-serif'} disabled={disabled}
          onChange={e=>change('face',e.target.value)}
          className="mt-1 block w-full rounded border p-1.5 text-xs">
          <option value="sans-serif">고딕</option><option value="serif">명조</option>
          <option value="Noto Serif KR">본명조</option><option value="Georgia">Georgia</option>
          <option value="monospace">고정폭</option>
        </select>
      </label>
      <label className="text-[11px] font-semibold text-slate-700">글자색
        <select value={design.ink?.[selected]||'#111827'} disabled={disabled}
          onChange={e=>change('ink',e.target.value)}
          className="mt-1 block w-full rounded border p-1.5 text-xs">
          <option value="#111827">검정</option><option value="#1e3a8a">남색</option>
          <option value="#7c2d12">갈색</option><option value="#14532d">초록</option>
          <option value="#6b21a8">보라</option><option value="#be123c">진홍</option>
        </select>
      </label>
      <label className="text-[11px] font-semibold text-slate-700">안쪽 여백
        <select value={style.paddingMm??2} disabled={disabled}
          onChange={e=>change('padding',e.target.value)}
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
      <span className="text-[11px] text-slate-500">기사 내용은 복제하지 않습니다.</span>
    </div>
    {error&&<p role="alert" className="mt-2 text-xs font-semibold text-rose-800">{error}</p>}
  </details>;
}

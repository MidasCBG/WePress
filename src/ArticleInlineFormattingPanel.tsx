import React,{useEffect,useState} from 'react';
import {Bold,Italic,Underline} from 'lucide-react';
import {
  activeInlineMarks,inlineMatchRange,toggleArticleInlineStyle,
  setArticleInlineAppearance,INLINE_FONTS,
  type ArticleInlineMark,type InlineStyleKey
} from './lib/articleInlineFormatting';

type Story={id:string;title:string;content:string};
type Props={
  article:Story|null;marks?:ArticleInlineMark[];
  disabled:boolean;onChange:(marks:ArticleInlineMark[])=>void;
};
const ACTIONS:{key:InlineStyleKey;label:string;Icon:typeof Bold}[]=[
  {key:'bold',label:'굵게',Icon:Bold},
  {key:'italic',label:'기울임',Icon:Italic},
  {key:'underline',label:'밑줄',Icon:Underline}
];
/** Phase 3: apply formatting to an exact phrase, never edit student-authored text. */
export default function ArticleInlineFormattingPanel({article,marks,disabled,onChange}:Props){
  const [phrase,setPhrase]=useState('');
  const [occurrence,setOccurrence]=useState(1);
  const [notice,setNotice]=useState('');
  useEffect(()=>{setPhrase('');setOccurrence(1);setNotice('');},[article?.id]);
  const body=article?.content||'';
  const query=phrase.trim();
  let count=0;
  if(query){
    let at=0;
    while(count<50){
      const found=body.indexOf(query,at);
      if(found<0)break;
      count++;at=found+query.length;
    }
  }
  let selected:ArticleInlineMark|undefined;
  try{
    const range=inlineMatchRange(body,query,occurrence);
    selected=activeInlineMarks(body,marks).find(mark=>
      mark.start===range.start&&mark.end===range.end);
  }catch{/* Waiting for a valid phrase. */}
  const toggle=(key:InlineStyleKey)=>{
    if(!article||disabled)return;
    try{
      const next=toggleArticleInlineStyle(body,marks,query,occurrence,key);
      onChange(next);
      setNotice('구절 서식이 변경되었습니다. [신문 지면 저장] 또는 [저장 및 공유]를 눌러 반영하세요.');
    }catch(e:any){setNotice(e?.message||'서식 구절을 다시 확인해 주세요.');}
  };
  const setAppearance=(patch:{fontFace?:typeof INLINE_FONTS[number]|null;sizePct?:number|null})=>{
    if(!article||disabled)return;
    try{
      onChange(setArticleInlineAppearance(body,marks,query,occurrence,patch));
      setNotice('구절의 글꼴·크기를 변경했습니다. [배치 저장] 또는 [저장 및 공유]를 누르면 반영됩니다.');
    }catch(e:any){setNotice(e?.message||'구절 서식을 다시 확인해 주세요.');}
  };
  if(!article)return <div className="rounded-lg border border-dashed p-3 text-xs text-slate-500" aria-label="부분 서식">기사 영역을 선택하면 본문의 구절에 서식을 적용할 수 있습니다.</div>;
  return <section className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 space-y-2" aria-label="기사 일부 구절 서식">
    <div>
      <h4 className="text-xs font-extrabold text-indigo-950">기사 일부 꾸미기</h4>
      <p className="text-[11px] text-slate-600">원문은 바꾸지 않고 선택한 구절에만 글자 효과를 적용합니다.</p>
      <p className="text-[11px] font-semibold text-slate-800 truncate">{article.title||'제목 없음'}</p>
    </div>
    <label className="block text-xs font-bold text-slate-700">본문에서 꾸밀 구절
      <input type="text" value={phrase} maxLength={120} disabled={disabled}
        placeholder="예: 우리 반 친구들은"
        onChange={e=>{setPhrase(e.target.value);setOccurrence(1);setNotice('');}}
        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-xs disabled:opacity-50"/>
    </label>
    {count>1&&<label className="block text-xs font-bold text-slate-700">
      동일 구절 위치 ({count}곳)
      <select value={Math.min(occurrence,count)} onChange={e=>setOccurrence(Number(e.target.value))}
        className="ml-2 rounded border border-slate-300 bg-white p-1" disabled={disabled}>
        {Array.from({length:count},(_,index)=><option key={index} value={index+1}>{index+1}번째 구절</option>)}
      </select>
    </label>}
    <div className="flex flex-wrap gap-2">
      {ACTIONS.map(({key,label,Icon})=><button key={key} type="button"
        disabled={disabled||!count||occurrence>count}
        onClick={()=>toggle(key)} aria-pressed={selected?.[key]===true}
        className={'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-bold disabled:opacity-40 '+
          (selected?.[key]?'bg-indigo-900 text-white border-indigo-900':'border-indigo-200 bg-white text-indigo-900')}>
        <Icon size={14}/>{label}
      </button>)}
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <label className="text-xs font-bold text-slate-800">구절 글꼴
        <select aria-label="선택 구절 글꼴" value={selected?.fontFace||''}
          disabled={disabled||!count||occurrence>count}
          onChange={e=>setAppearance({fontFace:(e.target.value||null) as typeof INLINE_FONTS[number]|null})}
          className="mt-1 w-full rounded-lg border border-indigo-200 bg-white p-2 text-xs">
          <option value="">기존 글꼴 유지</option>
          {INLINE_FONTS.map(font=><option key={font} value={font}>{font==='sans-serif'?'고딕':font==='serif'?'명조':font==='Noto Serif KR'?'나눔명조 계열':font}</option>)}
        </select>
      </label>
      <label className="text-xs font-bold text-slate-800">구절 글자 크기
        <select aria-label="선택 구절 상대 글자 크기" value={selected?.sizePct||100}
          disabled={disabled||!count||occurrence>count}
          onChange={e=>setAppearance({sizePct:Number(e.target.value)})}
          className="mt-1 w-full rounded-lg border border-indigo-200 bg-white p-2 text-xs">
          {[80,90,100,110,120,130,140,150].map(size=><option key={size} value={size}>{size}%{size===100?' · 기본':''}</option>)}
        </select>
      </label>
    </div>
    {notice&&<p role="status" className="text-[11px] text-indigo-900">{notice}</p>}
    <p className="text-[11px] text-slate-500">기존 서식과 겹치는 구절은 먼저 해제해 주세요. 기사 본문이 변경되면 위치가 맞지 않는 서식은 안전하게 표시되지 않습니다. 최초 사용 시 선생님이 [내 저장 공간]에서 Firebase 보안 규칙·저장 확인을 다시 실행해야 새 서식이 저장될 수 있습니다.</p>
  </section>;
}

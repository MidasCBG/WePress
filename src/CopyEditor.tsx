import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {EditorialArticle} from './lib/personalEditorial';
import type {NewspaperDesign,StoryEdit} from './lib/personalDesign';
import {storyForPage} from './lib/storyEdit';
import {StoryFormatting,startSelection,styledText} from './StoryFormatting';
import {normalizeArticleAppearance,rebaseText,sectionStyle} from './lib/articleAppearance';
export function CopyEditor({article,design,close,apply,disabled}:{
  article:EditorialArticle;design:NewspaperDesign;close:()=>void;apply:(edit:StoryEdit|null)=>void;disabled:boolean
}){
  const [original]=useState(()=>storyForPage(article,design));
  const [text,setText]=useState(()=>({title:original.title,subtitle:original.subtitle,content:original.content}));
  const [appearance,setAppearance]=useState(()=>normalizeArticleAppearance(original.appearance));
  const [selection,select]=useState(startSelection);
  const modal=useRef<HTMLDialogElement>(null);
  const stale=article.updatedAtToken!==original.updatedAtToken;
  useEffect(()=>{modal.current?.showModal();},[]);
  return createPortal(<dialog className="wp-copy-dialog" ref={modal} aria-label="기사 직접 수정" onCancel={close}>
    <h2>기사 직접 수정</h2><p>기자의 원문을 보존하고 이 지면에 실을 기사를 고칩니다.</p>
    <StoryFormatting style={appearance} selection={selection} setSelection={select} onChange={setAppearance} disabled={disabled||stale}/>
    {(['title','subtitle','content'] as const).map(part=><label key={part}>{part==='title'?'표제':part==='subtitle'?'부제':'본문'}
      <textarea maxLength={part==='title'?200:part==='subtitle'?250:100000} rows={part==='content'?7:1} value={text[part]}
        onSelect={e=>select({part,start:e.currentTarget.selectionStart,end:e.currentTarget.selectionEnd})}
        onChange={e=>{const value=e.target.value;setAppearance(rebaseText(appearance,part,text[part],value));setText({...text,[part]:value});}}/>
      <div style={sectionStyle(appearance,part)}>{styledText(text[part],appearance.sections?.[part]?.ranges)}</div>
    </label>)}
    {stale&&<p role="alert">기자가 다시 제출했습니다. 닫고 새 원고를 확인하세요.</p>}
    <footer><button className="desk-action" onClick={close}>취소</button>
      {design.edits?.[article.id]&&<button className="desk-action" disabled={disabled||stale} onClick={()=>apply(null)}>기자 원문으로 복원</button>}
      <button className="desk-primary" disabled={disabled||stale||!text.title.trim()} onClick={()=>apply({...text,source:original.updatedAtToken,appearance})}>지면에 적용</button>
    </footer>
  </dialog>,document.body);
}

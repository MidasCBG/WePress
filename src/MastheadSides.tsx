import React,{useRef,useState} from 'react';
import {compressMastheadLogo,headText,HEAD_TEXT,type NewspaperDesign} from './lib/personalDesign';

type Head=NewspaperDesign['masthead'];
export default function MastheadSides({header,change,disabled}:{
  header:Head;change:(field:keyof Head,value:string)=>void;disabled:boolean
}){
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const active=useRef(!disabled);active.current=!disabled;
  const text=headText(header.rightImage);
  const picture=(left:boolean)=>{
    const key=left?'logoDataUrl':'rightImage',src=header[key],label=left?'왼쪽 마크':'오른쪽 이미지';
    return <div className="wp-head-upload">
      <label><span>{label}</span>
        <span className="wp-upload-action">{src?'이미지 교체':'이미지 선택'}</span>
        <input type="file" aria-label={label+' 선택'} accept="image/jpeg,image/png,image/webp"
          onChange={async e=>{
            const file=e.target.files?.[0];e.target.value='';if(!file)return;
            setBusy(true);setError('');
            try{const data=await compressMastheadLogo(file);if(active.current)change(key,data);}
            catch(e){setError((e as Error).message);}finally{setBusy(false);}
          }}/>
      </label>
      {src&&<div><img src={src} alt={label+' 미리보기'}/><button type="button" onClick={()=>change(key,'')}>{label} 삭제</button></div>}
    </div>
  };
  const switchSide=(toText:boolean)=>{
    if(toText===(text!==null))return;
    if((text??header.rightImage)&&!window.confirm('오른쪽 칸의 기존 내용을 지우고 바꿀까요?'))return;
    change('rightImage',toText?HEAD_TEXT:'');
  };
  return <fieldset className="wp-head-sides" disabled={disabled||busy}>
    <legend>신문 제목 양쪽</legend>
    {picture(true)}
    <div className="wp-side-switch" role="group" aria-label="오른쪽 칸 종류">
      <button type="button" aria-pressed={text===null} onClick={()=>switchSide(false)}>오른쪽 이미지</button>
      <button type="button" aria-pressed={text!==null} onClick={()=>switchSide(true)}>오른쪽 글</button>
    </div>
    {text===null?picture(false):<label>오른쪽 글
      <textarea rows={4} maxLength={80} value={text} placeholder="예) 제12호 · 6학년 1반" onChange={e=>{
        const v=e.target.value.split('\n').slice(0,5).join('\n');change('rightImage',HEAD_TEXT+v);
      }}/><small>최대 5줄 · {text.length}/80자</small></label>}
    {error&&<p role="alert">{error}</p>}
    <p>점선을 끌어 양쪽 칸의 너비를 조절하세요.</p>
  </fieldset>
}

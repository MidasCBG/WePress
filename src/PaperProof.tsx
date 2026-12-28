import React,{useLayoutEffect,useRef,useState} from 'react';
import PersonalPrintablePage,{personalPrintableCss} from './PersonalPrintablePage';
import type {NewspaperDesign} from './lib/personalDesign';
import {compressMastheadLogo} from './lib/personalDesign';

export function RightImage({header,change,disabled}:{header:NewspaperDesign['masthead'];change:(v:string)=>void;disabled:boolean}){
  const [error,setError]=useState('');
  return <div className="text-xs font-bold"><label>헤드 오른쪽 이미지
    <input type="file" className="block w-full my-1 text-xs" accept="image/jpeg,image/png,image/webp" disabled={disabled}
      onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;
        try{change(await compressMastheadLogo(file));setError('');}catch(e:any){setError(e.message);}}}/></label>
    {header.rightImage&&<button type="button" disabled={disabled} className="desk-action" onClick={()=>change('')}>오른쪽 이미지 삭제</button>}
    {error&&<p role="alert">{error}</p>}
    <p className="font-normal">점선을 끌어 마크와 이미지의 너비를 조절하세요.</p>
  </div>;
}
export function PaperProof({input,stamp=false,page=1,edit=false}:{
  input:React.ComponentProps<typeof PersonalPrintablePage>;stamp?:boolean;page?:number;edit?:boolean
}){
  const ref=useRef<HTMLDivElement>(null);
  const [scale,setScale]=useState(1);
  useLayoutEffect(()=>{
    const el=ref.current!;
    const update=()=>setScale(el.clientWidth/(210*96/25.4));
    const observer=new ResizeObserver(update);observer.observe(el);update();return ()=>observer.disconnect();
  },[]);
  return <div className={'wp-proof-page '+(edit?'is-edit':'')} ref={ref}>
    <style>{personalPrintableCss.replace(/@page[^}]+}/g,'')}</style>
    <div style={{width:'210mm',transformOrigin:'top left',transform:'scale('+scale+')'}}>
      <PersonalPrintablePage {...input} visiblePage={page}/>
    </div>
    {stamp&&<div className="wp-stamp" aria-label="발간 확정 도장"><span>발간<br/>확정</span></div>}
  </div>;
}
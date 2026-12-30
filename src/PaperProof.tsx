import React,{useLayoutEffect,useRef,useState} from 'react';
import PersonalPrintablePage,{personalPrintableCss} from './PersonalPrintablePage';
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
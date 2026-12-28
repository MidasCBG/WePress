import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import PersonalPrintablePage,{personalPrintableCss} from './PersonalPrintablePage';
import {readyForOutput,measuredOverflow} from './lib/personalPrintPreflight';

type PrintInput=React.ComponentProps<typeof PersonalPrintablePage>;
type Result=Record<string,'safe'|'overflow'|'error'>;

// Use the same print template for the unsaved layout, outside the canvas zoom.
// No snapshots are written to Firestore. Render only the page being edited.
export function usePrintFit(input:PrintInput,ready:boolean){
  const root=useRef<HTMLDivElement>(null);
  const [sample,setSample]=useState<PrintInput|null>(null);
  const [result,setResult]=useState<{input:PrintInput;values:Result}|null>(null);
  useEffect(()=>{
    if(!ready){setSample(null);return;}
    const timer=window.setTimeout(()=>setSample(input),140);
    return ()=>window.clearTimeout(timer);
  },[input,ready]);
  useEffect(()=>{
    const host:HTMLDivElement|null=root.current;
    if(!host||!sample)return;
    let stopped=false;
    let run=0;
    const check=async()=>{
      const sequence=++run;
      const values:Result={};
      // A missing image in one article must not mark other articles as unsafe.
      await Promise.all(Array.from(host.querySelectorAll<HTMLElement>('[data-print-article-id]')).map(async tile=>{
        const id=tile.dataset.printArticleId!;
        try{
          await readyForOutput(tile);
          if(tile.clientWidth&&tile.clientHeight)
            values[id]=measuredOverflow(tile,0)?'overflow':'safe';
        }catch{values[id]='error';}
      }));
      if(!stopped&&sequence===run)setResult({input:sample,values});
    };
    void check();
    document.fonts?.addEventListener('loadingdone',check);
    return ()=>{stopped=true;document.fonts?.removeEventListener('loadingdone',check);};
  },[sample]);
  const values:Result=ready&&result?.input===input?result.values:{};
  const probe=sample&&typeof document!=='undefined'?createPortal(
    <div ref={root} className="wp-print-probe" aria-hidden="true"
      style={{position:'fixed',top:0,left:0,width:'210mm',height:'297mm',visibility:'hidden',pointerEvents:'none',overflow:'hidden',contain:'strict'}}>
      <style>{personalPrintableCss.replace(/@page[^}]+}/g,'')}</style>
      <PersonalPrintablePage {...sample}/>
    </div>,document.body):null;
  return {values,probe};
}

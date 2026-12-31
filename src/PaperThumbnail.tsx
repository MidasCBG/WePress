import React,{useEffect,useRef,useState} from 'react';
import {collection,getDocsFromServer} from 'firebase/firestore';
import {loadReporterNames,type PersonalNewspaper,type TeacherFirestore} from './lib/personalFirestore';
import {loadEditorialSnapshot} from './lib/personalEditorial';
import {forgetCover,readCover,renderCover,saveLegacyCover} from './lib/paperCover';
import PersonalPrintablePage,{personalPrintableCss} from './PersonalPrintablePage';

// Only older issues without a saved cover need their original articles and media.
const rosters=new WeakMap<TeacherFirestore,Map<string,ReturnType<typeof loadReporterNames>>>();
async function legacyPage(ctx:TeacherFirestore,id:string,version:number,folderId?:string){
  const data=await loadEditorialSnapshot(ctx,id);
  if(data.status!=='PUBLISHED'||data.version!==version)throw Error('최신 목록을 확인해 주세요.');
  const assets=async(name:string,field:string)=>{
    const rows=await getDocsFromServer(collection(ctx.db,'teachers',ctx.uid,'newspapers',id,name));
    return Object.fromEntries(rows.docs.map(row=>[row.id,row.get(field)]));
  };
  // Share the class roster across old covers during this authenticated list visit.
  const byClass=rosters.get(ctx)??new Map<string,ReturnType<typeof loadReporterNames>>();
  rosters.set(ctx,byClass);
  const names=byClass.get(folderId||'')??loadReporterNames(ctx,folderId);
  byClass.set(folderId||'',names);
  const [reporterNames,photos,charts,imagePositions]=await Promise.all([names,
    assets('articleImages','dataUrl'),assets('articleCharts','charts'),assets('articleMedia','items')
  ]);
  return {data,reporterNames,photos,charts,imagePositions};
}
export default function PaperThumbnail({paper,ctx,onOpen}:{
  paper:PersonalNewspaper;ctx:TeacherFirestore;onOpen:()=>void;
}){
  const id=paper.id,version=paper.version||1;
  const host=useRef<HTMLDivElement>(null),source=useRef<HTMLDivElement>(null);
  const [page,setPage]=useState<Awaited<ReturnType<typeof legacyPage>>>();
  const [image,setImage]=useState('');
  const [attempt,retry]=useState(0);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    let stopped=false;
    const load=async()=>{
      try{
        const url=await readCover(ctx,id,version);
        if(stopped)return;
        if(url)setImage(url);
        else{
          const original=await legacyPage(ctx,id,version,paper.classFolderId);
          if(!stopped)setPage(original);
        }
      }catch{if(!stopped)setFailed(true);}
    };
    if(typeof IntersectionObserver==='undefined')void load();
    else{
      const observer=new IntersectionObserver(entries=>{
        if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();void load();}
      });
      observer.observe(host.current!);
      return ()=>{stopped=true;observer.disconnect();};
    }
    return ()=>{stopped=true;};
  },[ctx,id,version,attempt,paper.classFolderId]);
  useEffect(()=>{
    if(!page||!source.current)return;
    let stopped=false;
    void renderCover(source.current).then(url=>{
      if(stopped)return;
      setImage(url);setPage(undefined);
      void saveLegacyCover(ctx,id,version,url).catch(()=>{/* Retry on a later visit. */});
    }).catch(()=>{if(!stopped){setPage(undefined);setFailed(true);}});
    return ()=>{stopped=true;};
  },[ctx,id,version,page]);
  return <div ref={host} className="desk-thumbnail">
    {image?<button type="button" onClick={onOpen} aria-label={paper.title+' 첫 면 미리 보기에서 신문 열기'}>
      <img src={image} alt={paper.title+' 첫 면'} onError={()=>{setImage('');setFailed(true);}}/>
    </button>:failed?<button type="button" onClick={async()=>{
      setFailed(false);await forgetCover(ctx,id,version);retry(n=>n+1);
    }}>미리 보기 다시 시도</button>:<span>첫 면 불러오는 중…</span>}
    {page&&<div ref={source} aria-hidden="true" style={{position:'fixed',left:'-15000px',top:0,width:'210mm',pointerEvents:'none'}}>
      <style>{personalPrintableCss}</style>
      <PersonalPrintablePage {...page} visiblePage={1}/>
    </div>}
  </div>;
}

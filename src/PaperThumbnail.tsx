import React,{useState} from 'react';
import {collection,getDocsFromServer} from 'firebase/firestore';
import type {PersonalNewspaper,TeacherFirestore} from './lib/personalFirestore';
import {loadEditorialSnapshot} from './lib/personalEditorial';
import PersonalPrintablePage,{personalPrintableCss} from './PersonalPrintablePage';

async function cover(ctx:TeacherFirestore,id:string){
  const data=await loadEditorialSnapshot(ctx,id);
  if(data.status!=='PUBLISHED')throw Error('최신 목록을 확인해 주세요.');
  const assets=async(name:string,field:string)=>{
    const rows=await getDocsFromServer(collection(ctx.db,'teachers',ctx.uid,'newspapers',id,name));
    return Object.fromEntries(rows.docs.map(row=>[row.id,row.get(field)]));
  };
  const [photos,charts,imagePositions]=await Promise.all([
    assets('articleImages','dataUrl'),assets('articleCharts','charts'),assets('articleMedia','items')
  ]);
  return {data,photos,charts,imagePositions};
}
export default function PaperThumbnail({paper,connect}:{paper:PersonalNewspaper;connect:()=>Promise<TeacherFirestore>}){
  const [page,setPage]=useState<Awaited<ReturnType<typeof cover>>>();
  const [label,setLabel]=useState('첫 면 미리 보기');
  async function load(){
    setLabel('불러오는 중…');
    try{setPage(await cover(await connect(),paper.id));}
    catch{setLabel('미리 보기 다시 시도');}
  }
  if(!page)return <button className="desk-preview" type="button" disabled={label==='불러오는 중…'} onClick={load}>{label}</button>;
  return <div className="desk-thumbnail" aria-label={paper.title+' 첫 면 미리 보기'}>
    <style>{personalPrintableCss}</style>
    <div style={{zoom:.27}}><PersonalPrintablePage {...page}/></div>
  </div>;
}

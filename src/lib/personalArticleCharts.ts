/** Student-owned result images, separated from article text and photos. */
import {collection,doc,getDoc,getDocs,runTransaction,serverTimestamp} from 'firebase/firestore';
import type {StudentPersonalContext} from './personalStudent';
import type {TeacherFirestore} from './personalFirestore';

export type ArticleChart={id:string;title:string;imageData:string};
export type ArticleChartDocument={authorUid:string;charts:ArticleChart[]};
const validPng=(value:string)=>typeof value==='string'&&value.length<=240000
  &&/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
export async function saveMyArticleChart(
  ctx:StudentPersonalContext,title:string,imageData:string
):Promise<ArticleChart>{
  const name=title.trim().slice(0,120);
  if(!name||!validPng(imageData))throw Error('설문 결과 이미지가 너무 크거나 PNG 형식이 아닙니다.');
  const ref=doc(ctx.db,'teachers',ctx.link.teacherUid,'newspapers',ctx.paperId,'articleCharts',ctx.uid);
  const chart={id:'chart-'+crypto.randomUUID(),title:name,imageData};
  await runTransaction(ctx.db,async tx=>{
    const previous=await tx.get(ref);
    const charts=Array.isArray(previous.data()?.charts)?previous.data()!.charts as ArticleChart[]:[];
    if(charts.length>=4)throw Error('기사 하나에 설문 결과는 최대 4개까지 저장할 수 있습니다.');
    const next=[...charts,chart];
    if(JSON.stringify(next).length>700000)
      throw Error('설문 이미지 저장 공간이 부족합니다. 이전 그래프를 정리해 주세요.');
    tx.set(ref,{authorUid:ctx.uid,charts:next,updatedAt:serverTimestamp()});
  });
  return chart;
}
export async function listMyArticleCharts(ctx:StudentPersonalContext):Promise<ArticleChart[]>{
  const ref=doc(ctx.db,'teachers',ctx.link.teacherUid,'newspapers',ctx.paperId,'articleCharts',ctx.uid);
  const snap=await getDoc(ref);
  return snap.exists()&&Array.isArray(snap.data().charts)?snap.data().charts as ArticleChart[]:[];
}
export async function listTeacherArticleCharts(
  ctx:TeacherFirestore,paperId:string
):Promise<Record<string,ArticleChart[]>>{
  const all=await getDocs(collection(ctx.db,'teachers',ctx.uid,'newspapers',paperId,'articleCharts'));
  return Object.fromEntries(all.docs.map(d=>[d.id,Array.isArray(d.data().charts)?d.data().charts:[]]));
}

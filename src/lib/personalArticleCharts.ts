/** Keep V13's existing photo and supplementary image documents readable. */
import {defaultImagePosition,validateImagePositions,type ArticleImagePosition} from './articleImagePositions';
import {validatePreviewImageData} from './personalPhotos';
export const SECOND_PHOTO='photo-2';
import {collection,doc,getDoc,getDocs,runTransaction,serverTimestamp} from 'firebase/firestore';
import type {StudentPersonalContext} from './personalStudent';
import type {TeacherFirestore} from './personalFirestore';

export type ArticleChart={id:string;title:string;imageData:string;kind?:'photo'|'chart'};
export type ArticleChartDocument={authorUid:string;charts:ArticleChart[]};
const validPng=(value:string)=>typeof value==='string'&&value.length<=240000
  &&/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
export function surveyImage(title:string,imageData:string):ArticleChart{
  const name=title.trim().slice(0,120);
  if(!name||!validPng(imageData))throw Error('설문 그래프가 너무 큽니다. 보기 수를 줄여 주세요.');
  return {id:'chart-'+crypto.randomUUID(),title:name,imageData,kind:'chart'};
}

export function updateAttachments(previous:ArticleChart[],key:string,image:ArticleChart|null){
  if(image){
    if(image.id!==key)throw Error('이미지 번호를 확인해 주세요.');
    if(key===SECOND_PHOTO)validatePreviewImageData(image.imageData);
    else if(!/^chart-[a-zA-Z0-9_-]{1,80}$/.test(key)||!validPng(image.imageData))
      throw Error('설문 그래프를 확인해 주세요.');
  }
  const rest=previous.filter(v=>v.id!==key);
  // Never discard old issues with 3 or 4 graphs.
  if(image&&key!==SECOND_PHOTO&&rest.filter(v=>v.id!==SECOND_PHOTO).length>=2)
    throw Error('설문 그래프는 두 개까지 넣을 수 있어요. 먼저 기존 그래프를 삭제해 주세요.');
  const next=image?[...rest,image]:rest;
  if(next.length>4||new TextEncoder().encode(JSON.stringify(next)).length>700000)
    throw Error('첨부 공간이 부족합니다. 기존 그래프를 정리해 주세요.');
  return next;
}

// Commit the image and its paragraph anchor together. Never replace another device's placements.
export async function changeAttachment(ctx:StudentPersonalContext,key:string,image:ArticleChart|null,
  positions:ArticleImagePosition[],body:string,withPhoto:boolean,anchor:number|null){
  const path=['teachers',ctx.link.teacherUid,'newspapers',ctx.paperId] as const;
  const ref=doc(ctx.db,...path,'articleCharts',ctx.uid);
  const placement=doc(ctx.db,...path,'articleMedia',ctx.uid);
  const first=key==='photo';
  if(first&&image)validatePreviewImageData(image.imageData);
  return runTransaction(ctx.db,async tx=>{
    const [stored,media]=await Promise.all([tx.get(ref),tx.get(placement)]);
    const previous:ArticleChart[]=stored.data()?.charts||[];
    const next=first?previous:updateAttachments(previous,key,image);
    const keys=[...((first?!!image:withPhoto)?['photo']:[]),...next.map(v=>v.id)];
    const server:ArticleImagePosition[]=media.data()?.items||[];
    const items=server.filter(v=>v.key!==key);
    if(image){
      const old=server.find(v=>v.key===key)||positions.find(v=>v.key===key);
      const position=old||defaultImagePosition(key,body);
      items.push(old||anchor===null?position:{...position,afterParagraph:anchor+1});
    }
    const count=body.split('\n').length;
    const safe=validateImagePositions(items.map(v=>({...v,afterParagraph:Math.min(count,v.afterParagraph)})),body,keys);
    if(first){
      const photo=doc(ctx.db,...path,'articleImages',ctx.uid);
      if(image)tx.set(photo,{dataUrl:image.imageData,updatedAt:serverTimestamp()});
      else tx.delete(photo);
    }else if(next.length)tx.set(ref,{authorUid:ctx.uid,charts:next,updatedAt:serverTimestamp()});
    else if(previous.length)tx.delete(ref);
    tx.set(placement,{items:safe,updatedAt:serverTimestamp()});
    return {next,safe};
  });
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

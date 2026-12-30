/** Journalist-controlled anchoring for images within an article.
 * The image bytes remain in articleImages/articleCharts, separately from layout.
 * Paragraph anchors are stable when a paper slot is resized: they are NOT x/y
 * coordinates. Editors must not modify these student-authored positions.
 */
import {collection,doc,getDoc,getDocs,setDoc,serverTimestamp} from 'firebase/firestore';
import type {StudentPersonalContext} from './personalStudent';
import type {TeacherFirestore} from './personalFirestore';

export type ArticleImageFlow='WRAP'|'ROW';
import {checkedAnchor,type MediaAnchor} from './mediaAnchor';
export type ArticleImagePosition=MediaAnchor & {
  key:string;afterParagraph:number;flow:ArticleImageFlow;
  side:'left'|'right';gap:number;width:number;
};
export type ArticleImagePositionMap=Record<string,ArticleImagePosition>;
const idOk=(key:string)=>key==='photo'||key==='photo-2'||/^chart-[a-zA-Z0-9_-]{1,80}$/.test(key);
export const paragraphs=(content:string)=>String(content||'').split('\n');
export const defaultImagePosition=(key:string,body:string):ArticleImagePosition=>({
  key,afterParagraph:paragraphs(body).length,flow:'ROW',side:'left',gap:8,width:75
});
export function validateImagePositions(
  input:ArticleImagePosition[],body:string,allowedKeys:string[]
):ArticleImagePosition[]{
  if(!Array.isArray(input)||input.length>5)throw Error('기사의 사진·설문 이미지 위치는 최대 5개까지 저장할 수 있습니다.');
  const allowed=new Set(allowedKeys);
  const seen=new Set<string>();
  return input.map(item=>{
    if(!item||!idOk(item.key)||!allowed.has(item.key)||seen.has(item.key))
      throw Error('첨부하지 않은 이미지 또는 중복된 이미지입니다.');
    seen.add(item.key);
    if(!Number.isInteger(item.afterParagraph)||item.afterParagraph<0||
      item.afterParagraph>paragraphs(body).length)
      throw Error('기사 내 이미지 위치가 잘못되었습니다.');
    if(!['ROW','WRAP'].includes(item.flow)||
       !['left','right'].includes(item.side)||
       !Number.isInteger(item.gap)||item.gap<0||item.gap>32||
       !Number.isInteger(item.width)||item.width<25||item.width>100)
      throw Error('이미지 줄 배치 및 간격을 확인해 주세요.');
    return {key:item.key,afterParagraph:item.afterParagraph,flow:item.flow,
      side:item.side,gap:item.gap,width:item.width,...checkedAnchor(item)};
  });
}
const positionDoc=(ctx:StudentPersonalContext)=>
  doc(ctx.db,'teachers',ctx.link.teacherUid,'newspapers',ctx.paperId,'articleMedia',ctx.uid);

export async function loadMyImagePositions(ctx:StudentPersonalContext):Promise<ArticleImagePosition[]>{
  const snap=await getDoc(positionDoc(ctx));
  const data=snap.exists()?snap.data()?.items:null;
  return Array.isArray(data)?data as ArticleImagePosition[]:[];
}
export async function saveMyImagePositions(
  ctx:StudentPersonalContext,items:ArticleImagePosition[],body:string,allowedKeys:string[]
){
  const safe=validateImagePositions(items,body,allowedKeys);
  await setDoc(positionDoc(ctx),{items:safe,updatedAt:serverTimestamp()});
}
export async function listTeacherImagePositions(ctx:TeacherFirestore,paperId:string){
  const snaps=await getDocs(collection(ctx.db,'teachers',ctx.uid,'newspapers',paperId,'articleMedia'));
  return Object.fromEntries(snaps.docs.map(d=>[d.id,Array.isArray(d.data().items)?
    d.data().items as ArticleImagePosition[]:[]])) as Record<string,ArticleImagePosition[]>;
}
export function mapPositions(items:ArticleImagePosition[]):ArticleImagePositionMap{
  return Object.fromEntries(items.filter(item=>item&&typeof item.key==='string')
    .map(item=>[item.key,item])) as ArticleImagePositionMap;
}

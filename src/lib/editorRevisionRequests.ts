/** Editing board request: editor asks the original reporter for revisions.
 * Original articles and reporter-owned image placements are never changed here.
 */
import {doc,getDoc,onSnapshot,setDoc,updateDoc,serverTimestamp,type Unsubscribe} from 'firebase/firestore';
import type {StudentPersonalContext} from './personalStudent';
export type EditorRevisionRequest={
  editorUid:string;articleUid:string;message:string;status:'OPEN'|'RESOLVED';
  createdAt?:unknown;resolvedAt?:unknown;
};
const refFor=(ctx:StudentPersonalContext,uid:string)=>
  doc(ctx.db,'teachers',ctx.link.teacherUid,'newspapers',ctx.paperId,'editorRevisionRequests',uid);

export async function sendEditorRevisionRequest(ctx:StudentPersonalContext,articleUid:string,message:string){
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(articleUid))throw Error('기사 번호가 올바르지 않습니다.');
  const trimmed=message.trim();
  if(trimmed.length>2000)throw Error('수정 요청 사유는 최대 2,000자까지 입력할 수 있습니다.');
  // Existing teacher-owned Spark rules require a non-empty message.
  // An omitted optional reason is recorded as a neutral request summary.
  const text=trimmed||'기사 수정을 요청합니다.';
  if(articleUid===ctx.uid)throw Error('자신이 작성한 기사에는 수정 요청을 보낼 수 없습니다.');
  const target=refFor(ctx,articleUid),previous=await getDoc(target);
  if(previous.exists()&&previous.data().status==='OPEN')
    throw Error('이미 진행 중인 수정 요청이 있습니다. 기자가 다시 제출한 뒤 요청할 수 있습니다.');
  await setDoc(target,{editorUid:ctx.uid,articleUid,message:text,status:'OPEN',createdAt:serverTimestamp()});
}
export function watchMyEditorRevision(ctx:StudentPersonalContext,onUpdate:(value:EditorRevisionRequest|null)=>void,
  onError:(error:Error)=>void):Unsubscribe{
  return onSnapshot(refFor(ctx,ctx.uid),snap=>onUpdate(snap.exists()?snap.data() as EditorRevisionRequest:null),onError);
}
export async function resolveMyEditorRevision(ctx:StudentPersonalContext){
  const ref=refFor(ctx,ctx.uid),record=await getDoc(ref);
  if(record.exists()&&record.data().status==='OPEN')
    await updateDoc(ref,{status:'RESOLVED',resolvedAt:serverTimestamp()});
}

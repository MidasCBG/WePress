/** Reporter revision permission workflow.
 *
 * PENDING: submitted reporter asks to edit; editor may approve.
 * APPROVED: ONLY the reporter can edit their own article and attachments.
 * CLOSED: atomically returned to locked state with the resubmitted article.
 */
import {
  collection,doc,onSnapshot,runTransaction,serverTimestamp,
  type Unsubscribe
} from 'firebase/firestore';
import type {StudentPersonalContext} from './personalStudent';

export type ArticleUnlockRequest={
  reporterUid:string;
  status:'PENDING'|'APPROVED'|'CLOSED';
  message:string;
  requestedAt?:unknown;
  approvedAt?:unknown;
  closedAt?:unknown;
  approvedBy?:string;
};
export function articleUnlockRef(ctx:StudentPersonalContext,reporterUid=ctx.uid){
  return doc(ctx.db,'teachers',ctx.link.teacherUid,'newspapers',ctx.paperId,
    'articleUnlockRequests',reporterUid);
}
export function watchMyArticleUnlock(
  ctx:StudentPersonalContext,onValue:(v:ArticleUnlockRequest|null)=>void,
  onError:(error:Error)=>void
):Unsubscribe{
  return onSnapshot(articleUnlockRef(ctx),s=>
    onValue(s.exists()?s.data() as ArticleUnlockRequest:null),onError);
}
export function watchArticleUnlockRequests(ctx:StudentPersonalContext,
  onValue:(items:ArticleUnlockRequest[])=>void,onError:(error:Error)=>void
):Unsubscribe{
  return onSnapshot(collection(ctx.db,'teachers',ctx.link.teacherUid,
    'newspapers',ctx.paperId,'articleUnlockRequests'),
    snap=>onValue(snap.docs.map(d=>d.data() as ArticleUnlockRequest)),onError);
}
export async function requestArticleUnlock(ctx:StudentPersonalContext,message:string){
  const text=message.trim();
  if(!text||text.length>500)throw Error('수정 사유를 1~500자로 입력해 주세요.');
  const articleRef=doc(ctx.db,'teachers',ctx.link.teacherUid,'newspapers',ctx.paperId,'articles',ctx.uid);
  const ref=articleUnlockRef(ctx);
  await runTransaction(ctx.db,async tx=>{
    const [article,previous]=await Promise.all([tx.get(articleRef),tx.get(ref)]);
    if(!article.exists()||article.data().submitted!==true)
      throw Error('기사를 제출한 후 수정 허가를 요청할 수 있습니다.');
    if(previous.exists()&&['PENDING','APPROVED'].includes(previous.data().status))
      throw Error('이미 처리 중인 수정 요청이 있습니다.');
    tx.set(ref,{reporterUid:ctx.uid,status:'PENDING',
      message:text,requestedAt:serverTimestamp()});
  });
}
export async function approveArticleUnlock(ctx:StudentPersonalContext,reporterUid:string){
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(reporterUid))throw Error('기자 계정이 올바르지 않습니다.');
  const ref=articleUnlockRef(ctx,reporterUid);
  const assignmentRef=doc(ctx.db,'teachers',ctx.link.teacherUid,'editorAssignments',ctx.paperId);
  await runTransaction(ctx.db,async tx=>{
    const [request,assignment]=await Promise.all([tx.get(ref),tx.get(assignmentRef)]);
    if(!assignment.exists()||assignment.data().editorUid!==ctx.uid)
      throw Error('현재 편집장만 수정 허가를 승인할 수 있습니다.');
    if(!request.exists()||request.data().status!=='PENDING')
      throw Error('승인 대기 중인 수정 요청이 없습니다.');
    tx.update(ref,{status:'APPROVED',approvedBy:ctx.uid,approvedAt:serverTimestamp()});
  });
}

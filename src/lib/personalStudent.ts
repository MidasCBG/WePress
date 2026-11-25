import { getApps, initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import {
  doc, getDoc, runTransaction, setDoc, serverTimestamp
} from 'firebase/firestore';
import { getFirestore } from 'firebase/firestore';
import { parseInvitationLink, type InvitationLink } from './personalInvitations';

export type StudentPersonalContext={
  link:InvitationLink;
  uid:string;
  db:ReturnType<typeof getFirestore>;
  paperId:string;
  invitationId:string;
};

function studentApp(link:InvitationLink){
  const name='wepress-invited-student-'+link.projectId;
  return getApps().find(app=>app.name===name)||initializeApp({
    projectId:link.projectId,appId:link.appId,
    apiKey:link.apiKey,authDomain:link.authDomain,
  },name);
}

/**
 * An invitation URL is a single-use capability, not a regular four-digit
 * newspaper code. The anonymous Firebase account claims it atomically.
 * Rules verify the claim and bind all future access to that Firebase UID.
 */
const pendingClaims=new Map<string,Promise<StudentPersonalContext>>();
export function claimPersonalInvitation(encoded:string):Promise<StudentPersonalContext>{
  const existing=pendingClaims.get(encoded);
  if(existing)return existing;
  const task=claimPersonalInvitationOnce(encoded).catch(error=>{
    pendingClaims.delete(encoded);
    throw error;
  });
  pendingClaims.set(encoded,task);
  return task;
}
async function claimPersonalInvitationOnce(
  encoded:string
):Promise<StudentPersonalContext>{
  const link=parseInvitationLink(encoded);
  const app=studentApp(link);
  const auth=getAuth(app);
  // Restore the persisted anonymous identity before attempting a new sign-in.
  // Otherwise a refresh can create a new UID and make the claimed invite unusable.
  await auth.authStateReady();
  const user=auth.currentUser?.isAnonymous?auth.currentUser
    :(await signInAnonymously(auth)).user;
  if(!user.isAnonymous)throw Error('학생 전용 익명 인증으로 입장해야 합니다.');
  const db=getFirestore(app);
  const inviteRef=doc(db,'teachers',link.teacherUid,'invitations',link.inviteId);
  const invite=await runTransaction(db,async tx=>{
    const snapshot=await tx.get(inviteRef);
    if(!snapshot.exists())throw Error('초대가 없거나 만료되었습니다.');
    const record=snapshot.data();
    if(record.status==='claimed' && record.studentUid===user.uid)return record;
    if(record.status!=='open' || record.studentUid!==null ||
       !record.expiresAt?.toMillis ||
       record.expiresAt.toMillis()<=Date.now())
      throw Error('이미 사용했거나 만료된 초대 링크입니다.');
    if(record.projectId!==link.projectId||record.teacherUid!==link.teacherUid)
      throw Error('초대 정보의 소유자가 일치하지 않습니다.');
    tx.update(inviteRef,{status:'claimed',studentUid:user.uid});
    return {...record,status:'claimed',studentUid:user.uid};
  });
  if(!invite.accessExpiresAt?.toMillis || invite.accessExpiresAt.toMillis()<=Date.now())
    throw Error('학생 이용 기간이 만료되었습니다. 교사에게 새 초대를 요청하세요.');
  const accessRef=doc(db,'teachers',link.teacherUid,'studentAccess',user.uid);
  const existing=await getDoc(accessRef);
  if(existing.exists()){
    if(existing.data().invitationId!==link.inviteId ||
       existing.data().newspaperId!==invite.newspaperId ||
       existing.data().active!==true)
      throw Error('이 학생 계정은 이미 다른 신문사에 연결되어 있거나 접속이 종료됐습니다.');
  }else{
    await setDoc(accessRef,{
      invitationId:link.inviteId,
      newspaperId:invite.newspaperId,
      active:true,expiresAt:invite.accessExpiresAt
    });
  }
  const paper=await getDoc(doc(db,'teachers',link.teacherUid,'publicPapers',invite.newspaperId));
  if(!paper.exists())throw Error('신문사 자료를 읽을 권한이 없습니다.');
  return {link,uid:user.uid,db,paperId:invite.newspaperId,invitationId:link.inviteId};
}

export async function getMyPersonalArticle(ctx:StudentPersonalContext){
  const ref=doc(ctx.db,'teachers',ctx.link.teacherUid,
    'newspapers',ctx.paperId,'articles',ctx.uid);
  const snapshot=await getDoc(ref);
  return snapshot.exists()?snapshot.data() as {
    title:string;subtitle?:string;content:string;submitted:boolean;teacherFeedback?:string
  }:null;
}

export async function saveMyPersonalArticle(ctx:StudentPersonalContext,values:{
  title:string;subtitle?:string;content:string;submitted:boolean
}):Promise<void>{
  const title=values.title.trim();
  if(!title||title.length>200)throw Error('기사 제목은 1~200자로 입력해 주세요.');
  const subtitle=(values.subtitle||'').trim();
  if(subtitle.length>250)throw Error('부제목은 최대 250자까지 입력할 수 있습니다.');
  if(values.content.length>100000)throw Error('본문은 100,000자 이하여야 합니다.');
  await setDoc(doc(ctx.db,'teachers',ctx.link.teacherUid,
    'newspapers',ctx.paperId,'articles',ctx.uid),{
    authorUid:ctx.uid,title,subtitle,content:values.content,
    submitted:Boolean(values.submitted),updatedAt:serverTimestamp()
  },{merge:true});
}

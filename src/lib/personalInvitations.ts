/**
 * Teacher-authorized, one-use invitation to a specific personal newspaper.
 * Invite URLs contain public Firebase web configuration and a high-entropy
 * capability; possession of the link allows exactly one anonymous Firebase
 * account to claim the invitation. Never use four-digit class codes here.
 */
import { collection, doc, getDoc, getDocs, runTransaction, Timestamp } from 'firebase/firestore';
import { type TeacherFirestore } from './personalFirestore';
import { type FirebaseConnection } from './firebaseProvisioning';

export type StudentInvitation = {
  projectId:string; teacherUid:string; schoolId:string; classFolderId:string;
  newspaperId:string; studentUid:string|null; status:'open'|'claimed'|'revoked';
  expiresAt:Timestamp;
  accessExpiresAt:Timestamp;
};

export async function createStudentInvitation(
  ctx:TeacherFirestore,
  paperId:string,
  ttlHours=24,
):Promise<string>{
  if(!Number.isInteger(ttlHours)||ttlHours<1||ttlHours>72)
    throw Error('초대 유효시간은 1~72시간이어야 합니다.');
  const ref=doc(ctx.db,'teachers',ctx.uid,'newspapers',paperId);
  const paper=await getDoc(ref);
  if(!paper.exists()||!paper.data().classFolderId)
    throw Error('학급 보관함에 연결된 신문사를 선택해야 합니다.');
  const invitation=doc(collection(ctx.db,'teachers',ctx.uid,'invitations'));
  const item:StudentInvitation={
    projectId:ctx.projectId,teacherUid:ctx.uid,
    schoolId:paper.data().schoolId,classFolderId:paper.data().classFolderId,
    newspaperId:paperId,status:'open',studentUid:null,
    expiresAt:Timestamp.fromMillis(Date.now()+ttlHours*3600000),
    accessExpiresAt:Timestamp.fromMillis(Date.now()+90*24*3600000),
  };
  await runTransaction(ctx.db,async tx=>{
    const current=await tx.get(ref);
    if(!current.exists()||current.get('classFolderId')!==item.classFolderId||
      ['DELETED','ARCHIVED','PUBLISHED'].includes(current.get('status')))throw Error('종료된 신문사에는 초대할 수 없습니다.');
    tx.set(invitation,item);
  });
  return invitation.id;
}

export type InvitationLink = {
  projectId:string;appId:string;apiKey:string;authDomain:string;
  teacherUid:string;inviteId:string;
};

export function makeInvitationLink(
  connection:FirebaseConnection,teacherUid:string,inviteId:string
):string{
  const data:InvitationLink={
    projectId:connection.projectId,appId:connection.appId,apiKey:connection.apiKey,
    authDomain:connection.authDomain,teacherUid,inviteId,
  };
  const bytes=new TextEncoder().encode(JSON.stringify(data));
  let binary='';
  for(const n of bytes)binary+=String.fromCharCode(n);
  const base64=btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  return location.origin+location.pathname+'#join='+base64;
}

export function parseInvitationLink(value:string):InvitationLink{
  if(!/^[A-Za-z0-9_-]{16,2000}$/.test(value))throw Error('초대 링크가 올바르지 않습니다.');
  const binary=atob(value.replace(/-/g,'+').replace(/_/g,'/'));
  const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
  const obj=JSON.parse(new TextDecoder().decode(bytes));
  const fields=['projectId','appId','apiKey','authDomain','teacherUid','inviteId'];
  if(fields.some(k=>typeof obj[k]!=='string'||!obj[k]||obj[k].length>256))
    throw Error('초대 링크에 필요한 정보가 없습니다.');
  if(!/^[a-z0-9-]{6,30}$/.test(obj.projectId) || !/^[A-Za-z0-9]{16,36}$/.test(obj.inviteId))
    throw Error('프로젝트 또는 초대 정보가 올바르지 않습니다.');
  if(!obj.authDomain.endsWith('.firebaseapp.com'))
    throw Error('Firebase 로그인 도메인이 올바르지 않습니다.');
  return obj as InvitationLink;
}

export type TeacherInvitationRecord=StudentInvitation&{id:string};

/** Only the authenticated teacher may enumerate issued invitations. */
export async function listStudentInvitations(
  ctx:TeacherFirestore,paperId:string
):Promise<TeacherInvitationRecord[]>{
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(paperId))throw Error('잘못된 신문사 식별자입니다.');
  const snapshot=await getDocs(collection(ctx.db,'teachers',ctx.uid,'invitations'));
  return snapshot.docs
    .filter(item=>item.data().newspaperId===paperId)
    .map(item=>({...item.data(),id:item.id} as TeacherInvitationRecord))
    .sort((a,b)=>b.expiresAt.toMillis()-a.expiresAt.toMillis());
}

/** Revoke a pending invite, or atomically revoke the enrolled student's access. */
export async function revokeStudentInvitation(
  ctx:TeacherFirestore,paperId:string,invitationId:string
):Promise<void>{
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(paperId)||
     !/^[A-Za-z0-9_-]{1,128}$/.test(invitationId))
    throw Error('초대 식별자가 올바르지 않습니다.');
  const ref=doc(ctx.db,'teachers',ctx.uid,'invitations',invitationId);
  await runTransaction(ctx.db,async tx=>{
    const invite=await tx.get(ref);
    if(!invite.exists()||invite.data().newspaperId!==paperId)
      throw Error('이 신문사에 속한 초대 링크가 아닙니다.');
    const uid=invite.data().studentUid;
    const accessRef=typeof uid==='string'&&uid
      ?doc(ctx.db,'teachers',ctx.uid,'studentAccess',uid):null;
    const access=accessRef?await tx.get(accessRef):null;
    if(accessRef&&access?.exists()&&access.data()?.invitationId!==invitationId)
      throw Error('다른 초대와 연결된 학생 세션입니다. 별도로 확인이 필요합니다.');
    tx.update(ref,{status:'revoked'});
    if(accessRef&&access?.exists())tx.update(accessRef,{active:false});
  });
}

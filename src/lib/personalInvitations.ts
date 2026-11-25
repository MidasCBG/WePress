/**
 * Teacher-authorized, one-use invitation to a specific personal newspaper.
 * Invite URLs contain public Firebase web configuration and a high-entropy
 * capability; possession of the link allows exactly one anonymous Firebase
 * account to claim the invitation. Never use four-digit class codes here.
 */
import { collection, doc, getDoc, setDoc, Timestamp, updateDoc } from 'firebase/firestore';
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
  await setDoc(invitation,item);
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

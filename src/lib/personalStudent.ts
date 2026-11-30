import { getApps, initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import {
  doc, getDoc, getDocFromServer, runTransaction, setDoc, serverTimestamp
} from 'firebase/firestore';
import { getFirestore } from 'firebase/firestore';
import { parseInvitationLink, type InvitationLink } from './personalInvitations';
import {normalizeArticleAppearance,type ArticleAppearance} from './articleAppearance';
import {validateArticleInlineMarks,type ArticleInlineMark} from './articleInlineFormatting';
import {normalizeParagraphAlignments,type ParagraphAlignment} from './reporterFormatting';

export type StudentPersonalContext={
  link:InvitationLink;
  uid:string;
  db:ReturnType<typeof getFirestore>;
  paperId:string;
  invitationId:string;
  classroom?:{schoolId:string;schoolName:string;year:number;grade:number;classNum:number;folderId?:string};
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
  const classroomData=paper.data();
  // Class data is displayed only after the invitation is claimed and verified.
  const classroom=typeof classroomData.schoolId==='string' &&
    Number.isInteger(classroomData.year) &&
    Number.isInteger(classroomData.grade) &&
    Number.isInteger(classroomData.classNum)
    ?{schoolId:classroomData.schoolId,schoolName:String(classroomData.schoolName||''),
      year:classroomData.year as number,grade:classroomData.grade as number,
      classNum:classroomData.classNum as number}:undefined;
  return {link,uid:user.uid,db,paperId:invite.newspaperId,
    invitationId:link.inviteId,classroom};
}

/** Stable revision token, precise to Firestore nanoseconds. */
export function articleRevisionToken(value:unknown):string|null{
  const timestamp=value as {seconds?:number;nanoseconds?:number}|null;
  return timestamp && Number.isInteger(timestamp.seconds) && Number.isInteger(timestamp.nanoseconds)
    ? timestamp.seconds+':'+timestamp.nanoseconds : null;
}

export type MyPersonalArticle={
  title:string;subtitle?:string;content:string;submitted:boolean;appearance?:ArticleAppearance;
  inlineMarks?:ArticleInlineMark[];paragraphAlignments?:ParagraphAlignment[];
  teacherFeedback?:string;updatedAt?:unknown;revisionToken:string|null;
};

function myArticleRef(ctx:StudentPersonalContext){
  return doc(ctx.db,'teachers',ctx.link.teacherUid,
    'newspapers',ctx.paperId,'articles',ctx.uid);
}
export async function getMyPersonalArticle(ctx:StudentPersonalContext):Promise<MyPersonalArticle|null>{
  const snapshot=await getDocFromServer(myArticleRef(ctx));
  if(!snapshot.exists())return null;
  return {...snapshot.data(),revisionToken:articleRevisionToken(snapshot.data().updatedAt)} as MyPersonalArticle;
}

/**
 * Compare the version the student last reviewed with the current document.
 * Refuse stale writes instead of overwriting a teacher correction or another
 * browser's saved draft. A clean reload is needed after conflicts.
 */
export async function saveMyPersonalArticle(ctx:StudentPersonalContext,values:{
  title:string;subtitle?:string;content:string;submitted:boolean;appearance?:ArticleAppearance;
  inlineMarks?:ArticleInlineMark[];paragraphAlignments?:ParagraphAlignment[]
},expectedRevision:string|null):Promise<string|null>{
  const title=values.title.trim();
  if(!title||title.length>200)throw Error('기사 제목은 1~200자로 입력해 주세요.');
  const subtitle=(values.subtitle||'').trim();
  if(subtitle.length>250)throw Error('부제목은 최대 250자까지 입력할 수 있습니다.');
  if(typeof values.content!=='string'||values.content.length>100000)
    throw Error('본문은 100,000자 이하여야 합니다.');
  const ref=myArticleRef(ctx);
  await runTransaction(ctx.db,async transaction=>{
    const snapshot=await transaction.get(ref);
    const currentRevision=snapshot.exists()
      ? articleRevisionToken(snapshot.data().updatedAt) : null;
    if(currentRevision!==expectedRevision){
      throw Error('다른 화면에서 원고가 변경되었습니다. 작성한 내용은 기기에 보관하고 최신 원고를 확인해 주세요.');
    }
    // A submitted article stays immutable until the current editor approves
    // the reporter's request. Resubmission consumes that approval atomically.
    if(snapshot.exists()&&snapshot.data().submitted===true){
      if(values.submitted!==true)
        throw Error('제출 완료된 기사는 편집장 허가 후 다시 제출할 수 있습니다. 임시 수정본은 기기에 보관해 주세요.');
      const permissionRef=doc(ctx.db,'teachers',ctx.link.teacherUid,
        'newspapers',ctx.paperId,'articleUnlockRequests',ctx.uid);
      const approval=await transaction.get(permissionRef);
      if(!approval.exists()||approval.data().status!=='APPROVED')
        throw Error('기사 수정에 대한 편집장의 승인이 필요합니다.');
      transaction.update(permissionRef,{status:'CLOSED',closedAt:serverTimestamp()});
    }
    transaction.set(ref,{
      authorUid:ctx.uid,title,subtitle,content:values.content,
      ...(values.appearance?{appearance:normalizeArticleAppearance(values.appearance)}:{}),
      ...(values.inlineMarks?{inlineMarks:validateArticleInlineMarks(values.inlineMarks)}:{}),
      ...(values.paragraphAlignments?{paragraphAlignments:normalizeParagraphAlignments(values.paragraphAlignments)}:{}),
      submitted:values.submitted===true,updatedAt:serverTimestamp(),
    },{merge:true});
  });
  const saved=await getDocFromServer(ref);
  return saved.exists()?articleRevisionToken(saved.data().updatedAt):null;
}

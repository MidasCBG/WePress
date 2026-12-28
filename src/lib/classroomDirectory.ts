/**
 * Class registration is NOT user authentication. The public directory returns
 * only a Firebase web config for the selected school, grade and classroom.
 * Each student receives a persistent anonymous Firebase UID; teachers alone
 * can list the roster and manage assignments.
 */
import { getApps,initializeApp } from 'firebase/app';
import { getAuth,signInAnonymously,signOut } from 'firebase/auth';
import { doc,getDocFromServer,getFirestore,setDoc,deleteDoc,serverTimestamp,Timestamp,runTransaction } from 'firebase/firestore';
import {findClassInFirebase,publishClassToFirebase} from './firebaseClassDirectory';
import type {StudentPersonalContext} from './personalStudent';
import type {FirebaseConnection} from './firebaseProvisioning';
import {canContinuePaper,resolveNewspaperCode,verifyReturningPaperAccess} from './newspaperReentry';

export type ClassroomRoute={
  schoolId:string;schoolName:string;grade:number;classNum:number;year:number;
  folderId?:string;
  teacherUid:string;projectId:string;appId:string;apiKey:string;authDomain:string;
};
export type ClassStudent={
  uid:string;name:string;route:ClassroomRoute;
  db:ReturnType<typeof getFirestore>;
};
export type LobbyEntry={
  name:string;schoolId:string;year:number;grade:number;classNum:number;
  status:'WAITING'|'APPROVED'|'BLOCKED'|'LEFT';
  assignedNewspaperId:string|null;
  createdAt?:unknown;
};
export const classFolderId=(route:Pick<ClassroomRoute,'year'|'grade'|'classNum'|'folderId'>)=>
  route.folderId||route.year+'-g'+route.grade+'-c'+route.classNum;

export async function findSchoolClass(schoolId:string,grade:number,classNum:number):Promise<ClassroomRoute>{
  return findClassInFirebase(schoolId,grade,classNum);
}
export async function publishSchoolClass(googleToken:string,route:ClassroomRoute):Promise<void>{
  return publishClassToFirebase(googleToken,route);
}
const pendingClassroomJoins=new Map<string,Promise<ClassStudent>>();
export function joinSchoolClass(route:ClassroomRoute,name:string,
  linkedPersonalUid:string|null=null):Promise<ClassStudent>{
  const key=route.projectId+':'+route.teacherUid+':'+classFolderId(route)+':'+name.trim()+':'+(linkedPersonalUid||'new');
  const existing=pendingClassroomJoins.get(key);
  if(existing)return existing;
  // React StrictMode can mount effects twice. Reuse the exact same anonymous
  // Firebase sign-in and roster create so two independent UIDs are not issued.
  const task=joinSchoolClassOnce(route,name,linkedPersonalUid)
    .finally(()=>pendingClassroomJoins.delete(key));
  pendingClassroomJoins.set(key,task);
  return task;
}
async function joinSchoolClassOnce(route:ClassroomRoute,name:string,
  linkedPersonalUid:string|null):Promise<ClassStudent>{
  const trimmed=name.trim();
  if(trimmed.length<1||trimmed.length>40)throw Error('학생 이름을 1~40자로 입력하세요.');
  const appName='wepress-class-student-'+route.projectId;
  const app=getApps().find(a=>a.name===appName)||initializeApp({
    apiKey:route.apiKey,appId:route.appId,authDomain:route.authDomain,
    projectId:route.projectId
  },appName);
  const auth=getAuth(app);
  await auth.authStateReady();
  let user=auth.currentUser?.isAnonymous?auth.currentUser:(await signInAnonymously(auth)).user;
  if(!user.isAnonymous)throw Error('학생 익명 인증 상태가 아닙니다.');
  const db=getFirestore(app);
  let ref=doc(db,'teachers',route.teacherUid,'classLobbies',classFolderId(route),'students',user.uid);
  let existing=await getDocFromServer(ref);
  if(linkedPersonalUid){
    if(user.uid!==linkedPersonalUid)
      throw Error('기존 신문사 학생 계정과 브라우저 인증이 다릅니다. 이전 브라우저에서 접속하거나 교사에게 새 계정 승인을 요청해 주세요.');
  }else if(existing.exists()&&existing.data().status!=='WAITING'){
    // A newly approved directory UID has no teacher-project identity.
    // Never silently inherit an older student's article or editor role.
    await signOut(auth);
    user=(await signInAnonymously(auth)).user;
    ref=doc(db,'teachers',route.teacherUid,'classLobbies',classFolderId(route),'students',user.uid);
    existing=await getDocFromServer(ref);
  }
  if(existing.exists()){
    const entry=existing.data() as LobbyEntry;
    if(entry.schoolId!==route.schoolId||entry.year!==route.year||
       entry.grade!==route.grade||entry.classNum!==route.classNum)
      throw Error('기존 학생 계정의 학급이 다릅니다. 다른 기기 또는 브라우저 프로필을 사용하세요.');
    if(entry.status==='BLOCKED')throw Error('교사가 이 계정의 입장을 차단했습니다.');
    // Do not allow rewriting another student's registered name.
    if(entry.name!==trimmed)throw Error('이 브라우저에 이미 다른 학생 이름으로 등록되어 있습니다.');
  }else{
    await setDoc(ref,{
      name:trimmed,schoolId:route.schoolId,year:route.year,
      grade:route.grade,classNum:route.classNum,
      status:'WAITING',assignedNewspaperId:null,createdAt:serverTimestamp()
    });
  }
  return {uid:user.uid,name:trimmed,route,db};
}
export function studentLobbyRef(student:ClassStudent){
  return doc(student.db,'teachers',student.route.teacherUid,'classLobbies',
    classFolderId(student.route),'students',student.uid);
}
export function studentAccessRef(student:ClassStudent){
  return doc(student.db,'teachers',student.route.teacherUid,'studentAccess',student.uid);
}
/** The browser's remembered route never determines which issue opens.
 * Re-read the active assignment and its student-visible status together.
 * A finished group link can be released without deleting any newspaper. */
export async function resumeCurrentPaper(student:ClassStudent){
  return runTransaction(student.db,async tx=>{
    const ref=studentAccessRef(student);
    const access=(await tx.get(ref)).data();
    if(!access)return {paperId:'',notice:''};
    const id=access.newspaperId;
    if(access.classFolderId!==classFolderId(student.route)||typeof id!=='string'||!id||id.includes('/')||
       !(access.mode==='PERSONAL'||typeof access.code==='string'&&/^\d{4}$/.test(access.code)))
      throw Error('다른 학급의 배정입니다. 선생님께 현재 학급의 배정을 확인해 주세요.');
    verifyReturningPaperAccess(access,id);
    if(!Number.isFinite(access.expiresAt?.toMillis?.()))throw Error('입장 기간을 확인할 수 없습니다.');
    const paper=(await tx.get(doc(student.db,'teachers',student.route.teacherUid,'publicPapers',id))).data();
    if(!canContinuePaper(paper?.status)){
      if(access.mode==='PERSONAL')return {paperId:'',notice:'이전 개인 신문이 끝났어요. 선생님께 새 신문 배정을 요청하세요.'};
      tx.delete(ref);
      return {paperId:'',notice:'이전 신문이 끝났어요. 새 신문사 코드를 입력해 주세요.'};
    }
    return {paperId:id,notice:''};
  });
}
export async function enterGroupNewspaper(student:ClassStudent,code:string):Promise<string>{
  if(!/^[0-9]{4}$/.test(code))throw Error('신문사 코드는 숫자 4자리입니다.');
  const read=async<T>(label:string,readFn:()=>Promise<T>):Promise<T>=>{
    try{return await readFn();}
    catch(error:any){
      if(error?.code==='permission-denied')
        throw Error(label+' 접근 권한이 거부되었습니다. 교사에게 Firebase 보안 규칙과 학생 승인·배정 상태를 확인해 달라고 요청하세요.');
      throw Error(label+' 확인 실패: '+(error?.message||'네트워크 또는 인증 상태를 확인해 주세요.'));
    }
  };
  const lobby=await read('학생 학급 승인 정보',()=>getDocFromServer(studentLobbyRef(student)));
  if(!lobby.exists()||lobby.data().status!=='APPROVED')
    throw Error('선생님의 학급 입장 승인을 먼저 받아야 신문사에 들어갈 수 있습니다.');
  const linkRef=doc(student.db,'teachers',student.route.teacherUid,'newspaperCodes',code);
  const link=await read('4자리 신문사 코드',()=>getDocFromServer(linkRef));
  const paperId=resolveNewspaperCode(
    code,link.exists()?link.data():null,classFolderId(student.route)
  );
  const accessRef=studentAccessRef(student);
  const existing=await read('기존 신문사 배정 정보',()=>getDocFromServer(accessRef));
  verifyReturningPaperAccess(existing.exists()?existing.data():null,paperId);
  if(!existing.exists()){
    await read('새 신문사 배정',()=>setDoc(accessRef,{
      newspaperId:paperId,code,classFolderId:classFolderId(student.route),
      active:true,expiresAt:Timestamp.fromMillis(Date.now()+30*86400000)
    }));
  }
  // Older issues may still have a code after publication.
  const current=await resumeCurrentPaper(student);
  if(current.paperId!==paperId)throw Error(current.notice||'배정이 변경되었습니다. 다시 확인하세요.');
  return paperId;
}
/** Exit a mistaken group-paper assignment without leaving the classroom.
 * Only the student's own code-issued access may be removed.
 * Previously created articles are preserved in their original newspaper.
 */
export async function leaveGroupNewspaper(student:ClassStudent):Promise<void>{
  const ref=studentAccessRef(student);
  const current=await getDocFromServer(ref);
  if(!current.exists())return;
  if(!('code' in current.data())||current.data().classFolderId!==classFolderId(student.route))
    throw Error('1인 1신문 자동 배정은 학생이 직접 변경할 수 없습니다. 선생님께 배정 해제를 요청해 주세요.');
  await deleteDoc(ref);
}
export function classroomStudentContext(student:ClassStudent,paperId:string):StudentPersonalContext{
  return {
    uid:student.uid,db:student.db,paperId,invitationId:'classroom',
    link:{
      projectId:student.route.projectId,appId:student.route.appId,
      apiKey:student.route.apiKey,authDomain:student.route.authDomain,
      teacherUid:student.route.teacherUid,inviteId:'classroom'
    },
    classroom:{
      schoolId:student.route.schoolId,schoolName:student.route.schoolName,
      year:student.route.year,grade:student.route.grade,
      classNum:student.route.classNum,folderId:classFolderId(student.route)
    }
  };
}
export async function registerTeacherClass(
  connection:FirebaseConnection,googleToken:string,teacherUid:string,
  schoolId:string,schoolName:string,folder:Pick<ClassroomRoute,'year'|'grade'|'classNum'>
):Promise<void>{
  await publishSchoolClass(googleToken,{
    projectId:connection.projectId,appId:connection.appId,apiKey:connection.apiKey,
    authDomain:connection.authDomain,teacherUid,schoolId,schoolName,
    year:folder.year,grade:folder.grade,classNum:folder.classNum
  });
}

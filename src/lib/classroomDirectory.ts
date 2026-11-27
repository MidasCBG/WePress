/**
 * Class registration is NOT user authentication. The public directory returns
 * only a Firebase web config for the selected school, grade and classroom.
 * Each student receives a persistent anonymous Firebase UID; teachers alone
 * can list the roster and manage assignments.
 */
import { getApps,initializeApp } from 'firebase/app';
import { getAuth,signInAnonymously } from 'firebase/auth';
import { doc,getDocFromServer,getFirestore,setDoc,serverTimestamp,Timestamp } from 'firebase/firestore';
import {findClassInFirebase,publishClassToFirebase} from './firebaseClassDirectory';
import type {StudentPersonalContext} from './personalStudent';
import type {FirebaseConnection} from './firebaseProvisioning';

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
  status:'WAITING'|'APPROVED'|'BLOCKED';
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
export function joinSchoolClass(route:ClassroomRoute,name:string):Promise<ClassStudent>{
  const key=route.projectId+':'+route.teacherUid+':'+classFolderId(route)+':'+name.trim();
  const existing=pendingClassroomJoins.get(key);
  if(existing)return existing;
  // React StrictMode can mount effects twice. Reuse the exact same anonymous
  // Firebase sign-in and roster create so two independent UIDs are not issued.
  const task=joinSchoolClassOnce(route,name).finally(()=>pendingClassroomJoins.delete(key));
  pendingClassroomJoins.set(key,task);
  return task;
}
async function joinSchoolClassOnce(route:ClassroomRoute,name:string):Promise<ClassStudent>{
  const trimmed=name.trim();
  if(trimmed.length<1||trimmed.length>40)throw Error('학생 이름을 1~40자로 입력하세요.');
  const appName='wepress-class-student-'+route.projectId;
  const app=getApps().find(a=>a.name===appName)||initializeApp({
    apiKey:route.apiKey,appId:route.appId,authDomain:route.authDomain,
    projectId:route.projectId
  },appName);
  const auth=getAuth(app);
  await auth.authStateReady();
  const user=auth.currentUser?.isAnonymous?auth.currentUser:(await signInAnonymously(auth)).user;
  if(!user.isAnonymous)throw Error('학생 익명 인증 상태가 아닙니다.');
  const db=getFirestore(app);
  const ref=doc(db,'teachers',route.teacherUid,'classLobbies',classFolderId(route),'students',user.uid);
  const existing=await getDocFromServer(ref);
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
/** The 7-day classroom login does not unlock a newspaper.
 * A fresh four-digit code must be verified against the current Firebase
 * newspaper-code mapping and the student's own current assignment.
 */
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
  if(!link.exists()||link.data().classFolderId!==classFolderId(student.route))
    throw Error('이 학급에서 사용할 수 있는 신문사 코드가 아닙니다. 선생님께 현재 코드를 확인해 주세요.');
  const paperId=String(link.data().newspaperId||'');
  if(!paperId)throw Error('이 코드에 연결된 신문사가 없습니다. 선생님께 확인해 주세요.');
  const accessRef=studentAccessRef(student);
  const existing=await read('기존 신문사 배정 정보',()=>getDocFromServer(accessRef));
  if(existing.exists()){
    if(existing.data().active!==true)
      throw Error('선생님이 기존 신문사 접근을 종료했습니다. 새로운 신문사 배정을 요청해 주세요.');
    if(existing.data().newspaperId!==paperId)
      throw Error('이 학생은 이미 다른 신문사에 배정되어 있습니다. 선생님께 배정 변경을 요청해 주세요.');
    const expiresAt=existing.data().expiresAt;
    if(typeof expiresAt?.toMillis==='function'&&expiresAt.toMillis()<=Date.now())
      throw Error('이전 신문사 입장 권한이 만료되었습니다. 선생님께 접근 기간 연장을 요청해 주세요.');
  }else{
    await read('새 신문사 배정',()=>setDoc(accessRef,{
      newspaperId:paperId,code,classFolderId:classFolderId(student.route),
      active:true,expiresAt:Timestamp.fromMillis(Date.now()+30*86400000)
    }));
  }
  return paperId;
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

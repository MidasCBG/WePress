/**
 * Class registration is NOT user authentication. The public directory returns
 * only a Firebase web config for the selected school, grade and classroom.
 * Each student receives a persistent anonymous Firebase UID; teachers alone
 * can list the roster and manage assignments.
 */
import { getApps,initializeApp } from 'firebase/app';
import { getAuth,signInAnonymously } from 'firebase/auth';
import { doc,getDocFromServer,getFirestore,setDoc,serverTimestamp,Timestamp } from 'firebase/firestore';
import {requestWePress} from './wepressApi';
import type {StudentPersonalContext} from './personalStudent';
import type {FirebaseConnection} from './firebaseProvisioning';

export type ClassroomRoute={
  schoolId:string;schoolName:string;grade:number;classNum:number;year:number;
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
export const classFolderId=(route:Pick<ClassroomRoute,'year'|'grade'|'classNum'>)=>
  route.year+'-g'+route.grade+'-c'+route.classNum;

export async function findSchoolClass(schoolId:string,grade:number,classNum:number):Promise<ClassroomRoute>{
  const params=new URLSearchParams({schoolId,grade:String(grade),classNum:String(classNum)});
  let data;
  try {
    data=await requestWePress('classroom/find?'+params);
  }catch(e:any){
    if(e?.status===404 && /아직 지원하지 않는 작업/.test(String(e?.message||'')))
      throw Error('학급 조회 서버가 이전 버전입니다. Cloudflare Worker의 학급 연결 API 배포가 필요합니다.');
    throw e;
  }
  const route=data?.classroom as ClassroomRoute;
  if(!route||route.schoolId!==schoolId||route.grade!==grade||route.classNum!==classNum||
     !route.projectId||!route.teacherUid||!route.apiKey||!route.appId)
    throw Error('교사 개인 저장 공간의 학급 연결을 확인할 수 없습니다.');
  return route;
}
export async function publishSchoolClass(
  googleToken:string, route:ClassroomRoute
):Promise<void>{
  let data;
  try {
    data=await requestWePress('classroom/register',{
      method:'POST',token:googleToken,body:route
    });
  }catch(e:any){
    if(e?.status===404 && /아직 지원하지 않는 작업/.test(String(e?.message||'')))
      throw Error('학급은 교사 저장 공간에 준비됐지만 학생용 학급 연결 서버가 이전 버전입니다. Cloudflare Worker 배포와 학급 연결 테이블 설정이 필요합니다.');
    throw e;
  }
  if(data?.ok!==true)throw Error('학급 연결 목록을 등록하지 못했습니다.');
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
export async function enterGroupNewspaper(student:ClassStudent,code:string):Promise<string>{
  if(!/^[0-9]{4}$/.test(code))throw Error('신문사 코드는 숫자 4자리입니다.');
  const lobby=await getDocFromServer(studentLobbyRef(student));
  if(!lobby.exists()||lobby.data().status==='BLOCKED')
    throw Error('이 학급에 입장할 수 없습니다.');
  const linkRef=doc(student.db,'teachers',student.route.teacherUid,'newspaperCodes',code);
  const link=await getDocFromServer(linkRef);
  if(!link.exists()||link.data().classFolderId!==classFolderId(student.route))
    throw Error('이 학급의 신문사 코드가 아닙니다.');
  const paperId=String(link.data().newspaperId||'');
  if(!paperId)throw Error('신문사 코드를 찾지 못했습니다.');
  const accessRef=studentAccessRef(student);
  const existing=await getDocFromServer(accessRef);
  if(existing.exists()){
    if(existing.data().active!==true||existing.data().newspaperId!==paperId)
      throw Error('이미 다른 신문사에 배정되었거나 교사가 접속을 종료했습니다.');
  }else{
    await setDoc(accessRef,{
      newspaperId:paperId,code,classFolderId:classFolderId(student.route),
      active:true,expiresAt:Timestamp.fromMillis(Date.now()+30*86400000)
    });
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
      classNum:student.route.classNum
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

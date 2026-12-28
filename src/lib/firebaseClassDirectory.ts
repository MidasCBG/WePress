/**
 * Shared Firebase directory for classroom discovery across teacher-owned projects.
 * Public room listings include teacher display names and Firebase routing data.
 * Private membership records hold student labels and approval state. Articles,
 * images, surveys and layouts live in the teacher's own project.
 * A single centrally administered Firebase project is required for all classes.
 */
import {getApps,initializeApp} from 'firebase/app';
import {getAuth,GoogleAuthProvider,signInWithCredential} from 'firebase/auth';
import {doc,getDocFromServer,getFirestore,runTransaction,serverTimestamp} from 'firebase/firestore';

export type ClassroomRoute={
  schoolId:string;schoolName:string;grade:number;classNum:number;year:number;
  folderId?:string;
  teacherUid:string;projectId:string;appId:string;apiKey:string;authDomain:string;
};
const directoryConfig={
  apiKey:import.meta.env?.VITE_WEPRESS_DIRECTORY_API_KEY||'',
  authDomain:import.meta.env?.VITE_WEPRESS_DIRECTORY_AUTH_DOMAIN||'wepress-515805.firebaseapp.com',
  projectId:import.meta.env?.VITE_WEPRESS_DIRECTORY_PROJECT_ID||'wepress-515805',
  appId:import.meta.env?.VITE_WEPRESS_DIRECTORY_APP_ID||''
};
export function directoryApp(){
  if(Object.values(directoryConfig).some(value=>!value)){
    throw Error('공통 Firebase 학급 디렉터리가 아직 설정되지 않았습니다. 관리자가 Firebase 디렉터리를 연결해야 학생이 학교·학급으로 입장할 수 있습니다.');
  }
  const name='wepress-class-directory';
  return getApps().find(app=>app.name===name)||initializeApp(directoryConfig,name);
}
export const directoryId=(schoolId:string,grade:number,classNum:number)=>{
  if(!/^[A-Za-z0-9_-]{2,100}$/.test(schoolId)||
    !Number.isInteger(grade)||grade<1||grade>6||
    !Number.isInteger(classNum)||classNum<1||classNum>99)
    throw Error('학교·학년·반을 정확히 선택해 주세요.');
  return schoolId+'-g'+grade+'-c'+classNum;
};
const validRoute=(value:any):value is ClassroomRoute=>
  value && typeof value.schoolName==='string' && value.schoolName.length<=100 &&
  Number.isInteger(value.year)&&value.year>=2020&&value.year<=2100 &&
  (value.folderId===undefined||
    (typeof value.folderId==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(value.folderId))) &&
  typeof value.teacherUid==='string'&&value.teacherUid.length>0 &&
  typeof value.projectId==='string'&&value.projectId.length>0 &&
  typeof value.apiKey==='string'&&value.apiKey.length>0 &&
  typeof value.appId==='string'&&value.appId.length>0 &&
  typeof value.authDomain==='string'&&value.authDomain.length>0;

export async function findClassInFirebase(schoolId:string,grade:number,classNum:number):Promise<ClassroomRoute>{
  const ref=doc(getFirestore(directoryApp()),'classrooms',directoryId(schoolId,grade,classNum));
  const snapshot=await getDocFromServer(ref);
  if(!snapshot.exists() || snapshot.data().active!==true)
    throw Error('아직 선생님이 개설하지 않은 학급입니다. 교사 화면에서 학급 개설 상태를 확인해 주세요.');
  const record=snapshot.data(),route=record.route;
  if(!validRoute(route)||route.schoolId!==schoolId||route.grade!==grade||route.classNum!==classNum)
    throw Error('학급 연결 정보가 올바르지 않습니다. 선생님께 문의해 주세요.');
  return route;
}

export async function publishClassToFirebase(googleToken:string,route:ClassroomRoute):Promise<void>{
  if(!validRoute(route)||!route.schoolId || !route.grade || !route.classNum)
    throw Error('학급 연결 정보가 올바르지 않습니다.');
  const app=directoryApp();
  // Verify teacher identity via Firebase Authentication, never a client supplied UID.
  const auth=getAuth(app);
  const credential=GoogleAuthProvider.credential(googleToken);
  const result=await signInWithCredential(auth,credential);
  if(!result.user.emailVerified || !result.user.uid)
    throw Error('교사 Google 인증이 확인되지 않았습니다.');
  const record=doc(getFirestore(app),'classrooms',directoryId(route.schoolId,route.grade,route.classNum));
  await runTransaction(getFirestore(app),async tx=>{
    const existing=await tx.get(record);
    if(existing.exists() && existing.data().ownerUid!==result.user.uid)
      throw Error('해당 학교·학급은 다른 교사 계정에 등록되어 있습니다.');
    tx.set(record,{
      ownerUid:result.user.uid,route,active:true,updatedAt:serverTimestamp()
    },{merge:true});
  });
}

/** Student and teacher use different named Firebase apps so anonymous student
 * sign-in never overwrites a teacher's Google session on a shared device. */
export function preLobbyStudentApp(){
  if(Object.values(directoryConfig).some(value=>!value))throw Error('공통 Firebase 디렉터리 설정이 필요합니다.');
  const name='wepress-prelobby-anonymous';
  return getApps().find(app=>app.name===name)||initializeApp(directoryConfig,name);
}

/** Pre-teacher waiting room. Only minimal identity metadata is stored in
 * the shared Spark directory; all newspaper content stays in teacher projects.
 * Student-facing queries are get-by-UID, never a collection roster query. */
import {getAuth,signInAnonymously} from 'firebase/auth';
import {collection,doc,getDocFromServer,getFirestore,onSnapshot,
  serverTimestamp,setDoc,updateDoc,writeBatch} from 'firebase/firestore';
import {directoryApp,directoryId,preLobbyStudentApp,type ClassroomRoute} from './firebaseClassDirectory';

export type PreLobbyMember={
  name:string;schoolId:string;grade:number;classNum:number;year:number;
  status:'WAITING'|'APPROVED'|'BLOCKED';personalUid:string|null;
  createdAt?:unknown;
};
export type PreLobbyRow=PreLobbyMember&{uid:string};
export type PreLobbyIdentity={
  uid:string;schoolId:string;schoolName?:string;grade:number;classNum:number;year:number;name:string;
};
const memberPath=(entry:Pick<PreLobbyIdentity,'schoolId'|'grade'|'classNum'>,uid:string)=>
  ['preLobbies',directoryId(entry.schoolId,entry.grade,entry.classNum),'students',uid] as const;
export function preLobbyRef(identity:PreLobbyIdentity){
  return doc(getFirestore(preLobbyStudentApp()),...memberPath(identity,identity.uid));
}
export async function enterPreLobby(entry:Omit<PreLobbyIdentity,'uid'>):Promise<PreLobbyIdentity>{
  const name=entry.name.trim();
  if(!name||name.length>40)throw Error('학생 이름은 1~40자로 입력해 주세요.');
  const auth=getAuth(preLobbyStudentApp());
  await auth.authStateReady();
  const user=auth.currentUser?.isAnonymous?auth.currentUser:(await signInAnonymously(auth)).user;
  const identity={...entry,name,uid:user.uid};
  const ref=preLobbyRef(identity);
  const existing=await getDocFromServer(ref);
  if(!existing.exists()){
    await setDoc(ref,{name,schoolId:entry.schoolId,grade:entry.grade,
      classNum:entry.classNum,year:entry.year,status:'WAITING',
      personalUid:null,createdAt:serverTimestamp()});
  }else{
    const data=existing.data() as PreLobbyMember;
    if(data.status==='BLOCKED')throw Error('교사가 이 학생의 학급 입장을 차단했습니다.');
    if(data.name!==name||data.year!==entry.year)
      throw Error('이 브라우저는 이미 다른 이름 또는 학년도로 학급에 등록되어 있습니다. 교사에게 문의해 주세요.');
  }
  return identity;
}
export function watchOwnPreLobby(identity:PreLobbyIdentity,
  onMember:(member:PreLobbyMember|null)=>void,onError:(error:Error)=>void){
  return onSnapshot(preLobbyRef(identity),s=>onMember(s.exists()?s.data() as PreLobbyMember:null),onError);
}
export function watchPreLobbyRoute(entry:Pick<PreLobbyIdentity,'schoolId'|'grade'|'classNum'>,
  onRoute:(route:ClassroomRoute|null)=>void,onError:(error:Error)=>void){
  return onSnapshot(doc(getFirestore(preLobbyStudentApp()),'classrooms',
    directoryId(entry.schoolId,entry.grade,entry.classNum)),s=>{
    const data=s.data();
    onRoute(data?.active===true?data.route as ClassroomRoute:null);
  },onError);
}
export async function attachPersonalUid(identity:PreLobbyIdentity,uid:string){
  if(!uid)throw Error('학급 학생 인증에 실패했습니다.');
  const snapshot=await getDocFromServer(preLobbyRef(identity));
  if(!snapshot.exists()||snapshot.data().status!=='APPROVED')
    throw Error('교사의 승인을 기다려 주세요.');
  if(snapshot.data().personalUid===uid)return;
  if(snapshot.data().personalUid)
    throw Error('이 학생은 이미 다른 학생 계정에 연결되어 있습니다. 선생님께 문의해 주세요.');
  await updateDoc(preLobbyRef(identity),{personalUid:uid});
}
export function watchTeacherPreLobby(entry:Pick<PreLobbyIdentity,'schoolId'|'grade'|'classNum'>,
  onRows:(rows:PreLobbyRow[])=>void,onError:(error:Error)=>void){
  const db=getFirestore(directoryApp());
  return onSnapshot(collection(db,'preLobbies',
    directoryId(entry.schoolId,entry.grade,entry.classNum),'students'),snapshot=>{
      onRows(snapshot.docs.map(d=>({uid:d.id,...d.data()} as PreLobbyRow))
        .sort((a,b)=>a.name.localeCompare(b.name,'ko')));
    },onError);
}
export async function approvePreLobbyStudents(
  entry:Pick<PreLobbyIdentity,'schoolId'|'grade'|'classNum'>,rows:PreLobbyRow[]){
  const db=getFirestore(directoryApp());
  // Each commit holds fewer than the Firestore 500-write batch limit.
  const waiting=rows.filter(row=>row.status==='WAITING');
  for(let i=0;i<waiting.length;i+=400){
    const batch=writeBatch(db);
    for(const row of waiting.slice(i,i+400))
      batch.update(doc(db,...memberPath(entry,row.uid)),{status:'APPROVED'});
    await batch.commit();
  }
}
export async function blockPreLobbyStudent(
  entry:Pick<PreLobbyIdentity,'schoolId'|'grade'|'classNum'>,uid:string){
  return updateDoc(doc(getFirestore(directoryApp()),...memberPath(entry,uid)),{status:'BLOCKED'});
}

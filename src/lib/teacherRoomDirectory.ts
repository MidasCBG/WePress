/** Multi-teacher class-year directory on the shared Spark project.
 * Public: teacher display names and per-teacher Firebase routing metadata.
 * Private: each student owns one base waiting record and only the chosen
 * teacher can see/approve their per-room membership. No heartbeat writes.
 * Articles, photos and newspaper designs never live in this directory. */
import {getAuth,GoogleAuthProvider,signInWithCredential} from 'firebase/auth';
import {collection,doc,getDocFromServer,getDocs,getDocsFromServer,getFirestore,onSnapshot,query,runTransaction,
  serverTimestamp,setDoc,updateDoc,where,writeBatch,type DocumentReference,type DocumentData} from 'firebase/firestore';
import {directoryApp,directoryId,preLobbyStudentApp,type ClassroomRoute} from './firebaseClassDirectory';
import {conflictsWithExistingStudent,studentNumber,waitingWithPrevious} from './roomStudentIdentity';
export type TeacherRoomScope='CLASS'|'GRADE';
export type TeacherRoom={
  id:string;ownerUid:string;teacherName:string;teacherType:string;
  scope:TeacherRoomScope;route:ClassroomRoute;active:boolean;
};
export type YearClassIdentity={
  uid:string;name:string;schoolId:string;schoolName?:string;
  year:number;grade:number;classNum:number;
};
export type RoomStudent={
  previous?:RoomStudent[];
  uid:string;name:string;schoolId:string;year:number;grade:number;classNum:number;
  status:'WAITING'|'APPROVED'|'BLOCKED'|'LEFT';personalUid:string|null;
  createdAt?:unknown;
};
export const classYearKey=(entry:Pick<YearClassIdentity,'schoolId'|'grade'|'classNum'|'year'>)=>
  directoryId(entry.schoolId,entry.grade,entry.classNum)+'-y'+entry.year;
export const gradeYearKey=(entry:Pick<YearClassIdentity,'schoolId'|'grade'|'year'>)=>{
  if(!/^[A-Za-z0-9_-]{2,100}$/.test(entry.schoolId)||
    !Number.isInteger(entry.grade)||entry.grade<1||entry.grade>6||
    !Number.isInteger(entry.year)||entry.year<2020||entry.year>2100)
    throw Error('학년·학년도 정보가 올바르지 않습니다.');
  return entry.schoolId+'-g'+entry.grade+'-y'+entry.year;
};
const path=(entry:Pick<YearClassIdentity,'schoolId'|'grade'|'classNum'|'year'>,scope:TeacherRoomScope):readonly [string,string]=>
  scope==='GRADE'?['gradeGroups',gradeYearKey(entry)] as const:
    ['classGroups',classYearKey(entry)] as const;
export const roomRef=(entry:Pick<YearClassIdentity,'schoolId'|'grade'|'classNum'|'year'>,
  scope:TeacherRoomScope,ownerUid:string,teacher=false)=>
  doc(getFirestore(teacher?directoryApp():preLobbyStudentApp()),...path(entry,scope),'rooms',ownerUid);
export const roomStudentRef=(identity:YearClassIdentity,room:TeacherRoom,teacher=false)=>
  doc(getFirestore(teacher?directoryApp():preLobbyStudentApp()),
    ...path(identity,room.scope),'rooms',room.ownerUid,'students',identity.uid);
/** Read ONLY the registration belonging to the currently authenticated UID.
 * A typed name cannot claim or take over another student's record. */
export async function registeredYearClass(entry:YearClassIdentity):Promise<YearClassIdentity|null>{
  const db=getFirestore(preLobbyStudentApp());
  const ref=doc(db,'classGroups',classYearKey(entry),'students',entry.uid);
  const snapshot=await getDocFromServer(ref);
  if(!snapshot.exists())return null;
  const data=snapshot.data();
  if(data.schoolId!==entry.schoolId||data.year!==entry.year||
    data.grade!==entry.grade||data.classNum!==entry.classNum||
    typeof data.name!=='string'||!data.name.trim())
    throw Error('기존 학생 계정의 학급 정보가 일치하지 않습니다. 선생님께 확인해 주세요.');
  return {...entry,name:data.name};
}
export async function yearEndRoomRefs(token:string,entry:Pick<YearClassIdentity,'schoolId'|'year'|'grade'|'classNum'>){
  const user=(await signInWithCredential(getAuth(directoryApp()),GoogleAuthProvider.credential(token))).user;
  if(!user.uid||!user.emailVerified)throw Error('교사 Google 로그인을 확인해 주세요.');
  return (['CLASS','GRADE'] as const).map(scope=>roomRef(entry,scope,user.uid,true));
}
export async function enterYearClass(entry:YearClassIdentity):Promise<void>{
  const db=getFirestore(preLobbyStudentApp());
  const ref=doc(db,'classGroups',classYearKey(entry),'students',entry.uid);
  const existing=await getDocFromServer(ref);
  if(!existing.exists()){
    await setDoc(ref,{name:entry.name,schoolId:entry.schoolId,year:entry.year,
      grade:entry.grade,classNum:entry.classNum,createdAt:serverTimestamp()});
    return;
  }
  if(existing.data().name!==entry.name||existing.data().year!==entry.year||
      existing.data().schoolId!==entry.schoolId ||
      existing.data().grade!==entry.grade||existing.data().classNum!==entry.classNum)
    throw Error('이 브라우저에 다른 학생의 익명 계정이 남아 있습니다. 등록된 학생으로 이어서 입장하거나 다른 브라우저 프로필을 사용해 주세요.');
}
export async function publishTeacherRoom(googleToken:string,route:ClassroomRoute,
  teacherName:string,teacherType:string,scope:TeacherRoomScope):Promise<TeacherRoom>{
  if(!teacherName.trim()||teacherName.length>40)
    throw Error('교사 이름을 확인해 주세요.');
  const app=directoryApp();
  const user=(await signInWithCredential(getAuth(app),
    GoogleAuthProvider.credential(googleToken))).user;
  if(!user.uid||!user.emailVerified)throw Error('교사 Google 인증을 확인할 수 없습니다.');
  const record={ownerUid:user.uid,teacherName:teacherName.trim(),
    teacherType,scope,route,active:true,updatedAt:serverTimestamp()};
  const ref=roomRef(route,scope,user.uid,true);
  const previouslyPublished=await getDocFromServer(ref);
  if(previouslyPublished.exists()&&previouslyPublished.data().active===false){
    // Inactive is not enough: aborted cleanup must not strand old student IDs.
    const remaining=await getDocs(collection(getFirestore(app),...path(route,scope),'rooms',user.uid,'students'));
    if(!remaining.empty)
      throw Error('이전 학급의 학생 연결 기록 '+remaining.size+'건이 남아 있습니다. 삭제를 완료하기 전에는 새 프로젝트로 변경하지 않습니다.');
  }
  await runTransaction(getFirestore(app),async tx=>{
    const prior=await tx.get(ref);
    if(prior.exists()&&prior.data().ownerUid!==user.uid)
      throw Error('다른 교사 소유의 대기실은 변경할 수 없습니다.');
    // A teacher room has ONE personal Firebase folder backing it.
    // Never silently rebind a published classroom or grade-wide room:
    // that could strand approved students in a previous Firestore path.
    if(prior.exists()&&prior.data().active===false){
      const remaining=await tx.get(ref);
      if(remaining.data()?.ownerUid!==user.uid)throw Error('대기실 소유권을 확인할 수 없습니다.');
      // After a confirmed roster purge only: inactive records may be relinked.
    }else if(prior.exists()&&
       (prior.data().route?.classNum!==route.classNum||
        prior.data().route?.grade!==route.grade||
        prior.data().route?.year!==route.year||
        prior.data().route?.schoolId!==route.schoolId||
        prior.data().route?.folderId!==route.folderId||
        prior.data().route?.projectId!==route.projectId||
        prior.data().route?.teacherUid!==route.teacherUid))
      throw Error('이 선생님 대기실의 기존 연결 정보가 현재 보관함과 다릅니다. 기존 프로젝트: '+
        String(prior.data().route?.projectId||'확인 필요')+' · 기존 보관함: '+
        String(prior.data().route?.folderId||'확인 필요')+
        '. 기존 학생 연결을 보호하기 위해 자동 변경하지 않았습니다. 아래 학급 보관함 관리에서 기존 연결 정보를 확인해 주세요.');
    tx.set(ref,record);
  });
  return {id:user.uid,ownerUid:user.uid,teacherName:teacherName.trim(),
    teacherType,scope,route,active:true};
}
/**
 * Inspect the currently signed-in teacher's own directory record. Never
 * enumerate or edit other teachers' classrooms.
 */
export async function inspectOwnTeacherRoom(googleToken:string,
  route:Pick<ClassroomRoute,'schoolId'|'year'|'grade'|'classNum'>,
  scope:TeacherRoomScope):Promise<{room:TeacherRoom|null;studentCount:number}>{
  const app=directoryApp();
  const user=(await signInWithCredential(getAuth(app),
    GoogleAuthProvider.credential(googleToken))).user;
  if(!user.uid||!user.emailVerified)throw Error('교사 Google 인증을 확인할 수 없습니다.');
  const ref=roomRef(route,scope,user.uid,true);
  const snapshot=await getDocFromServer(ref);
  if(!snapshot.exists())return {room:null,studentCount:0};
  if(snapshot.data().ownerUid!==user.uid)throw Error('다른 교사의 대기실을 확인할 수 없습니다.');
  const students=await getDocs(collection(getFirestore(app),
    ...path(route,scope),'rooms',user.uid,'students'));
  return {room:{...snapshot.data(),id:user.uid} as TeacherRoom,studentCount:students.size};
}
/**
 * Explicit reset of test participants belonging ONLY to the signed-in
 * teacher's class/grade room. Never deletes another teacher's roster,
 * personal Firebase articles or globally shared student identities.
 *
 * First disable student entry, then delete verified room membership documents.
 * A failed purge leaves the room inactive; retrying resumes safely.
 * Shared Firebase rules must be updated by its administrator beforehand.
 */
export async function clearOwnTestTeacherRoom(args:{
  googleToken:string;
  route:Pick<ClassroomRoute,'schoolId'|'year'|'grade'|'classNum'>;
  scope:TeacherRoomScope;
  expectedProjectId:string;
  expectedFolderId:string;
  expectedStudents:number;
}):Promise<number>{
  if(!args.googleToken)throw Error('교사 Google 인증이 필요합니다.');
  const app=directoryApp();
  const auth=getAuth(app);
  const user=(await signInWithCredential(auth,GoogleAuthProvider.credential(args.googleToken))).user;
  if(!user.uid||!user.emailVerified)throw Error('교사 Google 계정을 확인하지 못했습니다.');
  const db=getFirestore(app);
  const ref=roomRef(args.route,args.scope,user.uid,true);
  const snapshot=await getDocFromServer(ref);
  if(!snapshot.exists()||snapshot.data().ownerUid!==user.uid)
    throw Error('본인 소유의 학생 대기실을 찾을 수 없습니다.');
  const oldRoute=snapshot.data().route;
  if(oldRoute.schoolId!==args.route.schoolId||oldRoute.year!==args.route.year||
     oldRoute.grade!==args.route.grade||
     (args.scope==='CLASS'&&oldRoute.classNum!==args.route.classNum)||
     oldRoute.projectId!==args.expectedProjectId||
     (oldRoute.folderId||'')!==args.expectedFolderId)
    throw Error('대기실 연결 정보가 변경되었습니다. [연결 확인]을 다시 실행해 주세요.');
  const studentsRef=collection(db,...path(args.route,args.scope),'rooms',user.uid,'students');
  let students=await getDocs(studentsRef);
  if(students.size!==args.expectedStudents)
    throw Error('등록 인원이 '+args.expectedStudents+'명에서 '+students.size+'명으로 바뀌었습니다. 목록을 다시 확인하세요.');
  if(snapshot.data().active!==false){
    try{await updateDoc(ref,{active:false,updatedAt:serverTimestamp()});}
    catch(error){
      const detail=error instanceof Error?error.message:String(error);
      if(/permission-denied|missing or insufficient permissions/i.test(detail))
        throw Error('이전 대기실 연결 기록을 정리하려면 WePress 공용 Firebase 디렉터리의 보안 규칙 업데이트가 필요합니다. 기존 학생 자료는 삭제하지 않았습니다. 운영 관리자에게 규칙 업데이트를 요청해 주세요.');
      throw error;
    }
  }
  let removed=0;
  while(students.size){
    // Firestore batches are limited to 500 writes; 200 keeps ample margin.
    const batch=writeBatch(db);
    const subset=students.docs.slice(0,200);
    subset.forEach(entry=>batch.delete(entry.ref));
    try{await batch.commit();}
    catch(error){
      throw Error('대기실을 비활성화했지만 학생 기록 삭제가 중단됐습니다. 공용 Firebase 보안 규칙에 교사별 테스트 기록 삭제 권한이 배포되었는지 확인하세요. 새 학생 입장은 차단된 상태입니다. 상세: '+
        (error instanceof Error?error.message:String(error)));
    }
    removed+=subset.length;
    students=await getDocs(studentsRef);
  }
  return removed;
}
/** Students see only published teacher choices, not another student's name. */
export function watchTeacherRooms(entry:YearClassIdentity,
  update:(rooms:TeacherRoom[])=>void,error:(error:Error)=>void){
  const db=getFirestore(preLobbyStudentApp());
  const lists:{[key:string]:TeacherRoom[]}={CLASS:[],GRADE:[]};
  const first:{[key:string]:boolean}={CLASS:false,GRADE:false};
  const fire=()=>{
    if(!first.CLASS||!first.GRADE)return;
    update([...lists.CLASS,...lists.GRADE]
    .filter(room=>room.active&&room.route.year===entry.year&&
      room.route.schoolId===entry.schoolId&&room.route.grade===entry.grade&&
      (room.scope==='GRADE'||room.route.classNum===entry.classNum))
    .sort((a,b)=>a.teacherName.localeCompare(b.teacherName,'ko')));
  };
  const listeners=(['CLASS','GRADE'] as const).map(scope=>
    onSnapshot(collection(db,...path(entry,scope),'rooms'),snapshot=>{
      lists[scope]=snapshot.docs.map(d=>({id:d.id,...d.data()} as TeacherRoom));
      first[scope]=true;
      fire();
    },error));
  return ()=>listeners.forEach(stop=>stop());
}
export async function selectTeacherRoom(identity:YearClassIdentity,room:TeacherRoom){
  const ref=roomStudentRef(identity,room);
  const existing=await getDocFromServer(ref);
  if(!existing.exists()){
    await setDoc(ref,{name:identity.name,schoolId:identity.schoolId,year:identity.year,
      grade:identity.grade,classNum:identity.classNum,status:'WAITING',
      personalUid:null,createdAt:serverTimestamp()});
  }else if(existing.data().status==='BLOCKED'){
    throw Error('이 선생님이 해당 학생의 입장을 차단했습니다.');
  }else if(existing.data().status==='LEFT'){
    await updateDoc(ref,{status:'WAITING'});
  }else if(existing.data().name!==identity.name){
    throw Error('이 기기에 등록된 학생 이름이 다릅니다.');
  }
}
export function watchOwnRoomStudent(identity:YearClassIdentity,room:TeacherRoom,
  update:(row:RoomStudent|null)=>void,error:(error:Error)=>void){
  return onSnapshot(roomStudentRef(identity,room),
    doc=>update(doc.exists()?{uid:doc.id,...doc.data()} as RoomStudent:null),error);
}
export function watchRoomStudents(identity:Pick<YearClassIdentity,'schoolId'|'grade'|'classNum'|'year'>,
  room:TeacherRoom,update:(rows:RoomStudent[])=>void,error:(error:Error)=>void){
  const db=getFirestore(directoryApp());
  return onSnapshot(collection(db,...path(identity,room.scope),'rooms',room.ownerUid,'students'),
    snap=>update(waitingWithPrevious(snap.docs.map(d=>({uid:d.id,...d.data()} as RoomStudent)))
      .sort((a,b)=>a.classNum-b.classNum||a.name.localeCompare(b.name,'ko',{numeric:true}))),error);
}
export async function approveRoomStudents(identity:Pick<YearClassIdentity,'schoolId'|'grade'|'classNum'|'year'>,
  room:TeacherRoom,rows:RoomStudent[]){
  const db=getFirestore(directoryApp());
  const pathToStudents=collection(db,...path(identity,room.scope),'rooms',room.ownerUid,'students');
  const current=(await getDocs(pathToStudents)).docs.map(entry=>({uid:entry.id,...entry.data()} as RoomStudent));
  const pending=rows.filter(row=>row.status==='WAITING');
  for(const row of pending){
    const matches=conflictsWithExistingStudent(current,row);
    if(row.previous?.length||matches.length||conflictsWithExistingStudent(pending,row).length)
      throw Error(row.name+' 학생의 같은 번호의 입장 기록이 이미 있습니다. 기존 학생 확인 없이 중복 승인할 수 없습니다.');
  }
  for(let i=0;i<pending.length;i+=400){
    const batch=writeBatch(db);
    for(const item of pending.slice(i,i+400)){
      const ref=doc(db,...path(identity,room.scope),'rooms',room.ownerUid,'students',item.uid);
      batch.update(ref,{status:'APPROVED'});
    }
    await batch.commit();
  }
}
// '!' follows the space in '1번 '. Include every name for the number,
// even emoji, but exclude '10번 '. A single field works in existing projects.
export function numberedRoomMembers(room:DocumentReference,label:string){
  const number=studentNumber(label);
  if(!number)throw Error('학생 번호를 확인해 주세요.');
  return query(collection(room,'students'),where('name','>=',number+'번 '),where('name','<',number+'번!'));
}

function unchangedMember(data:DocumentData|undefined,row:RoomStudent){
  return data&&data.status===row.status&&data.personalUid===row.personalUid&&
    data.name===row.name&&data.classNum===row.classNum&&data.schoolId===row.schoolId&&
    data.year===row.year&&data.grade===row.grade;
}

/** After teacher confirmation, recheck both identities and reject other
 * active requests for the number in the same class, including other names. */
export async function replaceApprovedRoomStudent(room:DocumentReference,old:RoomStudent,incoming:RoomStudent){
  if(!old.uid||!incoming.uid||old.uid===incoming.uid||old.name!==incoming.name||
     old.classNum!==incoming.classNum||!['APPROVED','LEFT'].includes(old.status)||
     incoming.status!=='WAITING'||incoming.personalUid!==null)
    throw Error('기존 학생과 새 기기의 정보가 일치하지 않습니다. 명단을 다시 확인해 주세요.');
  const candidates=numberedRoomMembers(room,incoming.name);
  const oldRef=doc(room,'students',old.uid),incomingRef=doc(room,'students',incoming.uid);
  await runTransaction(room.firestore,async tx=>{
    const [before,after,matches]=await Promise.all([tx.get(oldRef),tx.get(incomingRef),getDocsFromServer(candidates)]);
    if(!unchangedMember(before.data(),old)||!unchangedMember(after.data(),incoming))
      throw Error('학생 상태가 변경되었습니다. 다시 확인해 주세요.');
    const rows=matches.docs.map(entry=>({uid:entry.id,...entry.data()} as RoomStudent));
    if(conflictsWithExistingStudent(rows,incoming).some(row=>row.uid!==old.uid))
      throw Error('같은 번호로 신청한 다른 학생이 있습니다. 명단을 확인해 주세요.');
    tx.update(oldRef,{status:'BLOCKED'});
    tx.update(incomingRef,{status:'APPROVED'});
  });
}
export async function blockRoomStudent(identity:Pick<YearClassIdentity,'schoolId'|'grade'|'classNum'|'year'>,
  room:TeacherRoom,uid:string){
  return updateDoc(doc(getFirestore(directoryApp()),...path(identity,room.scope),
    'rooms',room.ownerUid,'students',uid),{status:'BLOCKED'});
}
export async function attachRoomPersonalUid(identity:YearClassIdentity,room:TeacherRoom,
  uid:string){
  const ref=roomStudentRef(identity,room);
  const data=(await getDocFromServer(ref)).data();
  if(!data||data.status!=='APPROVED')throw Error('선생님 승인 후 신문사로 입장할 수 있습니다.');
  if(data.personalUid===uid)return;
  if(data.personalUid)throw Error('다른 학생 계정으로 이미 연결되어 있습니다.');
  await updateDoc(ref,{personalUid:uid});
}
export async function leaveTeacherRoom(identity:YearClassIdentity,room:TeacherRoom){
  const ref=roomStudentRef(identity,room);
  const data=(await getDocFromServer(ref)).data();
  if(data&&data.status!=='LEFT'&&data.status!=='BLOCKED')
    await updateDoc(ref,{status:'LEFT'});
}

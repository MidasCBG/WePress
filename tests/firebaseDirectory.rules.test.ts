import {after,before,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,getDoc,getDocs,collection,setDoc,updateDoc,deleteDoc,serverTimestamp,writeBatch} from 'firebase/firestore';
import {canRestoreStudent} from '../src/lib/studentSessionGuards';
import {conflictsWithExistingStudent,visibleRoomMembers} from '../src/lib/roomStudentIdentity';
import {numberedRoomMembers,replaceApprovedRoomStudent} from '../src/lib/teacherRoomDirectory';

const projectId='demo-wepress-shared-directory';
const rules=readFileSync(new URL('../firebase-directory.rules',import.meta.url),'utf8');
let env:any;
const classId='B10001-g6-c2';
const route={
  schoolId:'B10001',schoolName:'시험초등학교',
  grade:6,classNum:2,year:2026,teacherUid:'teacher-in-personal-firebase',
  projectId:'wepress-sample-project',appId:'1:123456:web:abcdefgh',
  apiKey:'AIza-example-public-key',authDomain:'wepress-sample-project.firebaseapp.com'
};
before(async()=>{
  env=await initializeTestEnvironment({projectId,firestore:{rules}});
});
after(async()=>{if(env)await env.cleanup();});

test('Firebase directory: any student can find one classroom but cannot enumerate class directory',async()=>{
  const teacher=env.authenticatedContext('teacher-one',{firebase:{sign_in_provider:'google.com'},email_verified:true});
  const ref=doc(teacher.firestore(),'classrooms',classId);
  await assertSucceeds(setDoc(ref,{ownerUid:'teacher-one',route,active:true,updatedAt:serverTimestamp()}));
  const anonymous=env.unauthenticatedContext();
  const entry=await assertSucceeds(getDoc(doc(anonymous.firestore(),'classrooms',classId)));
  assert.equal(entry.data()?.route.projectId,route.projectId);
  await assertFails(getDocs(collection(anonymous.firestore(),'classrooms')));
  await assertFails(setDoc(doc(anonymous.firestore(),'classrooms','B10002-g6-c1'),{
    ownerUid:'student',route:{...route,schoolId:'B10002',classNum:1},
    active:true,updatedAt:serverTimestamp()
  }));
});
test('Firebase directory: only owning Google teacher can update a published class',async()=>{
  const other=env.authenticatedContext('another-teacher',{firebase:{sign_in_provider:'google.com'},email_verified:true});
  await assertFails(updateDoc(doc(other.firestore(),'classrooms',classId),{active:false}));
  const teacher=env.authenticatedContext('teacher-one',{firebase:{sign_in_provider:'google.com'},email_verified:true});
  await assertSucceeds(updateDoc(doc(teacher.firestore(),'classrooms',classId),{
    route:{...route,year:2027},updatedAt:serverTimestamp()
  }));
});
test('Firebase directory: reject class ID mismatch and unverified Google accounts',async()=>{
  const teacher=env.authenticatedContext('teacher-one',{firebase:{sign_in_provider:'google.com'},email_verified:true});
  await assertFails(setDoc(doc(teacher.firestore(),'classrooms','B10002-g6-c2'),{
    ownerUid:'teacher-one',route,active:true,updatedAt:serverTimestamp()
  }));
  const unverified=env.authenticatedContext('unverified',{firebase:{sign_in_provider:'google.com'},email_verified:false});
  await assertFails(setDoc(doc(unverified.firestore(),'classrooms','B10003-g6-c2'),{
    ownerUid:'unverified',route:{...route,schoolId:'B10003'},active:true,updatedAt:serverTimestamp()
  }));
});

test('student can create a private waiting-room entry before teacher first registers',async()=>{
  const classId='B20001-g5-c1';
  const student=env.authenticatedContext('early-student',{
    firebase:{sign_in_provider:'anonymous'}
  });
  const outsider=env.authenticatedContext('early-outsider',{
    firebase:{sign_in_provider:'anonymous'}
  });
  const teacher=env.authenticatedContext('teacher-one',{
    firebase:{sign_in_provider:'google.com'},email_verified:true
  });
  const otherTeacher=env.authenticatedContext('another-teacher',{
    firebase:{sign_in_provider:'google.com'},email_verified:true
  });
  const waiting=doc(student.firestore(),'preLobbies',classId,'students','early-student');
  await assertSucceeds(setDoc(waiting,{
    name:'미리입장학생',schoolId:'B20001',year:2026,grade:5,classNum:1,
    status:'WAITING',personalUid:null,createdAt:serverTimestamp()
  }));
  assert.equal((await assertSucceeds(getDoc(waiting))).data()?.status,'WAITING');
  await assertFails(getDocs(collection(student.firestore(),'preLobbies',classId,'students')));
  await assertFails(getDoc(doc(outsider.firestore(),'preLobbies',classId,'students','early-student')));
  await assertFails(getDocs(collection(otherTeacher.firestore(),'preLobbies',classId,'students')));
  await assertFails(updateDoc(waiting,{status:'APPROVED'}));
  await assertFails(updateDoc(waiting,{personalUid:'another-uid'}));
  await assertFails(setDoc(doc(outsider.firestore(),'preLobbies',classId,'students','early-student'),{
    name:'학생도용',schoolId:'B20001',year:2026,grade:5,classNum:1,
    status:'APPROVED',personalUid:null,createdAt:serverTimestamp()
  }));
  // The class did not exist when the student arrived. A Google teacher
  // registers it later and can then list and approve the saved student.
  const dir=doc(teacher.firestore(),'classrooms',classId);
  await assertSucceeds(setDoc(dir,{
    ownerUid:'teacher-one',route:{...route,schoolId:'B20001',grade:5,classNum:1},
    active:true,updatedAt:serverTimestamp()
  }));
  await assertSucceeds(getDocs(collection(teacher.firestore(),'preLobbies',classId,'students')));
  await assertFails(getDocs(collection(otherTeacher.firestore(),'preLobbies',classId,'students')));
  await assertSucceeds(updateDoc(doc(teacher.firestore(),'preLobbies',classId,'students','early-student'),{
    status:'APPROVED'
  }));
  await assertFails(updateDoc(waiting,{name:'위조학생'}));
  await assertSucceeds(updateDoc(waiting,{personalUid:'anonymous-student-in-teacher-project'}));
  await assertFails(updateDoc(waiting,{personalUid:'stolen-account'}));
  await assertSucceeds(updateDoc(doc(teacher.firestore(),'preLobbies',classId,'students','early-student'),{
    status:'BLOCKED'
  }));
  await assertFails(updateDoc(waiting,{status:'WAITING'}));
});

test('2026 teacher rooms: two independent Google teachers own same school and class without overwriting',async()=>{
  const key='B40001-g6-c2-y2026';
  const teacher1=env.authenticatedContext('teacher-alpha',{
    firebase:{sign_in_provider:'google.com'},email_verified:true
  });
  const teacher2=env.authenticatedContext('teacher-beta',{
    firebase:{sign_in_provider:'google.com'},email_verified:true
  });
  const anon=env.authenticatedContext('student-park',{
    firebase:{sign_in_provider:'anonymous'}
  });
  const publicRoute={...route,schoolId:'B40001',schoolName:'샘플학교',
    grade:6,classNum:2,year:2026,folderId:'B40001-2026-g6-c2'};
  const teacherRoom=(ownerUid:string,teacherName:string)=>({
    ownerUid,teacherName,teacherType:'HOMEROOM',scope:'CLASS',
    route:{...publicRoute,teacherUid:'personal-'+ownerUid},active:true,updatedAt:serverTimestamp()
  });
  await assertSucceeds(setDoc(doc(teacher1.firestore(),'classGroups',key,'rooms','teacher-alpha'),
    teacherRoom('teacher-alpha','김선생')));
  await assertSucceeds(setDoc(doc(teacher2.firestore(),'classGroups',key,'rooms','teacher-beta'),
    teacherRoom('teacher-beta','박선생')));
  const choices=await assertSucceeds(getDocs(collection(anon.firestore(),'classGroups',key,'rooms')));
  assert.equal(choices.docs.length,2);
  await assertFails(setDoc(doc(teacher2.firestore(),'classGroups',key,'rooms','teacher-alpha'),
    teacherRoom('teacher-beta','침입자')));
  await assertFails(setDoc(doc(teacher2.firestore(),'classGroups',
    'B40001-g6-c3-y2026','rooms','teacher-beta'),{
    ...teacherRoom('teacher-beta','잘못된학교'),
    route:{...publicRoute,folderId:'OTHER-SCHOOL-2026-g6-c2'}
  }));

  const base=doc(anon.firestore(),'classGroups',key,'students','student-park');
  await assertSucceeds(setDoc(base,{name:'이학생',schoolId:'B40001',
    year:2026,grade:6,classNum:2,createdAt:serverTimestamp()}));
  // Browser reopening must resume the same UID and registered name.
  // Neither a renamed form entry nor another student's account may take it over.
  assert.equal((await assertSucceeds(getDoc(base))).data()?.name,'이학생');
  await assertFails(updateDoc(base,{name:'다른학생'}));
  const otherAnon=env.authenticatedContext('another-browser-student',{
    firebase:{sign_in_provider:'anonymous'}
  });
  await assertFails(getDoc(doc(otherAnon.firestore(),'classGroups',key,'students','student-park')));
  await assertFails(getDocs(collection(anon.firestore(),'classGroups',key,'students')));
  const selected=doc(anon.firestore(),'classGroups',key,'rooms','teacher-alpha','students','student-park');
  await assertSucceeds(setDoc(selected,{name:'이학생',schoolId:'B40001',
    year:2026,grade:6,classNum:2,status:'WAITING',personalUid:null,createdAt:serverTimestamp()}));
  assert.equal((await assertSucceeds(getDoc(selected))).data()?.status,'WAITING');
  await assertFails(getDocs(collection(anon.firestore(),'classGroups',key,
    'rooms','teacher-alpha','students')));
  await assertFails(getDocs(collection(teacher2.firestore(),'classGroups',key,
    'rooms','teacher-alpha','students')));
  await assertSucceeds(getDocs(collection(teacher1.firestore(),'classGroups',key,
    'rooms','teacher-alpha','students')));
  await assertFails(updateDoc(selected,{status:'APPROVED'}));
  await assertFails(updateDoc(doc(teacher2.firestore(),'classGroups',key,
    'rooms','teacher-alpha','students','student-park'),{status:'APPROVED'}));
  await assertSucceeds(updateDoc(doc(teacher1.firestore(),'classGroups',key,
    'rooms','teacher-alpha','students','student-park'),{status:'APPROVED'}));
  await assertSucceeds(updateDoc(selected,{personalUid:'student-personal-alpha'}));
  await assertFails(updateDoc(selected,{personalUid:'spoofed-personal-id'}));
  await assertSucceeds(updateDoc(selected,{status:'LEFT'}));
  await assertFails(updateDoc(selected,{status:'APPROVED'}));
  await assertSucceeds(updateDoc(selected,{status:'WAITING'}));

  // When a student selects teacher 2 they create a different roster record.
  const selected2=doc(anon.firestore(),'classGroups',key,'rooms','teacher-beta','students','student-park');
  await assertSucceeds(setDoc(selected2,{name:'이학생',schoolId:'B40001',
    year:2026,grade:6,classNum:2,status:'WAITING',personalUid:null,createdAt:serverTimestamp()}));
  const secondRoster=await assertSucceeds(getDocs(collection(teacher2.firestore(),
    'classGroups',key,'rooms','teacher-beta','students')));
  assert.equal(secondRoster.docs.length,1);
});
test('subject teacher grade-wide room accepts different homeroom classes, but only that teacher can approve',async()=>{
  const key='B40001-g6-y2026';
  const teacher=env.authenticatedContext('subject-teacher',{
    firebase:{sign_in_provider:'google.com'},email_verified:true
  });
  const student=env.authenticatedContext('subject-student',{
    firebase:{sign_in_provider:'anonymous'}
  });
  const room=doc(teacher.firestore(),'gradeGroups',key,'rooms','subject-teacher');
  await assertSucceeds(setDoc(room,{
    ownerUid:'subject-teacher',teacherName:'음악선생',
    teacherType:'SUBJECT',scope:'GRADE',
    route:{...route,schoolId:'B40001',year:2026,grade:6,classNum:1,
      folderId:'B40001-2026-g6-c1',
      teacherUid:'personal-subject'},active:true,updatedAt:serverTimestamp()
  }));
  const own=doc(student.firestore(),'gradeGroups',key,'rooms','subject-teacher',
    'students','subject-student');
  await assertSucceeds(setDoc(own,{
    name:'3반학생',schoolId:'B40001',year:2026,grade:6,classNum:3,
    status:'WAITING',personalUid:null,createdAt:serverTimestamp()
  }));
  await assertFails(updateDoc(own,{status:'APPROVED'}));
  await assertSucceeds(updateDoc(doc(teacher.firestore(),'gradeGroups',key,
    'rooms','subject-teacher','students','subject-student'),{status:'APPROVED'}));
  const wrongYear=doc(student.firestore(),'gradeGroups','B40001-g6-y2027',
    'rooms','subject-teacher','students','subject-student');
  await assertFails(setDoc(wrongYear,{
    name:'3반학생',schoolId:'B40001',year:2027,grade:6,classNum:3,
    status:'WAITING',personalUid:null,createdAt:serverTimestamp()
  }));
});

test('teacher can remove only their own room members after disabling the room',async()=>{
  const key='B60001-g6-c3-y2026';
  const teacher=env.authenticatedContext('cleanup-owner',{firebase:{sign_in_provider:'google.com'},email_verified:true});
  const stranger=env.authenticatedContext('cleanup-stranger',{firebase:{sign_in_provider:'google.com'},email_verified:true});
  const student=env.authenticatedContext('cleanup-student',{firebase:{sign_in_provider:'anonymous'}});
  const room=doc(teacher.firestore(),'classGroups',key,'rooms','cleanup-owner');
  const record={ownerUid:'cleanup-owner',teacherName:'담임교사',teacherType:'HOMEROOM',scope:'CLASS',
    route:{...route,schoolId:'B60001',grade:6,classNum:3,year:2026,
      folderId:'B60001-2026-g6-c3',teacherUid:'personal-cleanup-owner'},
    active:true,updatedAt:serverTimestamp()};
  await assertSucceeds(setDoc(room,record));
  const studentPath=['classGroups',key,'rooms','cleanup-owner','students','cleanup-student'];
  const member=doc(student.firestore(),...studentPath);
  await assertSucceeds(setDoc(member,{name:'가학생',schoolId:'B60001',year:2026,grade:6,classNum:3,
    status:'WAITING',personalUid:null,createdAt:serverTimestamp()}));
  await assertFails(deleteDoc(doc(teacher.firestore(),...studentPath)));
  await assertFails(updateDoc(doc(stranger.firestore(),'classGroups',key,'rooms','cleanup-owner'),{
    active:false,updatedAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(room,{active:false,updatedAt:serverTimestamp()}));
  await assertFails(deleteDoc(doc(stranger.firestore(),...studentPath)));
  await assertFails(deleteDoc(member));
  await assertFails(setDoc(doc(student.firestore(),'classGroups',key,'rooms','cleanup-owner','students','another-student'),{
    name:'나학생',schoolId:'B60001',year:2026,grade:6,classNum:3,
    status:'WAITING',personalUid:null,createdAt:serverTimestamp()}));
  await assertSucceeds(deleteDoc(doc(teacher.firestore(),...studentPath)));
  assert.equal((await assertSucceeds(getDocs(collection(teacher.firestore(),
    'classGroups',key,'rooms','cleanup-owner','students')))).empty,true);
});

test('same name in same class from a different anonymous UID is a collision, not a recoverable identity',()=>{
  const approved={uid:'original-uid',name:'김기동',classNum:2,status:'APPROVED'};
  const returning={uid:'new-uid',name:'김기동',classNum:2,status:'WAITING'};
  assert.deepEqual(conflictsWithExistingStudent([approved,returning],returning),[approved]);
  assert.deepEqual(conflictsWithExistingStudent([approved],{...approved}),[]);
  assert.deepEqual(conflictsWithExistingStudent([approved],{...returning,classNum:3}),[]);
  assert.deepEqual(conflictsWithExistingStudent([approved],{...returning,name:'이승신'}),[]);
  assert.deepEqual(conflictsWithExistingStudent([{...approved,status:'BLOCKED'}],returning),[]);
});

test("reload never displays another student's saved name when tab, auth or Firestore identity changes",()=>{
  const alice={uid:'student-a',name:'학생가'};
  const bob={uid:'student-b',name:'학생나'};
  assert.equal(canRestoreStudent(alice,'student-a','student-a',alice),true);
  assert.equal(canRestoreStudent(alice,'student-a','',alice),true);
  assert.equal(canRestoreStudent(alice,'student-b','student-a',alice),false);
  assert.equal(canRestoreStudent(bob,'student-b','student-a',bob),false);
  assert.equal(canRestoreStudent(alice,'student-a','student-a',bob),false);
  assert.equal(canRestoreStudent(alice,'student-a','student-a',{...alice,name:'다른 이름'}),false);
  assert.equal(canRestoreStudent(alice,null,'student-a',alice),false);
  assert.equal(canRestoreStudent(alice,'student-a','student-a',null),false);
});

test('students leaving or being blocked disappear from teacher waiting roster without deleting identity',()=>{
  const rows=[
    {uid:'approved-student',name:'가',classNum:2,status:'APPROVED'},
    {uid:'waiting-student',name:'나',classNum:2,status:'WAITING'},
    {uid:'left-student',name:'다',classNum:2,status:'LEFT'},
    {uid:'blocked-student',name:'라',classNum:2,status:'BLOCKED'}
  ];
  assert.deepEqual(visibleRoomMembers(rows).map(row=>row.uid),
    ['approved-student','waiting-student']);
  // When the same account returns, existing UID is restored instead of
  // creating a duplicate display row.
  assert.deepEqual(visibleRoomMembers(rows.map(row=>row.uid==='left-student'
    ?{...row,status:'WAITING'}:row)).map(row=>row.uid),
    ['approved-student','waiting-student','left-student']);
});

test('teacher-verified account replacement blocks old directory identity and approves new waiting identity',async()=>{
  const teacher=env.authenticatedContext('replacement-teacher',{
    firebase:{sign_in_provider:'google.com'},email_verified:true
  });
  const original=env.authenticatedContext('replacement-old',{
    firebase:{sign_in_provider:'anonymous'}
  });
  const arriving=env.authenticatedContext('replacement-new',{
    firebase:{sign_in_provider:'anonymous'}
  });
  const group='B40002-g6-c2-y2026';
  const base=['classGroups',group,'rooms','replacement-teacher'] as const;
  const routeForRoom={...route,schoolId:'B40002',schoolName:'샘플학교',
    folderId:'B40002-2026-g6-c2',teacherUid:'replacement-personal-teacher'};
  await assertSucceeds(setDoc(doc(teacher.firestore(),...base),{
    ownerUid:'replacement-teacher',teacherName:'교사',teacherType:'HOMEROOM',
    scope:'CLASS',route:routeForRoom,active:true,updatedAt:serverTimestamp()
  }));
  const oldRef=doc(original.firestore(),...base,'students','replacement-old');
  const newRef=doc(arriving.firestore(),...base,'students','replacement-new');
  const member={
    name:'1번 같은학생',schoolId:'B40002',year:2026,grade:6,classNum:2,
    status:'WAITING' as const,personalUid:null,createdAt:serverTimestamp()
  };
  await assertSucceeds(setDoc(oldRef,member));
  await assertSucceeds(setDoc(newRef,member));
  const oldAdmin=doc(teacher.firestore(),...base,'students','replacement-old');
  const newAdmin=doc(teacher.firestore(),...base,'students','replacement-new');
  await assertSucceeds(updateDoc(oldAdmin,{status:'APPROVED'}));
  // A newly signed-in student cannot approve themselves or take over the old UID.
  await assertFails(updateDoc(newRef,{status:'APPROVED'}));
  await assertFails(updateDoc(oldRef,{status:'BLOCKED'}));
  const room=doc(teacher.firestore(),...base);
  const old={...member,uid:oldRef.id,status:'APPROVED' as const};
  const incoming={...member,uid:newRef.id};
  await env.withSecurityRulesDisabled(async (admin:any)=>{
    const db=admin.firestore(),batch=writeBatch(db);
    for(let i=2;i<=30;i++)for(const status of ['APPROVED','WAITING']){
      batch.set(doc(db,...base,'students',status+i),{...member,status,name:i+'번 같은학생'});
    }
    await batch.commit();
  });
  const numbered=numberedRoomMembers(room,member.name);
  assert.equal((await getDocs(collection(room,'students'))).size,60);
  assert.equal((await getDocs(numbered)).size,2);
  await assertFails(getDocs(numberedRoomMembers(doc(arriving.firestore(),...base),member.name)));
  assert.throws(()=>numberedRoomMembers(room,'번호없음'),/번호/);
  await assert.rejects(()=>replaceApprovedRoomStudent(room,{...old,personalUid:'stale'},incoming),/변경/);
  const other=env.authenticatedContext('third-device',{firebase:{sign_in_provider:'anonymous'}});
  await setDoc(doc(other.firestore(),...base,'students','third-device'),{...member,name:'1번 다른학생'});
  assert.equal((await getDocs(numbered)).size,3);
  await assert.rejects(()=>replaceApprovedRoomStudent(room,old,incoming),/같은 번호/);
  assert.equal((await getDoc(oldRef)).data()?.status,'APPROVED');
  assert.equal((await getDoc(newRef)).data()?.status,'WAITING');
  await updateDoc(doc(room,'students','third-device'),{status:'BLOCKED'});
  await assertSucceeds(replaceApprovedRoomStudent(room,old,incoming));
  assert.equal((await assertSucceeds(getDoc(oldRef))).data()?.status,'BLOCKED');
  assert.equal((await assertSucceeds(getDoc(newRef))).data()?.status,'APPROVED');
  await assertFails(updateDoc(oldRef,{status:'WAITING'}));
  await assertFails(updateDoc(newRef,{name:'다른 학생'}));
});

import {previewYearEnd,finishYearEnd} from '../src/lib/yearEnd';

test('학년말 정리는 같은 교사의 다른 학급으로 연결된 학년 대기실과 타 교사 명단을 보존한다',async()=>{
  const owner='end-teacher';
  const shared=env.authenticatedContext(owner,{firebase:{sign_in_provider:'google.com'},email_verified:true}).firestore();
  const f={id:'B10001-2026-g6-c2',schoolId:'B10001',year:2026,grade:6,classNum:2,label:'6학년 2반'};
  const path='classGroups/B10001-g6-c2-y2026/rooms/';
  const grade='gradeGroups/B10001-g6-y2026/rooms/'+owner;
  const room=doc(shared,path+owner);
  const alternate=doc(shared,grade);
  const entry={route:{...route,folderId:f.id},ownerUid:owner,scope:'CLASS',active:true};
  await env.withSecurityRulesDisabled(async admin=>{
    const db=admin.firestore();
    const ctx={db,uid:route.teacherUid,projectId:route.projectId} as any;
    await setDoc(doc(db,'teachers',ctx.uid,'classrooms',f.id),f);
    await setDoc(doc(db,path+owner),entry);
    await setDoc(doc(db,path+'another'),{...entry,ownerUid:'another'});
    await setDoc(doc(db,grade),{...entry,scope:'GRADE',route:{...route,folderId:'another-class'}});
    for(const prefix of [path+owner,grade,path+'another'])
      await setDoc(doc(db,prefix+'/students/stu'),{status:'APPROVED'});
    const preview=await previewYearEnd(ctx,f,[room,alternate],{surveys:false,drafts:false,published:false});
    assert.equal(preview.rooms.length,1);
    await finishYearEnd(preview);
    assert.equal((await getDoc(room)).get('active'),false);
    assert.equal((await getDocs(collection(room,'students'))).size,0);
    for(const prefix of [grade,path+'another']){
      assert.equal((await getDoc(doc(db,prefix))).get('active'),true);
      assert.equal((await getDoc(doc(db,prefix+'/students/stu'))).exists(),true);
    }
  });
});

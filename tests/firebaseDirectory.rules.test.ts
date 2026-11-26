import {after,before,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,getDoc,getDocs,collection,setDoc,updateDoc,serverTimestamp} from 'firebase/firestore';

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

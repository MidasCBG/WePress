import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, setDoc, updateDoc, Timestamp, serverTimestamp } from 'firebase/firestore';
import { ownerPinnedRules } from '../src/lib/firebaseFirestoreSetup';
import { assertNewspaperCount, createPersonalNewspapers, savePersonalArticle, listPersonalArticles, savePersonalLayout, validateClassFolder } from '../src/lib/personalFirestore';

const projectId='demo-wepress-owner-security';
let env:any;

before(async()=>{
  env=await initializeTestEnvironment({
    projectId,
    firestore:{rules:ownerPinnedRules('teacher-uid-a')},
  });
});
after(async()=>{if(env)await env.cleanup();});

test('owner may write and read own teacher data',async()=>{
  const ctx=env.authenticatedContext('teacher-uid-a',{
    firebase:{sign_in_provider:'google.com'}
  });
  const ref=doc(ctx.firestore(),'teachers','teacher-uid-a','classrooms','2027-g6-c3');
  await assertSucceeds(setDoc(ref,{year:2027,grade:6,classNum:3}));
  const snapshot=await assertSucceeds(getDoc(ref));
  assert.equal(snapshot.data()?.year,2027);
});

test('another Google user may not create a competing tenant in same project',async()=>{
  const ctx=env.authenticatedContext('teacher-uid-b',{
    firebase:{sign_in_provider:'google.com'}
  });
  await assertFails(setDoc(doc(ctx.firestore(),'teachers','teacher-uid-b'),{owner:true}));
  await assertFails(getDoc(doc(ctx.firestore(),'teachers','teacher-uid-a')));
});

test('owner cannot access arbitrary paths outside personal teacher namespace',async()=>{
  const ctx=env.authenticatedContext('teacher-uid-a',{
    firebase:{sign_in_provider:'google.com'}
  });
  await assertFails(setDoc(doc(ctx.firestore(),'public','leak'),{private:true}));
});

test('password or anonymous auth cannot read owner documents',async()=>{
  const anonymous=env.unauthenticatedContext();
  const notGoogle=env.authenticatedContext('teacher-uid-a',{
    firebase:{sign_in_provider:'password'}
  });
  await assertFails(getDoc(doc(anonymous.firestore(),'teachers','teacher-uid-a')));
  await assertFails(getDoc(doc(notGoogle.firestore(),'teachers','teacher-uid-a')));
});

test('repository default rules deny everyone',()=>{
  const rules=readFileSync('firestore.rules','utf8');
  assert.match(rules,/allow read, write: if false;/);
  assert.doesNotMatch(rules,/allow read, write: if owner\(/);
});

test('newspaper quantity and class folder validation',()=>{
  for(const count of [1,2,9,20])assert.equal(assertNewspaperCount(count),count);
  for(const count of [0,-1,21,1.5,'two',null])assert.throws(()=>assertNewspaperCount(count));
  assert.equal(validateClassFolder(2027,6,3).id,'2027-g6-c3');
  assert.throws(()=>validateClassFolder(2027,7,1));
});

test('atomic creation writes exactly two papers and request replay writes zero',async()=>{
  const db=env.authenticatedContext('teacher-uid-a',{
    firebase:{sign_in_provider:'google.com'}
  }).firestore();
  const ctx={uid:'teacher-uid-a',projectId,db,user:{uid:'teacher-uid-a'}} as any;
  const folderRef=doc(db,'teachers','teacher-uid-a','classrooms','2027-g6-c3');
  await setDoc(folderRef,{id:'2027-g6-c3',year:2027,grade:6,classNum:3});
  const draft={
    classFolderId:'2027-g6-c3', schoolId:'test-school', teacherName:'Teacher',
    teacherType:'HOMEROOM',grade:6,classNum:3,
  };
  const requestId=crypto.randomUUID();
  const created=await createPersonalNewspapers(ctx,draft,2,requestId);
  assert.equal(created.length,2);
  const papersRef=collection(db,'teachers','teacher-uid-a','newspapers');
  const saved=await getDocs(papersRef);
  assert.equal(saved.size,2);
  const again=await createPersonalNewspapers(ctx,draft,2,requestId);
  assert.deepEqual(again.map(x=>x.id),created.map(x=>x.id));
  assert.equal((await getDocs(papersRef)).size,2);
  await assert.rejects(()=>createPersonalNewspapers(ctx,draft,9,requestId));
  await assert.rejects(()=>createPersonalNewspapers(ctx,{...draft,classFolderId:'2028-g5-c1'},1,crypto.randomUUID()));

  const next=await createPersonalNewspapers(ctx,draft,9,crypto.randomUUID());
  assert.equal(next.length,9);
  assert.equal((await getDocs(papersRef)).size,11);
});

test('teacher can save article and layout while another teacher cannot read them',async()=>{
  const db=env.authenticatedContext('teacher-uid-a',{
    firebase:{sign_in_provider:'google.com'}
  }).firestore();
  const ctx={uid:'teacher-uid-a',projectId,db,user:{uid:'teacher-uid-a'}} as any;
  const [paper]=await createPersonalNewspapers(ctx,{
    classFolderId:'2027-g6-c3',schoolId:'test-school',teacherName:'Teacher',
    teacherType:'HOMEROOM',grade:6,classNum:3
  },1,crypto.randomUUID());
  await savePersonalArticle(ctx,{
    id:'article-1',newspaperId:paper.id,authorId:'student-1',
    authorName:'Test student',title:'Our class',content:'Hello',submitted:true
  });
  const articles=await listPersonalArticles(ctx,paper.id);
  assert.equal(articles.length,1);
  assert.equal(articles[0].content,'Hello');
  await savePersonalLayout(ctx,paper.id,[{articleId:'article-1',x:0,y:0}],[],'EDITING');
  const paperDoc=await getDoc(doc(db,'teachers','teacher-uid-a','newspapers',paper.id));
  assert.equal(paperDoc.data()?.status,'EDITING');
  const other=env.authenticatedContext('teacher-uid-b',{
    firebase:{sign_in_provider:'google.com'}
  }).firestore();
  await assertFails(getDoc(doc(other,'teachers','teacher-uid-a','newspapers',paper.id,'articles','article-1')));
});

test('one-use anonymous invitation only grants own article in one newspaper',async()=>{
  const ownerDb=env.authenticatedContext('teacher-uid-a',{
    firebase:{sign_in_provider:'google.com'}
  }).firestore();
  const other=env.authenticatedContext('student-other',{
    firebase:{sign_in_provider:'anonymous'}
  }).firestore();
  const student=env.authenticatedContext('student-invited',{
    firebase:{sign_in_provider:'anonymous'}
  }).firestore();
  const teacherRoot=['teachers','teacher-uid-a'];
  const paperId='paper-invite-1';
  const paper=doc(ownerDb,...teacherRoot,'newspapers',paperId);
  await setDoc(paper,{schoolId:'test-school',classFolderId:'2027-g6-c3',status:'WRITING'});
  const expiresAt=Timestamp.fromMillis(Date.now()+3600000);
  const accessExpiresAt=Timestamp.fromMillis(Date.now()+90*24*3600000);
  const invite=doc(ownerDb,...teacherRoot,'invitations','single-use-invite-1');
  await setDoc(invite,{
    projectId,teacherUid:'teacher-uid-a',schoolId:'test-school',
    classFolderId:'2027-g6-c3',newspaperId:paperId,expiresAt,accessExpiresAt,
    studentUid:null,status:'open'
  });
  const inviteStudent=doc(student,...teacherRoot,'invitations','single-use-invite-1');
  await assertSucceeds(getDoc(inviteStudent));
  await assertSucceeds(updateDoc(inviteStudent,{studentUid:'student-invited',status:'claimed'}));
  await assertFails(updateDoc(doc(other,...teacherRoot,'invitations','single-use-invite-1'),{
    studentUid:'student-other',status:'claimed'
  }));
  const access=doc(student,...teacherRoot,'studentAccess','student-invited');
  await assertSucceeds(setDoc(access,{
    invitationId:'single-use-invite-1',newspaperId:paperId,
    active:true,expiresAt:accessExpiresAt
  }));
  await assertSucceeds(getDoc(doc(student,...teacherRoot,'newspapers',paperId)));
  await assertFails(getDoc(doc(student,...teacherRoot,'newspapers','another-paper')));
  const article=doc(student,...teacherRoot,'newspapers',paperId,'articles','student-invited');
  const empty=await assertSucceeds(getDoc(article));
  assert.equal(empty.exists(),false);
  await assertSucceeds(setDoc(article,{
    authorUid:'student-invited',title:'Hello class',content:'My own article',
    submitted:false,updatedAt:serverTimestamp()
  }));
  const saved=await assertSucceeds(getDoc(article));
  assert.equal(saved.data()?.content,'My own article');
  await assertFails(setDoc(doc(student,...teacherRoot,'newspapers',paperId,'articles','other-student'),{
    authorUid:'other-student',title:'Spoofed',content:'Disallowed',submitted:true,
    updatedAt:serverTimestamp()
  }));
  await assertFails(updateDoc(article,{authorUid:'other-student'}));
  await assertFails(setDoc(doc(other,...teacherRoot,'studentAccess','student-other'),{
    invitationId:'single-use-invite-1',newspaperId:paperId,
    active:true,expiresAt:accessExpiresAt
  }));
  await assertFails(getDoc(doc(other,...teacherRoot,'newspapers',paperId)));
  await updateDoc(paper,{status:'PUBLISHED'});
  await assertFails(updateDoc(article,{title:'Unauthorized after publication',updatedAt:serverTimestamp()}));
  await updateDoc(doc(ownerDb,...teacherRoot,'studentAccess','student-invited'),{active:false});
  await assertFails(getDoc(doc(student,...teacherRoot,'newspapers',paperId)));
});

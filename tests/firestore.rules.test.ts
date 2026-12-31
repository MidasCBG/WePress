import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, query, where, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, onSnapshot, Timestamp, serverTimestamp } from 'firebase/firestore';
import { ownerPinnedRules, isDefaultDenyRules, isPollableGoogleOperation, makeReleasePatchRequest } from '../src/lib/firebaseFirestoreSetup';
import { assertNewspaperCount, createPersonalNewspapers, verifyPersonalNewspaperJoin, savePersonalArticle, listPersonalArticles, savePersonalLayout, validateClassFolder, schoolClassFolderId } from '../src/lib/personalFirestore';
import {initialLayout,loadEditorialSnapshot,saveEditorialLayout,publishEditorial,validateLayout,correctEditorialArticle,requestArticleRevision,duplicateEditorialArticle,deleteDuplicatedEditorialArticle} from '../src/lib/personalEditorial';
import {adjustPageItem,applyPageAdjustment,hitTestOverlap} from '../src/lib/personalPageGeometry';
import {snapLayout,placeArticle,removeArticle,resizeBoundary,fontSizeForArticle,estimateOverflow} from '../src/lib/personalMagneticLayout';
import {defaultDesign,validateDesign} from '../src/lib/personalDesign';
import {buildSharedPreview} from '../src/lib/personalSharedPreview';
import {createNewspaperSlots,assignArticle,vacateSlot,restoreReserved,slotArticles,validateSlots,resizeSlotEdge} from '../src/lib/personalSlots';
import {validateMastheadLogo,MAX_MASTHEAD_LOGO_CHARS} from '../src/lib/personalDesign';
import {setPersonalStudentEditor,submitEditorProposal,swapEditorSlots,readEditorProposal,applyEditorProposal,dismissEditorProposal} from '../src/lib/personalEditorDelegation';
import {electSelfAsEditor,beginEditorSession,commitEditorDesign,requestStudentPublication,editingIsActive,normalizeSharedView} from '../src/lib/personalEditorWorkspace';
import {editorDraftKey,parseEditorDraft,EDITOR_DRAFT_FORMAT,EDITOR_DRAFT_LIFETIME_MS} from '../src/lib/personalEditorDraft';
import {normalizeNewspaperCode,confirmStudentNewspaperCode,matchesInvitedClass} from '../src/lib/personalJoinCode';
import {preparePrintableNewspaper} from '../src/lib/personalPrint';
import {measuredOverflow,inspectRenderedNewspaper,printOverflowMessage} from '../src/lib/personalPrintPreflight';
import {articleRevisionToken,saveMyPersonalArticle,getMyPersonalArticle} from '../src/lib/personalStudent';
import {listStudentInvitations,revokeStudentInvitation} from '../src/lib/personalInvitations';
import {createPersonalSurvey,listPersonalSurveys,getMySurveyAnswer,submitMySurveyAnswer,listTeacherSurveyResults,setSurveyActive,validateSurvey} from '../src/lib/personalSurveys';
import {validatePreviewImageData,saveMyArticlePhoto,getMyArticlePhoto,deleteMyArticlePhoto,MAX_IMAGE_DATA_URL_CHARS,listTeacherArticlePhotos} from '../src/lib/personalPhotos';
import {validateClassSurvey,validateClassAnswers,classSurveyFolder,createClassSurvey,submitClassSurvey,aggregateClassSurvey} from '../src/lib/studentClassSurveys';
import {resolveNewspaperCode,verifyReturningPaperAccess} from '../src/lib/newspaperReentry';
import {defaultImagePosition,validateImagePositions,mapPositions,saveMyImagePositions,loadMyImagePositions,listTeacherImagePositions} from '../src/lib/articleImagePositions';
import {createTypoPatch,applyTypoPatches} from '../src/lib/editorProofs';
import {requestArticleUnlock,approveArticleUnlock,watchMyArticleUnlock} from '../src/lib/articleUnlockRequests';
import {requestEditorTransfer,answerEditorTransfer} from '../src/lib/editorTransferRequests';
import {sendEditorRevisionRequest,resolveMyEditorRevision} from '../src/lib/editorRevisionRequests';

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
  await setDoc(paper,{schoolId:'test-school',classFolderId:'2027-g6-c3',status:'WRITING',
    code:'9876',memos:[{note:'teacher-only'}]});
  await setDoc(doc(ownerDb,...teacherRoot,'publicPapers',paperId),{
    title:'Public newspaper',status:'WRITING'
  });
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
  await assertFails(getDoc(doc(student,...teacherRoot,'newspapers',paperId)));
  const visible=await assertSucceeds(getDoc(doc(student,...teacherRoot,'publicPapers',paperId)));
  assert.equal(visible.data()?.title,'Public newspaper');
  assert.equal(visible.data()?.code,undefined);
  assert.equal(visible.data()?.memos,undefined);
  await assertFails(getDoc(doc(student,...teacherRoot,'publicPapers','another-paper')));
  const article=doc(student,...teacherRoot,'newspapers',paperId,'articles','student-invited');
  const empty=await assertSucceeds(getDoc(article));
  assert.equal(empty.exists(),false);
  await assertSucceeds(setDoc(article,{
    authorUid:'student-invited',title:'Hello class',subtitle:'Our shared news',content:'My own article',
    submitted:false,updatedAt:serverTimestamp()
  }));
  const saved=await assertSucceeds(getDoc(article));
  assert.equal(saved.data()?.content,'My own article');
  assert.equal(saved.data()?.subtitle,'Our shared news');
  await assertFails(setDoc(doc(student,...teacherRoot,'newspapers',paperId,'articles','other-student'),{
    authorUid:'other-student',title:'Spoofed',content:'Disallowed',submitted:true,
    updatedAt:serverTimestamp()
  }));
  await assertFails(updateDoc(article,{authorUid:'other-student'}));
  await assertFails(updateDoc(article,{subtitle:'X'.repeat(251),updatedAt:serverTimestamp()}));
  await assertFails(setDoc(doc(other,...teacherRoot,'studentAccess','student-other'),{
    invitationId:'single-use-invite-1',newspaperId:paperId,
    active:true,expiresAt:accessExpiresAt
  }));
  await assertFails(getDoc(doc(other,...teacherRoot,'newspapers',paperId)));
  await updateDoc(paper,{status:'PUBLISHED'});
  await updateDoc(doc(ownerDb,...teacherRoot,'publicPapers',paperId),{status:'PUBLISHED'});
  await assertFails(updateDoc(article,{title:'Unauthorized after publication',updatedAt:serverTimestamp()}));
  await updateDoc(doc(ownerDb,...teacherRoot,'studentAccess','student-invited'),{active:false});
  await assertFails(getDoc(doc(student,...teacherRoot,'publicPapers',paperId)));
});

test('editorial layout is version checked, publishes atomically and locks after publication',async()=>{
  const owner=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const ctx={uid:'teacher-uid-a',projectId,db:owner,user:{uid:'teacher-uid-a'}} as any;
  const [paper]=await createPersonalNewspapers(ctx,{
    schoolId:'test-school',classFolderId:'2027-g6-c3',
    teacherName:'Teacher',teacherType:'HOMEROOM',grade:6,classNum:3
  },1,crypto.randomUUID());
  const articleRef=doc(owner,'teachers','teacher-uid-a','newspapers',paper.id,'articles','author-uid');
  await setDoc(articleRef,{
    authorUid:'author-uid',title:'Test article',content:'Article text',
    submitted:true,updatedAt:serverTimestamp()
  });
  const before=await loadEditorialSnapshot(ctx,paper.id);
  const layout=initialLayout(before.articles);
  assert.equal(layout.length,1);
  assert.equal(layout[0].width,50);
  const nextVersion=await saveEditorialLayout(ctx,paper.id,layout,before.version);
  assert.equal(nextVersion,before.version+1);
  await assert.rejects(()=>saveEditorialLayout(ctx,paper.id,layout,before.version),/다른 화면/);
  await assert.rejects(()=>publishEditorial(ctx,paper.id,before.version),/갱신/);
  await publishEditorial(ctx,paper.id,nextVersion);
  const after=await loadEditorialSnapshot(ctx,paper.id);
  assert.equal(after.status,'PUBLISHED');
  assert.equal(after.version,nextVersion+1);
  await assert.rejects(()=>publishEditorial(ctx,paper.id,after.version),/이미 발간/);
  await assert.rejects(()=>saveEditorialLayout(ctx,paper.id,layout,after.version),/이미 발간/);
  assert.throws(()=>validateLayout([{articleId:'not-present',x:0,y:0,width:50,height:50}],new Set(['author-uid'])));
  assert.throws(()=>validateLayout([{articleId:'author-uid',x:60,y:0,width:50,height:50}],new Set(['author-uid'])));
});

test('unsubmitted articles cannot be placed on the published page',async()=>{
  const owner=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const ctx={uid:'teacher-uid-a',projectId,db:owner,user:{uid:'teacher-uid-a'}} as any;
  const [paper]=await createPersonalNewspapers(ctx,{
    schoolId:'test-school',classFolderId:'2027-g6-c3',
    teacherName:'Teacher',teacherType:'HOMEROOM',grade:6,classNum:3
  },1,crypto.randomUUID());
  await setDoc(doc(owner,'teachers','teacher-uid-a','newspapers',paper.id,'articles','draft-only'),{
    authorUid:'draft-only',title:'Not submitted',content:'Draft',submitted:false
  });
  const snapshot=await loadEditorialSnapshot(ctx,paper.id);
  await assert.rejects(()=>saveEditorialLayout(ctx,paper.id,
    [{articleId:'draft-only',x:0,y:0,width:50,height:50}],snapshot.version),/잘못된 기사/);
  await assert.rejects(()=>publishEditorial(ctx,paper.id,snapshot.version),/기사 한 개 이상/);
});

test('teacher article correction is version-locked and frozen after final publication',async()=>{
  const db=env.authenticatedContext('teacher-uid-a',{
    firebase:{sign_in_provider:'google.com'}
  }).firestore();
  const ctx={uid:'teacher-uid-a',projectId,db,user:{uid:'teacher-uid-a'}} as any;
  const [paper]=await createPersonalNewspapers(ctx,{
    schoolId:'test-school',classFolderId:'2027-g6-c3',
    teacherName:'Teacher',teacherType:'HOMEROOM',grade:6,classNum:3,
  },1,crypto.randomUUID());
  const article=doc(db,'teachers','teacher-uid-a','newspapers',paper.id,'articles','student-correct');
  await setDoc(article,{authorUid:'student-correct',title:'Before',
    content:'Initial text',submitted:true,updatedAt:serverTimestamp()});
  const start=await loadEditorialSnapshot(ctx,paper.id);
  const updated=await correctEditorialArticle(ctx,paper.id,'student-correct','After','Corrected text',start.version,start.articles[0].updatedAtToken);
  assert.equal(updated,start.version+1);
  assert.equal((await getDoc(article)).data()?.content,'Corrected text');
  await assert.rejects(()=>correctEditorialArticle(ctx,paper.id,'student-correct','Stale','No',start.version,start.articles[0].updatedAtToken),/다른 화면/);
  const layout=initialLayout((await loadEditorialSnapshot(ctx,paper.id)).articles);
  const layoutVersion=await saveEditorialLayout(ctx,paper.id,layout,updated);
  await publishEditorial(ctx,paper.id,layoutVersion);
  const publishedArticle=(await loadEditorialSnapshot(ctx,paper.id)).articles[0];
  await assert.rejects(()=>correctEditorialArticle(ctx,paper.id,'student-correct','Too late','No',layoutVersion+1,publishedArticle.updatedAtToken),/최종 발간/);
});

test('teacher feedback appears only on invited author article, revision blocks publication until resubmitted',async()=>{
  const owner=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const student=env.authenticatedContext('feedback-student',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const stranger=env.authenticatedContext('feedback-stranger',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const root=['teachers','teacher-uid-a'];
  const ctx={uid:'teacher-uid-a',projectId,db:owner,user:{uid:'teacher-uid-a'}} as any;
  const [paper]=await createPersonalNewspapers(ctx,{
    schoolId:'test-school',classFolderId:'2027-g6-c3',
    teacherName:'Teacher',teacherType:'HOMEROOM',grade:6,classNum:3
  },1,crypto.randomUUID());
  const expiresAt=Timestamp.fromMillis(Date.now()+3600000);
  const accessExpiresAt=Timestamp.fromMillis(Date.now()+86400000);
  await setDoc(doc(owner,...root,'invitations','feedback-invite'),{
    projectId,teacherUid:'teacher-uid-a',schoolId:'test-school',
    classFolderId:'2027-g6-c3',newspaperId:paper.id,
    expiresAt,accessExpiresAt,status:'claimed',studentUid:'feedback-student'
  });
  await setDoc(doc(owner,...root,'studentAccess','feedback-student'),{
    invitationId:'feedback-invite',newspaperId:paper.id,
    active:true,expiresAt:accessExpiresAt
  });
  const article=doc(student,...root,'newspapers',paper.id,'articles','feedback-student');
  await assertSucceeds(setDoc(article,{
    authorUid:'feedback-student',title:'Initial',content:'Draft',
    submitted:true,updatedAt:serverTimestamp()
  }));
  const initial=await loadEditorialSnapshot(ctx,paper.id);
  // A submitted reporter can no longer edit without revision permission.
  await assertFails(updateDoc(article,{content:'Student changed this',updatedAt:serverTimestamp()}));
  // A teacher-initiated revision remains supported. The teacher reopens the
  // original article directly; a reporter-initiated change needs editor approval.
  const v=await requestArticleRevision(ctx,paper.id,'feedback-student',
    '본문을 보완해 주세요.',initial.version,initial.articles[0].updatedAtToken);
  const feedback=await assertSucceeds(getDoc(article));
  assert.equal(feedback.data()?.teacherFeedback,'본문을 보완해 주세요.');
  assert.equal(feedback.data()?.submitted,false);
  await assertFails(getDoc(doc(stranger,...root,'newspapers',paper.id,'articles','feedback-student')));
  const layout=[{articleId:'feedback-student',x:0,y:0,width:50,height:100}];
  await assert.rejects(()=>saveEditorialLayout(ctx,paper.id,layout,v),/잘못된 기사/);
  await assertSucceeds(updateDoc(article,{content:'Revised copy',submitted:true,updatedAt:serverTimestamp()}));
  const savedVersion=await saveEditorialLayout(ctx,paper.id,layout,v);
  await publishEditorial(ctx,paper.id,savedVersion);
  await assertFails(updateDoc(article,{content:'Too late',updatedAt:serverTimestamp()}));
});

test('automatic rules replacement allows only a strict deny-all default',()=>{
  assert.equal(isDefaultDenyRules(`rules_version = '2';
    service cloud.firestore {
      match /databases/{database}/documents {
        match /{document=**} { allow read, write: if false; }
      }
    }`),true);
  assert.equal(isDefaultDenyRules(`rules_version = '2';
    service cloud.firestore {
      match /databases/{database}/documents {
        match /{document=**} { allow read, write: if true; }
      }
    }`),false);
  assert.equal(isDefaultDenyRules(`rules_version = '2';
    service cloud.firestore {
      match /databases/{database}/documents {
        match /{document=**} { allow read, write: if false; }
        match /public/{docId} { allow read: if true; }
      }
    }`),false);
});

test('student draft saves reject stale revisions after teacher edits and another browser save',async()=>{
  const owner=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const student=env.authenticatedContext('optimistic-student',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const root=['teachers','teacher-uid-a'];
  const ctx={uid:'teacher-uid-a',projectId,db:owner,user:{uid:'teacher-uid-a'}} as any;
  const [paper]=await createPersonalNewspapers(ctx,{
    schoolId:'test-school',classFolderId:'2027-g6-c3',
    teacherName:'Teacher',teacherType:'HOMEROOM',grade:6,classNum:3
  },1,crypto.randomUUID());
  const expiresAt=Timestamp.fromMillis(Date.now()+3600000);
  const accessExpiresAt=Timestamp.fromMillis(Date.now()+86400000);
  await setDoc(doc(owner,...root,'invitations','optimistic-invite'),{
    projectId,teacherUid:'teacher-uid-a',schoolId:'test-school',
    classFolderId:'2027-g6-c3',newspaperId:paper.id,
    status:'claimed',studentUid:'optimistic-student',expiresAt,accessExpiresAt
  });
  await setDoc(doc(owner,...root,'studentAccess','optimistic-student'),{
    invitationId:'optimistic-invite',newspaperId:paper.id,
    active:true,expiresAt:accessExpiresAt
  });
  const personal={link:{teacherUid:'teacher-uid-a'},uid:'optimistic-student',paperId:paper.id,db:student} as any;
  const form={title:'Original',subtitle:'Subtitle',content:'First text',submitted:false};
  const v1=await saveMyPersonalArticle(personal,form,null);
  assert.ok(v1);
  const saved=await getMyPersonalArticle(personal);
  assert.equal(saved?.revisionToken,v1);
  assert.equal(saved?.subtitle,'Subtitle');
  await assert.rejects(()=>saveMyPersonalArticle(personal,{...form,content:'Stale write'},null),/다른 화면/);
  await updateDoc(doc(owner,...root,'newspapers',paper.id,'articles','optimistic-student'),{
    title:'Teacher correction',updatedAt:serverTimestamp()
  });
  await assert.rejects(()=>saveMyPersonalArticle(personal,{...form,content:'Overwritten'},v1),/다른 화면/);
  const latest=await getMyPersonalArticle(personal);
  assert.equal(latest?.title,'Teacher correction');
  const next=await saveMyPersonalArticle(personal,{...form,title:'Student revision',content:'Revised safely'},latest?.revisionToken||null);
  assert.notEqual(next,v1);
  assert.equal((await getMyPersonalArticle(personal))?.content,'Revised safely');
});

test('teacher revokes an unused invite and cannot revoke another paper invite',async()=>{
  const owner=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const ctx={uid:'teacher-uid-a',projectId,db:owner,user:{uid:'teacher-uid-a'}} as any;
  const ref=doc(owner,'teachers','teacher-uid-a','invitations','revokable-unused');
  await setDoc(ref,{
    newspaperId:'paper-a',status:'open',studentUid:null,
    expiresAt:Timestamp.fromMillis(Date.now()+3600000),
    accessExpiresAt:Timestamp.fromMillis(Date.now()+86400000),
  });
  assert.equal((await listStudentInvitations(ctx,'paper-a')).some(i=>i.id==='revokable-unused'),true);
  await assert.rejects(()=>revokeStudentInvitation(ctx,'paper-b','revokable-unused'),/이 신문사/);
  await revokeStudentInvitation(ctx,'paper-a','revokable-unused');
  assert.equal((await getDoc(ref)).data()?.status,'revoked');
});

test('teacher cancellation of claimed invitation also disables student access',async()=>{
  const owner=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const student=env.authenticatedContext('cancelled-student',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const ctx={uid:'teacher-uid-a',projectId,db:owner,user:{uid:'teacher-uid-a'}} as any;
  const inviteRef=doc(owner,'teachers','teacher-uid-a','invitations','cancelled-invite');
  const expiresAt=Timestamp.fromMillis(Date.now()+3600000);
  const accessExpiresAt=Timestamp.fromMillis(Date.now()+86400000);
  await setDoc(inviteRef,{
    newspaperId:'paper-cancel',status:'claimed',studentUid:'cancelled-student',
    expiresAt,accessExpiresAt
  });
  const accessRef=doc(owner,'teachers','teacher-uid-a','studentAccess','cancelled-student');
  await setDoc(accessRef,{
    invitationId:'cancelled-invite',newspaperId:'paper-cancel',
    active:true,expiresAt:accessExpiresAt
  });
  await setDoc(doc(owner,'teachers','teacher-uid-a','publicPapers','paper-cancel'),{
    title:'Safe public title',status:'WRITING',
  });
  const studentPaper=doc(student,'teachers','teacher-uid-a','publicPapers','paper-cancel');
  await assertSucceeds(getDoc(studentPaper));
  await revokeStudentInvitation(ctx,'paper-cancel','cancelled-invite');
  assert.equal((await getDoc(inviteRef)).data()?.status,'revoked');
  assert.equal((await getDoc(accessRef)).data()?.active,false);
  await assertFails(getDoc(studentPaper));
});

test('personal surveys only expose question and own answer, not classmates responses',async()=>{
  const owner=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const student=env.authenticatedContext('survey-student',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const outsider=env.authenticatedContext('survey-stranger',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const root=['teachers','teacher-uid-a'];
  const ctx={uid:'teacher-uid-a',projectId,db:owner,user:{uid:'teacher-uid-a'}} as any;
  const [paper]=await createPersonalNewspapers(ctx,{
    schoolId:'test-school',classFolderId:'2027-g6-c3',
    teacherName:'Teacher',teacherType:'HOMEROOM',grade:6,classNum:3
  },1,crypto.randomUUID());
  const expiresAt=Timestamp.fromMillis(Date.now()+3600000);
  const accessExpiresAt=Timestamp.fromMillis(Date.now()+86400000);
  const invitationId='survey-invite-1';
  await setDoc(doc(owner,...root,'invitations',invitationId),{
    projectId,teacherUid:'teacher-uid-a',schoolId:'test-school',
    classFolderId:'2027-g6-c3',newspaperId:paper.id,
    status:'claimed',studentUid:'survey-student',expiresAt,accessExpiresAt
  });
  await setDoc(doc(owner,...root,'studentAccess','survey-student'),{
    invitationId,newspaperId:paper.id,active:true,expiresAt:accessExpiresAt
  });
  const surveyId=await createPersonalSurvey(ctx,paper.id,
    '가장 좋아하는 활동은 무엇인가요?',['독서','운동','음악']);
  const studentCtx={uid:'survey-student',paperId:paper.id,db:student,
    link:{teacherUid:'teacher-uid-a'}} as any;
  const strangerCtx={uid:'survey-stranger',paperId:paper.id,db:outsider,
    link:{teacherUid:'teacher-uid-a'}} as any;
  assert.equal((await listPersonalSurveys(studentCtx)).length,1);
  assert.equal(await getMySurveyAnswer(studentCtx,surveyId),null);
  await assert.rejects(()=>listPersonalSurveys(strangerCtx));
  assert.equal((await listTeacherSurveyResults(ctx,paper.id))[0].total,0);
  await submitMySurveyAnswer(studentCtx,surveyId,1);
  assert.equal(await getMySurveyAnswer(studentCtx,surveyId),1);
  await assert.rejects(()=>submitMySurveyAnswer(studentCtx,surveyId,0),/이미 참여/);
  const results=await listTeacherSurveyResults(ctx,paper.id);
  assert.equal(results[0].total,1);
  assert.deepEqual(results[0].counts,[0,1,0]);
  await assertFails(getDoc(doc(outsider,...root,'newspapers',paper.id,'surveys',surveyId,'responses','survey-student')));
  await assertFails(getDocs(collection(student,...root,'newspapers',paper.id,'surveys',surveyId,'responses')));
  await assertFails(setDoc(doc(student,...root,'newspapers',paper.id,'surveys',surveyId,'responses','another-person'),{
    choice:0,answeredAt:serverTimestamp()
  }));
  // A second approved student must still not read the first student's answer.
  const second=env.authenticatedContext('survey-student-2',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  await setDoc(doc(owner,...root,'studentAccess','survey-student-2'),{
    invitationId:'second-survey-invite',newspaperId:paper.id,
    active:true,expiresAt:accessExpiresAt
  });
  const secondCtx={uid:'survey-student-2',paperId:paper.id,db:second,
    link:{teacherUid:'teacher-uid-a'}} as any;
  await assertFails(getDoc(doc(second,...root,'newspapers',paper.id,'surveys',
    surveyId,'responses','survey-student')));
  await setSurveyActive(ctx,paper.id,surveyId,false);
  await assert.rejects(()=>submitMySurveyAnswer(secondCtx,surveyId,2));
  assert.equal((await listTeacherSurveyResults(ctx,paper.id))[0].total,1);
});

test('survey validation rejects duplicate and out-of-range options, school publication blocks answers',async()=>{
  assert.deepEqual(validateSurvey('  Question?  ',[' A ',' B ']),{
    question:'Question?',options:['A','B']
  });
  assert.throws(()=>validateSurvey('Q',['Same','Same']));
  assert.throws(()=>validateSurvey('Q',['Only one']));
  assert.throws(()=>validateSurvey('Q',['A','B','C','D','E','F','G']));
  const owner=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const ctx={uid:'teacher-uid-a',projectId,db:owner,user:{uid:'teacher-uid-a'}} as any;
  const [paper]=await createPersonalNewspapers(ctx,{
    schoolId:'test-school',classFolderId:'2027-g6-c3',
    teacherName:'Teacher',teacherType:'HOMEROOM',grade:6,classNum:3
  },1,crypto.randomUUID());
  await updateDoc(doc(owner,'teachers','teacher-uid-a','newspapers',paper.id),{status:'PUBLISHED'});
  await assert.rejects(()=>createPersonalSurvey(ctx,paper.id,'After publishing',['Yes','No']),/이미 발간/);
});

test('photo previews are accessible only to author and teacher, bounded and frozen after publication',async()=>{
  const owner=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const student=env.authenticatedContext('photo-student',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const other=env.authenticatedContext('photo-other',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const ctx={uid:'teacher-uid-a',projectId,db:owner,user:{uid:'teacher-uid-a'}} as any;
  const [paper]=await createPersonalNewspapers(ctx,{
    schoolId:'test-school',classFolderId:'2027-g6-c3',teacherName:'Teacher',
    teacherType:'HOMEROOM',grade:6,classNum:3
  },1,crypto.randomUUID());
  const root=['teachers','teacher-uid-a'];
  const expiresAt=Timestamp.fromMillis(Date.now()+3600000);
  const accessExpiresAt=Timestamp.fromMillis(Date.now()+86400000);
  await setDoc(doc(owner,...root,'invitations','photo-invite'),{
    projectId,teacherUid:'teacher-uid-a',schoolId:'test-school',
    classFolderId:'2027-g6-c3',newspaperId:paper.id,
    status:'claimed',studentUid:'photo-student',expiresAt,accessExpiresAt
  });
  await setDoc(doc(owner,...root,'studentAccess','photo-student'),{
    invitationId:'photo-invite',newspaperId:paper.id,active:true,expiresAt:accessExpiresAt
  });
  const personal={uid:'photo-student',paperId:paper.id,db:student,
    link:{teacherUid:'teacher-uid-a'}} as any;
  const preview='data:image/jpeg;base64,'+'a'.repeat(96);
  validatePreviewImageData(preview);
  assert.throws(()=>validatePreviewImageData('data:image/svg+xml;base64,PHN2Zz4='));
  assert.throws(()=>validatePreviewImageData('data:image/jpeg;base64,'+'a'.repeat(MAX_IMAGE_DATA_URL_CHARS)));
  await saveMyArticlePhoto(personal,preview);
  assert.equal(await getMyArticlePhoto(personal),preview);
  const imagePosition={...defaultImagePosition('photo','기사 문단'),afterParagraph:0,flow:'WRAP' as const,side:'right' as const,width:45,gap:9};
  await saveMyImagePositions(personal,[imagePosition],'기사 문단',['photo']);
  assert.deepEqual(await loadMyImagePositions(personal),[imagePosition]);
  assert.equal((await listTeacherImagePositions(ctx,paper.id))['photo-student'][0].afterParagraph,0);
  await assertFails(getDoc(doc(other,...root,'newspapers',paper.id,'articleMedia','photo-student')));
  await assertFails(setDoc(doc(student,...root,'newspapers',paper.id,'articleMedia','photo-other'),{
    items:[imagePosition],updatedAt:serverTimestamp()
  }));

  assert.equal((await listTeacherArticlePhotos(ctx,paper.id)).length,1);
  await assertFails(getDoc(doc(other,...root,'newspapers',paper.id,'articleImages','photo-student')));
  assert.equal((await assertSucceeds(getDocs(collection(student,...root,'newspapers',paper.id,'articleImages')))).size,1);
  await assertFails(setDoc(doc(student,...root,'newspapers',paper.id,'articleImages','photo-other'),{
    dataUrl:preview,updatedAt:serverTimestamp()
  }));
  await assertFails(setDoc(doc(student,...root,'newspapers',paper.id,'articleImages','photo-student'),{
    dataUrl:'data:image/png;base64,aGVsbG8=',updatedAt:serverTimestamp()
  }));
  await updateDoc(doc(owner,...root,'newspapers',paper.id),{status:'PUBLISHED'});
  await assertFails(setDoc(doc(student,...root,'newspapers',paper.id,'articleImages','photo-student'),{
    dataUrl:preview,updatedAt:serverTimestamp()
  }));
  await assert.rejects(()=>deleteMyArticlePhoto(personal));
});

test('personal canvas keeps draggable and resizable articles within page bounds',()=>{
  const a={articleId:'a',x:0,y:0,width:50,height:50};
  const b={articleId:'b',x:50,y:0,width:50,height:50};
  assert.deepEqual(adjustPageItem(a,500,-50,'move'),{...a,x:50,y:0});
  assert.deepEqual(adjustPageItem(a,500,500,'resize'),{...a,width:100,height:100});
  assert.deepEqual(adjustPageItem(b,-90,-90,'resize'),{...b,width:10,height:10});
  assert.equal(hitTestOverlap(a,b),false);
  assert.equal(hitTestOverlap(a,{...b,x:49}),true);
  const valid=applyPageAdjustment([a,b],'a',0,50,'move');
  assert.equal(valid[0].y,50);
  assert.equal(valid[1].x,50);
  const invalid=applyPageAdjustment([a,b],'a',25,0,'move');
  assert.equal(invalid[0].x,0);
  assert.throws(()=>validateLayout([a,{...b,x:49}],new Set(['a','b'])),/서로 겹칩니다/);
  assert.throws(()=>adjustPageItem(a,Number.NaN,0,'move'));
});

test('magnetic article swap and sidebar insertion reflow without any gaps',()=>{
  let layout=snapLayout(['a','b','c','d']);
  assert.deepEqual(layout.map(x=>[x.x,x.y,x.width,x.height]),[
    [0,0,50,50],[50,0,50,50],[0,50,50,50],[50,50,50,50]]);
  layout=placeArticle(layout,'a','d');
  assert.deepEqual(layout.map(x=>x.articleId),['d','b','c','a']);
  layout=placeArticle(layout,'e','c');
  assert.deepEqual(layout.map(x=>x.articleId),['d','b','e','c','a']);
  layout=removeArticle(layout,'b');
  assert.deepEqual(layout.map(x=>x.articleId),['d','e','c','a']);
  assert.doesNotThrow(()=>validateLayout(layout,new Set(layout.map(x=>x.articleId))));
  assert.throws(()=>snapLayout(Array.from({length:13},(_,i)=>'id'+i)),/최대 12개/);
});
test('magnetic edges resize shared column and adjacent row without overlaps',()=>{
  const initial=snapLayout(['a','b','c','d']);
  const width=resizeBoundary(initial,'a','right',15);
  assert.equal(width[0].width,65);
  assert.equal(width[1].x,65);
  assert.equal(width[1].width,35);
  const height=resizeBoundary(initial,'a','bottom',10);
  assert.equal(height[0].height,60);
  assert.equal(height[1].height,60);
  assert.equal(height[2].y,60);
  assert.equal(height[2].height,40);
  assert.deepEqual(resizeBoundary(initial,'a','left',20),initial);
  assert.doesNotThrow(()=>validateLayout(height,new Set(['a','b','c','d'])));
});
test('masthead and article font settings validate and warn about overflow',()=>{
  const design=defaultDesign('우리 반 신문');
  design.masthead.publishers='편집부';
  design.fonts.a=10;
  assert.equal(validateDesign(design,new Set(['a'])).fonts.a,10);
  assert.equal(fontSizeForArticle(design.fonts,'a'),10);
  assert.equal(estimateOverflow('가'.repeat(2000),25,50,18),true);
  assert.equal(estimateOverflow('짧은 기사',50,50,10),false);
  assert.throws(()=>validateDesign({...design,fonts:{a:24}},new Set(['a'])),/글자 크기/);
  assert.throws(()=>validateDesign({...design,masthead:{...design.masthead,accent:'#ff0000'}},new Set(['a'])),/헤드/);
});

test('teacher can safely share the editorial layout without sharing student identities',async()=>{
  const teacherDb=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const studentDb=env.authenticatedContext('live-share-student',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const stranger=env.authenticatedContext('share-stranger',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const ctx={uid:'teacher-uid-a',projectId,db:teacherDb,user:{uid:'teacher-uid-a'}} as any;
  const [paper]=await createPersonalNewspapers(ctx,{
    schoolId:'test-school',classFolderId:'2027-g6-c3',
    teacherName:'Teacher',teacherType:'HOMEROOM',grade:6,classNum:3
  },1,crypto.randomUUID());
  const p=['teachers','teacher-uid-a'] as const;
  const accessExpiresAt=Timestamp.fromMillis(Date.now()+86400000);
  await setDoc(doc(teacherDb,...p,'studentAccess','live-share-student'),{
    invitationId:'share-invite',newspaperId:paper.id,
    active:true,expiresAt:accessExpiresAt
  });
  const secretAuthor='private-student-uid';
  const articles=[{
    id:'article1',authorUid:secretAuthor,title:'Our class',subtitle:'News',
    content:'Submitted text',submitted:true,updatedAtToken:null,teacherFeedback:'private teacher note'
  }];
  const positions=snapLayout(['article1']);
  const design=defaultDesign('학교 신문');
  const preview=buildSharedPreview(articles,positions,design);
  assert.equal(preview.articles.length,1);
  assert.equal(JSON.stringify(preview).includes(secretAuthor),false);
  assert.equal(JSON.stringify(preview).includes('private teacher note'),false);
  const ref=doc(teacherDb,...p,'publicPapers',paper.id);
  await updateDoc(ref,{sharePreview:true,editorPreview:preview,previewUpdatedAt:serverTimestamp()});
  const clientRef=doc(studentDb,...p,'publicPapers',paper.id);
  const visible=await assertSucceeds(getDoc(clientRef));
  assert.equal(visible.data()?.editorPreview.articles[0].title,'Our class');
  await assertFails(updateDoc(clientRef,{sharePreview:false}));
  await assertFails(getDoc(doc(stranger,...p,'publicPapers',paper.id)));
  await updateDoc(ref,{sharePreview:false,editorPreview:null});
  const hidden=await assertSucceeds(getDoc(clientRef));
  assert.equal(hidden.data()?.sharePreview,false);
});
test('magnetic design and individual fonts save with the layout and reject out-of-range styles',async()=>{
  const owner=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const ctx={uid:'teacher-uid-a',projectId,db:owner,user:{uid:'teacher-uid-a'}} as any;
  const [paper]=await createPersonalNewspapers(ctx,{
    schoolId:'test-school',classFolderId:'2027-g6-c3',
    teacherName:'Teacher',teacherType:'HOMEROOM',grade:6,classNum:3
  },1,crypto.randomUUID());
  const articleRef=doc(owner,'teachers','teacher-uid-a','newspapers',paper.id,'articles','font-article');
  await setDoc(articleRef,{authorUid:'font-article',title:'New text',content:'News',
    submitted:true,updatedAt:serverTimestamp()});
  const initial=await loadEditorialSnapshot(ctx,paper.id);
  const design=defaultDesign('우리 신문');
  design.masthead.kicker='NEWS TODAY';
  design.fonts['font-article']=14;
  const layout=snapLayout(['font-article']);
  await saveEditorialLayout(ctx,paper.id,layout,initial.version,design);
  const after=await loadEditorialSnapshot(ctx,paper.id);
  assert.equal(after.design.masthead.kicker,'NEWS TODAY');
  assert.equal(after.design.fonts['font-article'],14);
});

test('adjustable newspaper title divider validates and keeps older papers unchanged',()=>{
  const legacy=defaultDesign('학급신문');
  assert.equal(legacy.masthead.headerHeightPct,undefined);
  assert.equal(validateDesign(legacy,new Set()).masthead.headerHeightPct,undefined);
  for(const pct of [15,24,40]){
    const changed={...legacy,masthead:{...legacy.masthead,headerHeightPct:pct}};
    assert.equal(validateDesign(changed,new Set()).masthead.headerHeightPct,pct);
  }
  for(const pct of [14,41,24.5]){
    const changed={...legacy,masthead:{...legacy.masthead,headerHeightPct:pct}};
    assert.throws(()=>validateDesign(changed,new Set()),/헤드|높이|길이/);
  }
  const rules=ownerPinnedRules('test-teacher');
  assert.match(rules,/WEPRESS_RULES_V14/);
  assert.match(rules,/headerHeightPct/);
});

test('initial newspaper regions stay fixed when a story returns for revision',()=>{
  let slots=createNewspaperSlots(5);
  assert.equal(slots.length,5);
  assert.equal(slots[4].width,100);
  slots=assignArticle(slots,'story-a','slot-1');
  slots=assignArticle(slots,'story-b','slot-2');
  slots=assignArticle(slots,'story-c','slot-3');
  const before=slots.map(({slotId,x,y,width,height})=>({slotId,x,y,width,height}));
  const revised=vacateSlot(slots,'story-b',true);
  assert.deepEqual(revised.map(({slotId,x,y,width,height})=>({slotId,x,y,width,height})),before);
  assert.equal(revised[1].articleId,null);
  assert.equal(revised[1].reservedArticleId,'story-b');
  assert.equal(revised[0].articleId,'story-a');
  assert.equal(revised[2].articleId,'story-c');
  assert.equal(slotArticles(revised).length,2);
  const restored=restoreReserved(revised,'story-b');
  assert.equal(restored[1].articleId,'story-b');
  assert.equal(restored[1].reservedArticleId,null);
  assert.doesNotThrow(()=>validateSlots(restored,new Set(['story-a','story-b','story-c'])));
  assert.throws(()=>createNewspaperSlots(13),/1~12개/);
});
test('article border resize changes only selected article and preserves neighbor positions',()=>{
  let slots=createNewspaperSlots(4);
  slots=assignArticle(slots,'left-story','slot-1');
  slots=vacateSlot(slots,'left-story',true);
  const narrowed=resizeSlotEdge(slots,'slot-1','right',-12);
  assert.equal(narrowed[0].width,38);
  assert.equal(narrowed[1].x,50);
  assert.equal(narrowed[1].width,50);
  assert.equal(narrowed[2].width,50);
  assert.equal(narrowed[0].reservedArticleId,'left-story');
  const shorter=resizeSlotEdge(narrowed,'slot-1','bottom',-9);
  assert.equal(shorter[0].height,41);
  assert.equal(shorter[2].y,50);
  assert.equal(shorter[2].height,50);
  // Growing into another article must not force neighboring articles to move.
  assert.deepEqual(resizeSlotEdge(shorter,'slot-1','right',20),shorter);
  assert.doesNotThrow(()=>validateSlots(shorter,new Set()));
});
test('newspaper masthead mark allows only small PNG image data',()=>{
  const design=defaultDesign('학교신문');
  const png='data:image/png;base64,'+'a'.repeat(120);
  design.masthead.logoDataUrl=png;
  assert.equal(validateMastheadLogo(png),png);
  assert.equal(validateDesign(design,new Set()).masthead.logoDataUrl,png);
  assert.throws(()=>validateMastheadLogo('data:image/svg+xml;base64,PHN2Zz4='));
  assert.throws(()=>validateMastheadLogo('data:image/png;base64,'+'a'.repeat(MAX_MASTHEAD_LOGO_CHARS)));
});

test('revision request preserves reserved location in personal Firestore across reload',async()=>{
  const owner=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const ctx={uid:'teacher-uid-a',projectId,db:owner,user:{uid:'teacher-uid-a'}} as any;
  const [paper]=await createPersonalNewspapers(ctx,{
    schoolId:'test-school',classFolderId:'2027-g6-c3',
    teacherName:'Teacher',teacherType:'HOMEROOM',grade:6,classNum:3
  },1,crypto.randomUUID());
  for(const id of ['story-one','story-two']){
    await setDoc(doc(owner,'teachers','teacher-uid-a','newspapers',paper.id,'articles',id),{
      authorUid:id,title:id,content:'Story text',submitted:true,updatedAt:serverTimestamp()
    });
  }
  const first=await loadEditorialSnapshot(ctx,paper.id);
  let slots=createNewspaperSlots(4);
  slots=assignArticle(assignArticle(slots,'story-one','slot-1'),'story-two','slot-3');
  const v=await saveEditorialLayout(ctx,paper.id,slotArticles(slots),first.version,
    defaultDesign('학교신문'),slots);
  const before=await loadEditorialSnapshot(ctx,paper.id);
  const updated=await requestArticleRevision(ctx,paper.id,'story-one',
    '기사를 줄여 다시 보내 주세요.',v,
    before.articles.find(a=>a.id==='story-one')!.updatedAtToken);
  const after=await loadEditorialSnapshot(ctx,paper.id);
  assert.equal(after.version,updated);
  assert.equal(after.slots[0].articleId,null);
  assert.equal(after.slots[0].reservedArticleId,'story-one');
  assert.equal(after.slots[2].articleId,'story-two');
  assert.equal(after.slots[2].x,slots[2].x);
  assert.equal(after.slots[2].y,slots[2].y);
  assert.equal(after.items.length,1);
  await assert.rejects(()=>publishEditorial(ctx,paper.id,updated),/비어 있는 신문 영역/);
});

test('only teacher-appointed editor may propose changing newspaper slots',async()=>{
  const teacherDb=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const authorDb=env.authenticatedContext('role-editor',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const otherDb=env.authenticatedContext('role-writer',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const ctx={uid:'teacher-uid-a',projectId,db:teacherDb,user:{uid:'teacher-uid-a'}} as any;
  const [paper]=await createPersonalNewspapers(ctx,{
    schoolId:'test-school',classFolderId:'2027-g6-c3',
    teacherName:'Teacher',teacherType:'HOMEROOM',grade:6,classNum:3
  },1,crypto.randomUUID());
  const teacherRoot=['teachers','teacher-uid-a'];
  const expiresAt=Timestamp.fromMillis(Date.now()+86400000);
  for(const [uid,invitationId] of [['role-editor','editor-invite'],['role-writer','writer-invite']]){
    await setDoc(doc(teacherDb,...teacherRoot,'studentAccess',uid),{
      invitationId,newspaperId:paper.id,active:true,expiresAt
    });
  }
  const studentCtx={uid:'role-editor',db:authorDb,paperId:paper.id,
    link:{teacherUid:'teacher-uid-a'}} as any;
  const writerCtx={uid:'role-writer',db:otherDb,paperId:paper.id,
    link:{teacherUid:'teacher-uid-a'}} as any;
  await assert.rejects(()=>submitEditorProposal(studentCtx,'slot-1','slot-2','before assignment'));
  await setPersonalStudentEditor(ctx,paper.id,'role-editor',true);
  await submitEditorProposal(studentCtx,'slot-1','slot-2','headline should lead');
  assert.equal((await readEditorProposal(ctx,paper.id))?.editorUid,'role-editor');
  await assert.rejects(()=>submitEditorProposal(writerCtx,'slot-1','slot-2','unauthorized'));
  await setPersonalStudentEditor(ctx,paper.id,'role-writer',true);
  await assertFails(getDoc(doc(otherDb,...teacherRoot,'editorProposals',paper.id)));
  await assert.rejects(()=>submitEditorProposal(writerCtx,'slot-2','slot-3','cannot overwrite another editor'));
  await assertFails(updateDoc(doc(authorDb,...teacherRoot,'newspapers',paper.id),{
    status:'PUBLISHED'
  }));
  await assertFails(updateDoc(doc(authorDb,...teacherRoot,'publicPapers',paper.id),{
    sharePreview:false
  }));
  await setPersonalStudentEditor(ctx,paper.id,'role-editor',false);
  await assert.rejects(()=>submitEditorProposal(studentCtx,'slot-2','slot-3','revoked'));
  await dismissEditorProposal(ctx,paper.id);
});

test('editor slot swap proposal needs teacher approval and preserves region geometry',async()=>{
  const owner=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const student=env.authenticatedContext('slot-editor',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const ctx={uid:'teacher-uid-a',projectId,db:owner,user:{uid:'teacher-uid-a'}} as any;
  const [paper]=await createPersonalNewspapers(ctx,{
    schoolId:'test-school',classFolderId:'2027-g6-c3',
    teacherName:'Teacher',teacherType:'HOMEROOM',grade:6,classNum:3
  },1,crypto.randomUUID());
  for(const id of ['slot-article-1','slot-article-2']){
    await setDoc(doc(owner,'teachers','teacher-uid-a','newspapers',paper.id,'articles',id),{
      authorUid:id,title:id,content:'Submitted',submitted:true,updatedAt:serverTimestamp()
    });
  }
  const before=await loadEditorialSnapshot(ctx,paper.id);
  let slots=createNewspaperSlots(2);
  slots=assignArticle(assignArticle(slots,'slot-article-1','slot-1'),'slot-article-2','slot-2');
  const savedVersion=await saveEditorialLayout(ctx,paper.id,slotArticles(slots),before.version,
    defaultDesign('반 신문'),slots);
  const expiresAt=Timestamp.fromMillis(Date.now()+86400000);
  await setDoc(doc(owner,'teachers','teacher-uid-a','studentAccess','slot-editor'),{
    invitationId:'slot-editor-invite',newspaperId:paper.id,active:true,expiresAt
  });
  await setPersonalStudentEditor(ctx,paper.id,'slot-editor',true);
  const studentCtx={uid:'slot-editor',db:student,paperId:paper.id,
    link:{teacherUid:'teacher-uid-a'}} as any;
  await submitEditorProposal(studentCtx,'slot-1','slot-2','기사를 교환해주세요');
  assert.equal((await loadEditorialSnapshot(ctx,paper.id)).slots[0].articleId,'slot-article-1');
  const nextVersion=await applyEditorProposal(ctx,paper.id,savedVersion);
  const after=await loadEditorialSnapshot(ctx,paper.id);
  assert.equal(after.version,nextVersion);
  assert.equal(after.slots[0].articleId,'slot-article-2');
  assert.equal(after.slots[1].articleId,'slot-article-1');
  assert.equal(after.slots[0].x,slots[0].x);
  assert.equal(after.slots[1].width,slots[1].width);
  assert.throws(()=>swapEditorSlots(slots,'slot-1','slot-99'),/영역 번호/);
  await dismissEditorProposal(ctx,paper.id);
});

test('submitted students self-elect and transfer the newspaper editorship, while drafts cannot',async()=>{
  const teacher=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const firstDb=env.authenticatedContext('self-editor-a',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const nextDb=env.authenticatedContext('self-editor-b',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const draftDb=env.authenticatedContext('self-editor-draft',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const teacherCtx={uid:'teacher-uid-a',projectId,db:teacher,user:{uid:'teacher-uid-a'}} as any;
  const [paper]=await createPersonalNewspapers(teacherCtx,{
    schoolId:'test-school',classFolderId:'2027-g6-c3',teacherName:'Teacher',
    teacherType:'HOMEROOM',grade:6,classNum:3
  },1,crypto.randomUUID());
  const root=['teachers','teacher-uid-a'];
  const expiresAt=Timestamp.fromMillis(Date.now()+86400000);
  const students=[['self-editor-a',firstDb,true],['self-editor-b',nextDb,true],
    ['self-editor-draft',draftDb,false]] as const;
  for(const [uid,,submitted] of students){
    await setDoc(doc(teacher,...root,'studentAccess',uid),{
      invitationId:uid+'-invite',newspaperId:paper.id,active:true,expiresAt
    });
    await setDoc(doc(teacher,...root,'newspapers',paper.id,'articles',uid),{
      authorUid:uid,title:'Test',content:'Body',submitted,updatedAt:serverTimestamp()
    });
  }
  const student=(uid:string,db:any)=>({uid,db,paperId:paper.id,
    link:{teacherUid:'teacher-uid-a'}} as any);
  const first=student('self-editor-a',firstDb);
  const next=student('self-editor-b',nextDb);
  const draft=student('self-editor-draft',draftDb);
  await assert.rejects(()=>electSelfAsEditor(draft));
  await electSelfAsEditor(first);
  await assert.rejects(()=>electSelfAsEditor(next),/이미 편집장/);
  await assert.rejects(()=>requestEditorTransfer(first,'self-editor-draft','가람','다솜'));
  await requestEditorTransfer(first,'self-editor-b','가람','나래');
  assert.equal((await getDoc(doc(teacher,...root,'editorAssignments',paper.id))).data()?.editorUid,
    'self-editor-a','request alone must not transfer authority');
  await assert.rejects(()=>requestEditorTransfer(first,'self-editor-b','가람','나래'),/기다리는/);
  await assertFails(updateDoc(doc(firstDb,...root,'editorAssignments',paper.id),{
    editorUid:'self-editor-b',editingUntil:Timestamp.fromMillis(0),updatedAt:serverTimestamp()
  }));
  await answerEditorTransfer(next,false);
  assert.equal((await getDoc(doc(teacher,...root,'editorTransferRequests',paper.id))).data()?.status,
    'DECLINED');
  assert.equal((await getDoc(doc(teacher,...root,'editorAssignments',paper.id))).data()?.editorUid,
    'self-editor-a','decline must preserve current editor');
  await requestEditorTransfer(first,'self-editor-b','가람','나래');
  await answerEditorTransfer(next,true);
  assert.equal((await getDoc(doc(teacher,...root,'editorTransferRequests',paper.id))).data()?.status,
    'ACCEPTED');
  await assert.rejects(()=>beginEditorSession(first));
  await beginEditorSession(next);
  const state=(await getDoc(doc(teacher,...root,'editorAssignments',paper.id))).data();
  assert.equal(state?.editorUid,'self-editor-b');
  assert.equal(editingIsActive(state as any),true);
  await assertFails(updateDoc(doc(firstDb,...root,'editorAssignments',paper.id),
    {editorUid:'self-editor-a'}));
});

test('student editor uses one final save to publish design and end editing status',async()=>{
  const teacher=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const studentDb=env.authenticatedContext('manual-editor',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const watcherDb=env.authenticatedContext('manual-watcher',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const tc={uid:'teacher-uid-a',projectId,db:teacher,user:{uid:'teacher-uid-a'}} as any;
  const [paper]=await createPersonalNewspapers(tc,{
    schoolId:'test-school',classFolderId:'2027-g6-c3',teacherName:'Teacher',
    teacherType:'HOMEROOM',grade:6,classNum:3
  },1,crypto.randomUUID());
  const root=['teachers','teacher-uid-a'];
  const expiresAt=Timestamp.fromMillis(Date.now()+86400000);
  for(const id of ['manual-editor','manual-watcher']){
    await setDoc(doc(teacher,...root,'studentAccess',id),{
      invitationId:id+'-invite',newspaperId:paper.id,active:true,expiresAt
    });
    await setDoc(doc(teacher,...root,'newspapers',paper.id,'articles',id),{
      authorUid:id,title:'Submitted '+id,content:'News body',submitted:true,
      updatedAt:serverTimestamp()
    });
  }
  const baseline=await loadEditorialSnapshot(tc,paper.id);
  let slots=createNewspaperSlots(2);
  slots=assignArticle(assignArticle(slots,'manual-editor','slot-1'),'manual-watcher','slot-2');
  await saveEditorialLayout(tc,paper.id,slotArticles(slots),baseline.version,
    defaultDesign('우리 반 신문'),slots);
  const fresh=await loadEditorialSnapshot(tc,paper.id);
  const publicPreview=buildSharedPreview(fresh.articles,fresh.items,fresh.design,fresh.slots,fresh.version);
  await updateDoc(doc(teacher,...root,'publicPapers',paper.id),{
    sharePreview:true,editorPreview:publicPreview
  });
  const editor={uid:'manual-editor',db:studentDb,paperId:paper.id,link:{teacherUid:'teacher-uid-a'}} as any;
  await electSelfAsEditor(editor);
  await beginEditorSession(editor);
  const designRef=doc(teacher,...root,'editorViews',paper.id);
  assert.equal((await getDoc(designRef)).exists(),false);
  const design={...fresh.design,masthead:{...fresh.design.masthead,tagline:'오늘의 소식'},
    articleStyles:{'manual-editor':{bold:true,align:'center' as const,paddingMm:2}},
    inlineMarks:{'manual-editor':[{start:0,end:4,anchor:'News',bold:true}]}};
  const swapped=assignArticle(slots,'manual-editor','slot-2');
  const number=await commitEditorDesign(editor,publicPreview,swapped,design,fresh.version,0);
  assert.equal(number,1);
  const published=(await getDoc(designRef)).data();
  assert.equal(published?.revision,1);
  assert.equal(published?.slots[0].articleId,'manual-watcher');
  assert.equal(published?.design.masthead.tagline,'오늘의 소식');
  assert.equal(published?.design.articleStyles['manual-editor'].bold,true);
  assert.equal(published?.design.inlineMarks['manual-editor'][0].anchor,'News');
  const assignment=(await getDoc(doc(teacher,...root,'editorAssignments',paper.id))).data();
  assert.equal(editingIsActive(assignment as any),false);
  assert.equal(normalizeSharedView(publicPreview,published as any).slots?.[0].articleId,'manual-watcher');
  const watcher={uid:'manual-watcher',db:watcherDb,paperId:paper.id,
    link:{teacherUid:'teacher-uid-a'}} as any;
  await assert.rejects(()=>commitEditorDesign(watcher,publicPreview,slots,design,fresh.version,1));
  await assert.rejects(()=>commitEditorDesign(editor,publicPreview,slots,design,fresh.version,0),/다른 화면/);
  assert.equal((await getDoc(designRef)).data()?.revision,1);
  await sendEditorRevisionRequest(editor,'manual-watcher','이미지 위치와 글을 확인해 주세요.');
  const requestRef=doc(teacher,...root,'newspapers',paper.id,'editorRevisionRequests','manual-watcher');
  assert.equal((await getDoc(requestRef)).data()?.status,'OPEN');
  assert.equal((await getDoc(doc(watcherDb,...root,'newspapers',paper.id,
    'editorRevisionRequests','manual-watcher'))).data()?.message,'이미지 위치와 글을 확인해 주세요.');
  await resolveMyEditorRevision(watcher);
  assert.equal((await getDoc(requestRef)).data()?.status,'RESOLVED');
  await requestStudentPublication(editor,fresh.version,1);
  const requestDoc=await getDoc(doc(teacher,...root,'publicationRequests',paper.id));
  assert.equal(requestDoc.data()?.editorUid,'manual-editor');
  await assert.rejects(()=>requestStudentPublication(editor,fresh.version,1),/이미/);
  await assertFails(updateDoc(doc(studentDb,...root,'newspapers',paper.id,'articles','manual-editor'),{
    title:'요청 후 불법 수정'
  }));
  await publishEditorial(tc,paper.id,fresh.version);
  assert.equal((await getDoc(doc(teacher,...root,'newspapers',paper.id))).data()?.status,'PUBLISHED');
});

test('editor draft recovery is scoped by student and exact published layout version',()=>{
  const identity={projectId:'firebase-project',teacherUid:'teacher-1',
    paperId:'paper-1',editorUid:'student-1'};
  const slots=createNewspaperSlots(4);
  const design=defaultDesign('6학년 신문');
  const savedAt=Date.now()-4000;
  const raw=JSON.stringify({format:EDITOR_DRAFT_FORMAT,...identity,savedAt,
    baseVersion:4,committedRevision:2,slots,design});
  assert.equal(parseEditorDraft(raw,identity,4,2).reason,'ok');
  assert.equal(parseEditorDraft(raw,{...identity,editorUid:'student-2'},4,2).reason,'invalid');
  assert.equal(parseEditorDraft(raw,{...identity,paperId:'paper-2'},4,2).reason,'invalid');
  assert.equal(parseEditorDraft(raw,identity,5,2).reason,'outdated');
  assert.equal(parseEditorDraft(raw,identity,4,3).reason,'outdated');
  assert.equal(parseEditorDraft(raw,identity,4,2,savedAt+EDITOR_DRAFT_LIFETIME_MS+1).reason,'invalid');
  assert.equal(parseEditorDraft('{not-json',identity,4,2).reason,'invalid');
  assert.equal(parseEditorDraft(null,identity,4,2).reason,'missing');
  assert.notEqual(editorDraftKey(identity),editorDraftKey({...identity,editorUid:'student-2'}));
});

test('four-digit newspaper confirmation requires the existing authenticated student invite',async()=>{
  assert.equal(normalizeNewspaperCode(' 0070 '),'0070');
  assert.throws(()=>normalizeNewspaperCode('70'),/4자리/);
  assert.throws(()=>normalizeNewspaperCode('00000'),/4자리/);
  assert.throws(()=>normalizeNewspaperCode('abcd'),/4자리/);
  const owner=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const allowed=env.authenticatedContext('code-allowed-student',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const outsider=env.authenticatedContext('code-outsider',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const teacherCtx={uid:'teacher-uid-a',projectId,db:owner,user:{uid:'teacher-uid-a'}} as any;
  const papers=await createPersonalNewspapers(teacherCtx,{
    schoolId:'test-school',classFolderId:'2027-g6-c3',teacherName:'Teacher',
    teacherType:'HOMEROOM',grade:6,classNum:3
  },2,crypto.randomUUID());
  const [first,second]=papers;
  const root=['teachers','teacher-uid-a'];
  await setDoc(doc(owner,...root,'studentAccess','code-allowed-student'),{
    invitationId:'valid-code-invite',newspaperId:first.id,
    active:true,expiresAt:Timestamp.fromMillis(Date.now()+86400000)
  });
  const context={uid:'code-allowed-student',db:allowed,paperId:first.id,
    link:{teacherUid:'teacher-uid-a'}} as any;
  assert.equal(await confirmStudentNewspaperCode(context,first.code),true);
  assert.equal(await confirmStudentNewspaperCode(context,second.code),false);
  await assertFails(getDoc(doc(outsider,...root,'newspaperCodes',first.code)));
  await assertFails(getDoc(doc(allowed,...root,'newspaperCodes',second.code)));
  await assertFails(getDocs(collection(allowed,...root,'newspaperCodes')));
  await assertFails(setDoc(doc(allowed,...root,'newspaperCodes','1234'),{newspaperId:first.id}));
  await assertSucceeds(getDoc(doc(owner,...root,'newspaperCodes',second.code)));
});

test('saved newspaper prints using the actual fixed article positions, fonts, header and photos',()=>{
  const design=defaultDesign('6학년 특별호');
  design.masthead.logoDataUrl='data:image/png;base64,AA==';
  design.masthead.publishers='우리 모둠';
  design.fonts['story-a']=13;
  let slots=createNewspaperSlots(4);
  slots=assignArticle(slots,'story-a','slot-2');
  slots=assignArticle(slots,'story-b','slot-4');
  const data={
    paperId:'print-paper',title:'신문사',status:'EDITING',version:8,
    design,slots,items:slotArticles(slots),
    articles:[
      {id:'story-a',authorUid:'student-a',title:'기후 소식',
        subtitle:'지구의 변화',content:'지구의 환경 이야기',submitted:true,updatedAtToken:null},
      {id:'story-b',authorUid:'student-b',title:'마을 이야기',
        subtitle:'',content:'우리 동네의 변화',submitted:true,updatedAtToken:null},
      {id:'draft',authorUid:'student-c',title:'미제출 기사',
        subtitle:'',content:'내 글',submitted:false,updatedAtToken:null},
    ]
  } as any;
  const result=preparePrintableNewspaper(data,{'story-a':'data:image/jpeg;base64,AAAA'});
  assert.equal(result.title,'6학년 특별호');
  assert.equal(result.version,8);
  assert.equal(result.stories.length,2);
  assert.equal(result.emptySlots,2);
  assert.deepEqual(result.stories.map(s=>s.slotId),['slot-2','slot-4']);
  assert.equal(result.stories[0].x,slots[1].x);
  assert.equal(result.stories[0].fontSize,13);
  assert.equal(result.stories[0].photo,'data:image/jpeg;base64,AAAA');
  assert.equal(result.stories[1].photo,null);
  assert.equal(result.stories.some(s=>s.id==='draft'),false);
  // Proof that preparation does not move the original saved slots.
  assert.deepEqual(data.slots,slots);
});
test('print model rejects invalid saved geometry and refuses duplicate stories',()=>{
  const design=defaultDesign('신문 제목');
  const base={paperId:'print-paper',title:'신문사',status:'EDITING',
    version:2,design,items:[],articles:[
      {id:'a',authorUid:'a',title:'제목',subtitle:'',content:'본문',
        submitted:true,updatedAtToken:null}
    ]} as any;
  const slots=createNewspaperSlots(2);
  const illegal=slots.map(slot=>({...slot}));
  illegal[0].x=-1;
  assert.throws(()=>preparePrintableNewspaper({...base,slots:illegal},{}),/좌표/);
  const repeated=slots.map(slot=>({...slot,articleId:'a'}));
  assert.throws(()=>preparePrintableNewspaper({...base,slots:repeated},{}),/두 번/);
});

test('actual A4 print preflight detects clipped masthead and newspaper articles',()=>{
  assert.equal(measuredOverflow({clientWidth:200,scrollWidth:200,clientHeight:120,scrollHeight:121}),false);
  assert.equal(measuredOverflow({clientWidth:200,scrollWidth:200,clientHeight:120,scrollHeight:145}),true);
  assert.equal(measuredOverflow({clientWidth:200,scrollWidth:215,clientHeight:120,scrollHeight:120}),true);
  const article=(id:string,overflow:boolean)=>({
    clientWidth:300,scrollWidth:300,clientHeight:240,scrollHeight:overflow?295:240,
    dataset:{printArticleId:id}
  });
  const root={
    querySelector:(selector:string)=>selector==='.wepress-print-masthead'?{
      clientWidth:600,scrollWidth:600,clientHeight:100,scrollHeight:114
    }:null,
    querySelectorAll:(selector:string)=>selector==='.wepress-print-tile'
      ?[article('article-a',true),article('article-b',false)]:[]
  } as unknown as Element;
  const report=inspectRenderedNewspaper(root);
  assert.equal(report.mastheadOverflow,true);
  assert.deepEqual(report.articleIds,['article-a']);
  assert.match(printOverflowMessage(report),/신문 헤드 영역/);
  assert.match(printOverflowMessage(report),/1개 기사/);
  assert.deepEqual(inspectRenderedNewspaper(null),{mastheadOverflow:false,articleIds:[]});
  assert.equal(printOverflowMessage({mastheadOverflow:false,articleIds:[]}), '');
});

test('two independent student clients see editor status and only the committed layout',async()=>{
  const teacher=env.authenticatedContext('teacher-uid-a',
    {firebase:{sign_in_provider:'google.com'}}).firestore();
  const editorDb=env.authenticatedContext('stage2-editor',
    {firebase:{sign_in_provider:'anonymous'}}).firestore();
  const peerDbA=env.authenticatedContext('stage2-peer-a',
    {firebase:{sign_in_provider:'anonymous'}}).firestore();
  const peerDbB=env.authenticatedContext('stage2-peer-b',
    {firebase:{sign_in_provider:'anonymous'}}).firestore();
  const teacherCtx={uid:'teacher-uid-a',projectId,db:teacher,
    user:{uid:'teacher-uid-a'}} as any;
  const [paper]=await createPersonalNewspapers(teacherCtx,{
    schoolId:'test-school',classFolderId:'2027-g6-c3',teacherName:'Teacher',
    teacherType:'HOMEROOM',grade:6,classNum:3
  },1,crypto.randomUUID());
  const root=['teachers','teacher-uid-a'] as const;
  const expiry=Timestamp.fromMillis(Date.now()+86400000);
  for(const uid of ['stage2-editor','stage2-peer-a','stage2-peer-b']){
    await setDoc(doc(teacher,...root,'studentAccess',uid),{
      invitationId:uid+'-invite',newspaperId:paper.id,
      active:true,expiresAt:expiry
    });
    await setDoc(doc(teacher,...root,'newspapers',paper.id,'articles',uid),{
      authorUid:uid,title:'Article '+uid,content:'기사 내용 '+uid,
      submitted:true,updatedAt:serverTimestamp()
    });
  }
  const original=await loadEditorialSnapshot(teacherCtx,paper.id);
  let slots=createNewspaperSlots(4);
  slots=assignArticle(slots,'stage2-editor','slot-1');
  slots=assignArticle(slots,'stage2-peer-a','slot-2');
  slots=assignArticle(slots,'stage2-peer-b','slot-3');
  await saveEditorialLayout(teacherCtx,paper.id,slotArticles(slots),
    original.version,defaultDesign('함께 만드는 신문'),slots);
  const saved=await loadEditorialSnapshot(teacherCtx,paper.id);
  const preview=buildSharedPreview(saved.articles,saved.items,
    saved.design,saved.slots,saved.version);
  await updateDoc(doc(teacher,...root,'publicPapers',paper.id),{
    sharePreview:true,editorPreview:preview
  });
  const editor={uid:'stage2-editor',db:editorDb,paperId:paper.id,
    link:{teacherUid:'teacher-uid-a'}} as any;
  await electSelfAsEditor(editor);

  const subscribers=[peerDbA,peerDbB].map(db=>{
    let assignment:any=null;
    let committed:any=null;
    const errors:string[]=[];
    const stopAssignment=onSnapshot(doc(db,...root,'editorAssignments',paper.id),
      snap=>{assignment=snap.exists()?snap.data():null;},
      err=>errors.push('assignment: '+err.message));
    const stopCommitted=onSnapshot(doc(db,...root,'editorViews',paper.id),
      snap=>{committed=snap.exists()?snap.data():null;},
      err=>errors.push('layout: '+err.message));
    return {
      read:()=>({assignment,committed,errors}),
      close:()=>{stopAssignment();stopCommitted();}
    };
  });
  const until=async(predicate:()=>boolean)=>{
    const deadline=Date.now()+12000;
    while(Date.now()<deadline){
      if(predicate())return;
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    throw Error('Two-client realtime subscription did not converge');
  };
  try{
    await until(()=>subscribers.every(s=>s.read().assignment?.editorUid==='stage2-editor'));
    assert.ok(subscribers.every(s=>s.read().committed===null));
    await beginEditorSession(editor);
    await until(()=>subscribers.every(s=>editingIsActive(s.read().assignment)));
    // No layout write occurs as the editor drags/resizes only on the local device.
    assert.ok(subscribers.every(s=>s.read().committed===null));
    const newDesign={...saved.design,masthead:{
      ...saved.design.masthead,tagline:'학생 편집장이 공유한 신문',headerHeightPct:31
    }};
    const swapped=assignArticle(slots,'stage2-editor','slot-2');
    await commitEditorDesign(editor,preview,swapped,newDesign,saved.version,0);
    await until(()=>subscribers.every(s=>s.read().committed?.revision===1 &&
      !editingIsActive(s.read().assignment)));
    for(const subscriber of subscribers){
      const state=subscriber.read();
      assert.deepEqual(state.errors,[]);
      const visible=normalizeSharedView(preview,state.committed);
      assert.equal(visible.slots?.[0].articleId,'stage2-peer-a');
      assert.equal(visible.masthead.tagline,'학생 편집장이 공유한 신문');
      assert.equal(visible.masthead.headerHeightPct,31);
      assert.equal(state.committed.revision,1);
    }
  }finally{
    subscribers.forEach(subscriber=>subscriber.close());
  }
});

test('stage 3: new newspapers bind school and selected class without importing old data',async()=>{
  const teacher=env.authenticatedContext('teacher-uid-a',
    {firebase:{sign_in_provider:'google.com'}}).firestore();
  const ctx={uid:'teacher-uid-a',projectId,db:teacher,
    user:{uid:'teacher-uid-a'}} as any;
  // A folder deliberately different from the teacher's login class.
  await setDoc(doc(teacher,'teachers',ctx.uid,'classrooms','2027-g5-c7'),{
    id:'2027-g5-c7',year:2027,grade:5,classNum:7,
    label:'2027학년도 · 5학년 7반'
  });
  const [paper]=await createPersonalNewspapers(ctx,{
    schoolId:'school-new',schoolName:'테스트초등학교',
    classFolderId:'2027-g5-c7',teacherName:'교사',
    teacherType:'HOMEROOM',grade:6,classNum:1
  },1,crypto.randomUUID());
  const stored=await getDoc(doc(teacher,'teachers',ctx.uid,'newspapers',paper.id));
  assert.equal(stored.data()?.schoolId,'school-new');
  assert.equal(stored.data()?.grade,5);
  assert.equal(stored.data()?.classNum,7);
  assert.equal(stored.data()?.year,2027);
  const publicPaper=await getDoc(doc(teacher,'teachers',ctx.uid,'publicPapers',paper.id));
  assert.equal(publicPaper.data()?.schoolName,'테스트초등학교');
  const liveCheck=await verifyPersonalNewspaperJoin(ctx,paper);
  assert.deepEqual(liveCheck,{schoolId:'school-new',year:2027,grade:5,classNum:7,code:paper.code});
  assert.equal(publicPaper.data()?.grade,5);
  assert.equal(publicPaper.data()?.classNum,7);
  assert.equal(matchesInvitedClass({grade:5,classNum:7},'5','7'),true);
  assert.equal(matchesInvitedClass({grade:5,classNum:7},'6','7'),false);
  assert.equal(matchesInvitedClass({grade:5,classNum:7},'5','1'),false);
  assert.equal(matchesInvitedClass(undefined,'5','7'),false);
});

test('stage 3: invited student can confirm only the assigned school, class, and four-digit newspaper',async()=>{
  const owner=env.authenticatedContext('teacher-uid-a',
    {firebase:{sign_in_provider:'google.com'}}).firestore();
  const enrolled=env.authenticatedContext('stage3-student',
    {firebase:{sign_in_provider:'anonymous'}}).firestore();
  const outsider=env.authenticatedContext('stage3-outsider',
    {firebase:{sign_in_provider:'anonymous'}}).firestore();
  const ctx={uid:'teacher-uid-a',projectId,db:owner,user:{uid:'teacher-uid-a'}} as any;
  await setDoc(doc(owner,'teachers',ctx.uid,'classrooms','2028-g4-c2'),{
    id:'2028-g4-c2',year:2028,grade:4,classNum:2,label:'2028학년도 4학년 2반'
  });
  const papers=await createPersonalNewspapers(ctx,{
    schoolId:'new-school-stage3',schoolName:'새학교',
    classFolderId:'2028-g4-c2',teacherName:'Teacher',teacherType:'HOMEROOM',
    grade:4,classNum:2
  },2,crypto.randomUUID());
  const selected=papers[0],other=papers[1];
  const root=['teachers',ctx.uid] as const;
  const expire=Timestamp.fromMillis(Date.now()+60_000);
  const accessUntil=Timestamp.fromMillis(Date.now()+24*3600_000);
  await setDoc(doc(owner,...root,'invitations','stage3-one-use'),{
    projectId,teacherUid:ctx.uid,schoolId:'new-school-stage3',
    classFolderId:'2028-g4-c2',newspaperId:selected.id,
    expiresAt:expire,accessExpiresAt:accessUntil,
    studentUid:null,status:'open'
  });
  await assertSucceeds(updateDoc(doc(enrolled,...root,'invitations','stage3-one-use'),{
    status:'claimed',studentUid:'stage3-student'
  }));
  await assertSucceeds(setDoc(doc(enrolled,...root,'studentAccess','stage3-student'),{
    invitationId:'stage3-one-use',newspaperId:selected.id,
    active:true,expiresAt:accessUntil
  }));
  const publicDoc=await assertSucceeds(getDoc(doc(enrolled,...root,'publicPapers',selected.id)));
  const scope=publicDoc.data()!;
  assert.equal(scope.schoolName,'새학교');
  assert.equal(scope.year,2028);
  assert.equal(matchesInvitedClass({grade:scope.grade,classNum:scope.classNum},'4','2'),true);
  assert.equal(matchesInvitedClass({grade:scope.grade,classNum:scope.classNum},'4','3'),false);
  const studentCtx={uid:'stage3-student',db:enrolled,paperId:selected.id,
    link:{teacherUid:ctx.uid}} as any;
  assert.equal(await confirmStudentNewspaperCode(studentCtx,selected.code),true);
  assert.equal(await confirmStudentNewspaperCode(studentCtx,other.code),false);
  await assertFails(getDoc(doc(outsider,...root,'publicPapers',selected.id)));
  await assertFails(getDoc(doc(enrolled,...root,'publicPapers',other.id)));
  await assertFails(getDoc(doc(enrolled,...root,'newspapers',selected.id)));
  await assertFails(getDocs(collection(enrolled,...root,'newspaperCodes')));
});

test('stage 4: another browser receives each committed auto-draft without overwriting a stale writer',async()=>{
  const owner=env.authenticatedContext('teacher-uid-a',
    {firebase:{sign_in_provider:'google.com'}}).firestore();
  const clientA=env.authenticatedContext('stage4-student',
    {firebase:{sign_in_provider:'anonymous'}}).firestore();
  const clientB=env.authenticatedContext('stage4-student',
    {firebase:{sign_in_provider:'anonymous'}}).firestore();
  const root=['teachers','teacher-uid-a'] as const;
  const ownerCtx={uid:'teacher-uid-a',projectId,db:owner,user:{uid:'teacher-uid-a'}} as any;
  const [paper]=await createPersonalNewspapers(ownerCtx,{
    schoolId:'stage4-test-school',classFolderId:'2027-g6-c3',
    teacherName:'Teacher',teacherType:'HOMEROOM',grade:6,classNum:3,
  },1,crypto.randomUUID());
  const accessUntil=Timestamp.fromMillis(Date.now()+86_400_000);
  await setDoc(doc(owner,...root,'invitations','stage4-student-invite'),{
    projectId,teacherUid:'teacher-uid-a',schoolId:'stage4-test-school',
    classFolderId:'2027-g6-c3',newspaperId:paper.id,status:'claimed',
    studentUid:'stage4-student',expiresAt:accessUntil,accessExpiresAt:accessUntil
  });
  await setDoc(doc(owner,...root,'studentAccess','stage4-student'),{
    invitationId:'stage4-student-invite',newspaperId:paper.id,
    active:true,expiresAt:accessUntil
  });
  const makeCtx=(db:any)=>({uid:'stage4-student',paperId:paper.id,db,
    link:{teacherUid:'teacher-uid-a'}}) as any;
  const ctxA=makeCtx(clientA),ctxB=makeCtx(clientB);
  const articleRef=doc(clientB,...root,'newspapers',paper.id,'articles','stage4-student');
  let latestSeen:any=null;
  const errors:string[]=[];
  const unsubscribe=onSnapshot(articleRef,snapshot=>{
    if(!snapshot.metadata.hasPendingWrites && snapshot.exists())latestSeen=snapshot.data();
  },e=>errors.push(e.message));
  async function waitUntil(check:()=>boolean){
    const timeout=Date.now()+8000;
    while(Date.now()<timeout){
      if(check())return;
      await new Promise(r=>setTimeout(r,40));
    }
    throw Error('Second student client did not receive the committed article');
  }
  try{
    const base={title:'우리 반 뉴스',subtitle:'',content:'첫 번째 원고',submitted:false};
    const oldToken=await saveMyPersonalArticle(ctxA,base,null);
    await waitUntil(()=>latestSeen?.content===base.content);
    assert.equal((await getMyPersonalArticle(ctxB))?.revisionToken,oldToken);
    const nextToken=await saveMyPersonalArticle(ctxA,{...base,content:'자동 저장된 두 번째 원고'},oldToken);
    await waitUntil(()=>latestSeen?.content==='자동 저장된 두 번째 원고');
    assert.notEqual(oldToken,nextToken);
    await assert.rejects(
      ()=>saveMyPersonalArticle(ctxB,{...base,content:'덮어쓰면 안 되는 구버전'},oldToken),
      /다른 화면에서 원고가 변경/
    );
    assert.equal((await getMyPersonalArticle(ctxB))?.content,'자동 저장된 두 번째 원고');
    assert.deepEqual(errors,[]);
  }finally{unsubscribe();}
});

test('classroom lobby admits only own UID and matches teacher school/grade/class',async()=>{
  const owner=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const student=env.authenticatedContext('new-lobby-student',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const outsider=env.authenticatedContext('other-lobby-student',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const base=['teachers','teacher-uid-a'] as const;
  const folder='2028-g5-c4';
  await setDoc(doc(owner,...base,'classrooms',folder),{
    id:folder,schoolId:'B10-1234567',year:2028,grade:5,classNum:4,label:'2028학년도 5학년 4반'
  });
  const lobby=doc(student,...base,'classLobbies',folder,'students','new-lobby-student');
  const data={name:'홍학생',schoolId:'B10-1234567',year:2028,grade:5,classNum:4,
    status:'WAITING',assignedNewspaperId:null,createdAt:serverTimestamp()};
  await assertFails(setDoc(doc(outsider,...base,'classLobbies',folder,'students','new-lobby-student'),data));
  await assertFails(setDoc(lobby,{...data,schoolId:'ANOTHER-SCHOOL'}));
  await assertFails(setDoc(lobby,{...data,classNum:3}));
  await assertSucceeds(setDoc(lobby,data));
  assert.equal((await getDoc(lobby)).data()?.name,'홍학생');
  await assertFails(updateDoc(lobby,{name:'다른학생'}));
  await assertFails(getDoc(doc(outsider,...base,'classLobbies',folder,'students','new-lobby-student')));
  await assertFails(getDocs(collection(student,...base,'classLobbies',folder,'students')));
  await updateDoc(doc(owner,...base,'classLobbies',folder,'students','new-lobby-student'),{status:'BLOCKED'});
  assert.equal((await getDoc(lobby)).data()?.status,'BLOCKED');
});

test('classroom group paper code grants only one paper in selected class',async()=>{
  const owner=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const student=env.authenticatedContext('classroom-group-student',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const outsider=env.authenticatedContext('classroom-outsider',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const root=['teachers','teacher-uid-a'] as const;
  const folder='2029-g4-c6';
  await setDoc(doc(owner,...root,'classrooms',folder),{
    id:folder,schoolId:'B10-SCHOOL',year:2029,grade:4,classNum:6,label:'2029학년도 4학년 6반'
  });
  const ctx={uid:'teacher-uid-a',projectId,db:owner,user:{uid:'teacher-uid-a'}} as any;
  const papers=await createPersonalNewspapers(ctx,{
    schoolId:'B10-SCHOOL',schoolName:'시험학교',classFolderId:folder,
    teacherName:'교사',teacherType:'HOMEROOM',grade:4,classNum:6
  },2,crypto.randomUUID());
  const [paper,other]=papers;
  const lobby=doc(student,...root,'classLobbies',folder,'students','classroom-group-student');
  await assertSucceeds(setDoc(lobby,{
    name:'모둠학생',schoolId:'B10-SCHOOL',year:2029,grade:4,classNum:6,
    status:'WAITING',assignedNewspaperId:null,createdAt:serverTimestamp()
  }));
  // Unapproved anonymous students can see a valid code, but cannot claim
  // newspaper access or view an article until the teacher approves.
  const unapprovedAccess=doc(student,...root,'studentAccess','classroom-group-student');
  await assertFails(setDoc(unapprovedAccess,{
    newspaperId:paper.id,classFolderId:folder,code:paper.code,
    active:true,expiresAt:Timestamp.fromMillis(Date.now()+86400000)
  }));
  await updateDoc(doc(owner,...root,'classLobbies',folder,'students','classroom-group-student'),{
    status:'APPROVED'
  });
  const index=doc(student,...root,'newspaperCodes',paper.code);
  assert.equal((await assertSucceeds(getDoc(index))).data()?.newspaperId,paper.id);
  await assertFails(getDoc(doc(outsider,...root,'newspaperCodes',paper.code)));
  const access=doc(student,...root,'studentAccess','classroom-group-student');
  const expiresAt=Timestamp.fromMillis(Date.now()+86400000);
  await assertFails(setDoc(access,{
    newspaperId:other.id,classFolderId:folder,code:paper.code,active:true,expiresAt
  }));
  await assertFails(setDoc(access,{
    newspaperId:paper.id,classFolderId:'2028-g5-c4',code:paper.code,active:true,expiresAt
  }));
  await assertSucceeds(setDoc(access,{
    newspaperId:paper.id,classFolderId:folder,code:paper.code,active:true,expiresAt
  }));
  await assertSucceeds(getDoc(doc(student,...root,'publicPapers',paper.id)));
  // Fresh code lookup remains server-protected. Verify that a returning
  // student can resume only their current paper, never another paper/code.
  const permitted=await assertSucceeds(getDoc(index));
  const existingAccess=await assertSucceeds(getDoc(access));
  assert.equal(resolveNewspaperCode(paper.code,permitted.data()!,folder),paper.id);
  assert.doesNotThrow(()=>verifyReturningPaperAccess(existingAccess.data()!,paper.id));
  const otherCode=await assertSucceeds(getDoc(doc(student,...root,'newspaperCodes',other.code)));
  assert.throws(()=>verifyReturningPaperAccess(existingAccess.data()!,
    resolveNewspaperCode(other.code,otherCode.data()!,folder)),/이미 다른 신문사에 배정/);
  assert.throws(()=>resolveNewspaperCode('0000',null,folder),
    /사용할 수 있는 신문사 코드/);
  await assertFails(getDoc(doc(student,...root,'publicPapers',other.id)));
  await assertFails(getDoc(doc(outsider,...root,'publicPapers',paper.id)));
  // Room switching revokes access without relying on a teacher being online:
  // anonymous students may ONLY change their own status to LEFT.
  await assertSucceeds(updateDoc(lobby,{status:'LEFT'}));
  await assertFails(getDoc(doc(student,...root,'publicPapers',paper.id)));
  await assertFails(updateDoc(lobby,{status:'APPROVED'}));
  await assertFails(updateDoc(lobby,{assignedNewspaperId:other.id}));
  await assertSucceeds(updateDoc(doc(owner,...root,'classLobbies',folder,
    'students','classroom-group-student'),{status:'APPROVED'}));
  await updateDoc(doc(owner,...root,'studentAccess','classroom-group-student'),{active:false});
  const revokedAccess=await assertSucceeds(getDoc(access));
  assert.throws(()=>verifyReturningPaperAccess(revokedAccess.data()!,paper.id),
    /접근을 종료/);
  await assertFails(getDoc(doc(student,...root,'publicPapers',paper.id)));
});

test('student and teacher can release wrong group paper while retaining classroom approval',async()=>{
  const teacher=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const alice=env.authenticatedContext('paper-switcher-a',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const other=env.authenticatedContext('paper-switcher-b',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const root=['teachers','teacher-uid-a'] as const, folder='2034-g6-c4';
  await setDoc(doc(teacher,...root,'classrooms',folder),{
    id:folder,schoolId:'SWITCH-SCHOOL',year:2034,grade:6,classNum:4,label:'2034학년도 6학년 4반'
  });
  const owner={uid:'teacher-uid-a',projectId,db:teacher,user:{uid:'teacher-uid-a'}} as any;
  const [first,second]=await createPersonalNewspapers(owner,{
    schoolId:'SWITCH-SCHOOL',classFolderId:folder,teacherName:'Teacher',
    teacherType:'HOMEROOM',grade:6,classNum:4
  },2,crypto.randomUUID());
  const lobby=doc(alice,...root,'classLobbies',folder,'students','paper-switcher-a');
  await assertSucceeds(setDoc(lobby,{
    name:'학생가',schoolId:'SWITCH-SCHOOL',year:2034,grade:6,classNum:4,
    status:'WAITING',assignedNewspaperId:null,createdAt:serverTimestamp()
  }));
  await updateDoc(doc(teacher,...root,'classLobbies',folder,'students','paper-switcher-a'),
    {status:'APPROVED'});
  const access=doc(alice,...root,'studentAccess','paper-switcher-a');
  const grant=(paper:any)=>({
    newspaperId:paper.id,classFolderId:folder,code:paper.code,
    active:true,expiresAt:Timestamp.fromMillis(Date.now()+86400000)
  });
  await assertSucceeds(setDoc(access,grant(first)));
  await assertSucceeds(getDoc(doc(alice,...root,'publicPapers',first.id)));
  await assertFails(deleteDoc(doc(other,...root,'studentAccess','paper-switcher-a')));
  // Leave ONLY the newspaper; the student remains APPROVED in their classroom.
  await assertSucceeds(deleteDoc(access));
  assert.equal((await getDoc(lobby)).data()?.status,'APPROVED');
  await assertFails(getDoc(doc(alice,...root,'publicPapers',first.id)));
  await assertSucceeds(setDoc(access,grant(second)));
  await assertSucceeds(getDoc(doc(alice,...root,'publicPapers',second.id)));
  await assertFails(getDoc(doc(alice,...root,'publicPapers',first.id)));
  // A teacher may return the student to the paper-entry waiting area.
  await deleteDoc(doc(teacher,...root,'studentAccess','paper-switcher-a'));
  assert.equal((await getDoc(lobby)).data()?.status,'APPROVED');
  await assertFails(getDoc(doc(alice,...root,'publicPapers',second.id)));
});

test('classroom 1-to-1 assignment immediately opens only that students own paper',async()=>{
  const owner=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const student=env.authenticatedContext('personal-class-student',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const outsider=env.authenticatedContext('another-personal-student',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const root=['teachers','teacher-uid-a'] as const;
  const folder='2030-g6-c8';
  await setDoc(doc(owner,...root,'classrooms',folder),{
    id:folder,schoolId:'TEST-PRIVATE-SCHOOL',year:2030,grade:6,classNum:8,
    label:'2030학년도 6학년 8반'
  });
  const record=doc(student,...root,'classLobbies',folder,'students','personal-class-student');
  await assertSucceeds(setDoc(record,{
    name:'개인학생',schoolId:'TEST-PRIVATE-SCHOOL',year:2030,grade:6,classNum:8,
    status:'WAITING',assignedNewspaperId:null,createdAt:serverTimestamp()
  }));
  const teacherList=await assertSucceeds(getDocs(collection(owner,...root,'classLobbies',folder,'students')));
  assert.equal(teacherList.docs.some(d=>d.id==='personal-class-student'),true);
  const ctx={uid:'teacher-uid-a',projectId,db:owner,user:{uid:'teacher-uid-a'}} as any;
  const [paper]=await createPersonalNewspapers(ctx,{
    schoolId:'TEST-PRIVATE-SCHOOL',schoolName:'개인신문학교',
    classFolderId:folder,teacherName:'교사',teacherType:'HOMEROOM',
    grade:6,classNum:8
  },1,crypto.randomUUID());
  const until=Timestamp.fromMillis(Date.now()+86400000);
  const personalAccess=doc(owner,...root,'studentAccess','personal-class-student');
  await setDoc(personalAccess,{
    newspaperId:paper.id,classFolderId:folder,active:true,expiresAt:until,mode:'PERSONAL'
  });
  await updateDoc(doc(owner,...root,'classLobbies',folder,'students','personal-class-student'),{
    status:'APPROVED',assignedNewspaperId:paper.id
  });
  const visible=await assertSucceeds(getDoc(doc(student,...root,'classLobbies',folder,'students','personal-class-student')));
  assert.equal(visible.data()?.assignedNewspaperId,paper.id);
  await assertSucceeds(getDoc(doc(student,...root,'publicPapers',paper.id)));
  await assertFails(getDoc(doc(outsider,...root,'publicPapers',paper.id)));
  const studentCtx={uid:'personal-class-student',paperId:paper.id,db:student,
    link:{teacherUid:'teacher-uid-a'}} as any;
  await saveMyPersonalArticle(studentCtx,{
    title:'나만의 신문',subtitle:'',content:'첫 기사 내용',submitted:false
  },null);
  assert.equal((await getMyPersonalArticle(studentCtx))?.title,'나만의 신문');
  await updateDoc(personalAccess,{active:false});
  await assertFails(getDoc(doc(student,...root,'publicPapers',paper.id)));
});


test('Google service setup never polls DONE_OPERATION sentinel',()=>{
  assert.equal(isPollableGoogleOperation('DONE_OPERATION'),false);
  assert.equal(isPollableGoogleOperation(''),false);
  assert.equal(isPollableGoogleOperation(undefined),false);
  assert.equal(isPollableGoogleOperation('operations/acf.123'),true);
  assert.equal(isPollableGoogleOperation('projects/sample/databases/(default)/operations/create-db'),true);
  assert.equal(isPollableGoogleOperation('projects/sample/locations/us/operations/abc'),false);
  assert.equal(isPollableGoogleOperation('https://example.com/operations/abc'),false);
});

test('Firebase Rules releases.patch: nested release envelope and update mask',()=>{
  const target='projects/wepress-teacher-sample/releases/cloud.firestore';
  const ruleset='projects/wepress-teacher-sample/rulesets/uuid123';
  const payload=makeReleasePatchRequest(target,ruleset);
  assert.deepEqual(payload,{
    release:{name:target,rulesetName:ruleset},
    updateMask:'rulesetName'
  });
  assert.equal(Object.hasOwn(payload,'rulesetName'),false,
    'flat rulesetName is rejected by Firebase Rules UpdateReleaseRequest');
  assert.throws(()=>makeReleasePatchRequest(target,
    'projects/an-unrelated-project/rulesets/uuid123'),/대상 프로젝트/);
});

test('teacher school-scoped folder IDs prevent same year/grade/class collision across schools',()=>{
  const first=schoolClassFolderId('B10001',2026,6,2);
  const second=schoolClassFolderId('B10002',2026,6,2);
  const nextYear=schoolClassFolderId('B10001',2027,6,2);
  assert.equal(first,'B10001-2026-g6-c2');
  assert.notEqual(first,second);
  assert.notEqual(first,nextYear);
  assert.match(first,/^[-A-Za-z0-9_]{1,128}$/);
  assert.throws(()=>schoolClassFolderId('BAD/SCHOOL',2026,6,2),/학교 식별자/);
});

test('student-created survey validates questions and answer types before Firestore',()=>{
  const raw=[
    {id:'q1',type:'SINGLE' as const,text:'우리 반에서 좋아하는 음식은?',required:true,options:['김밥','떡볶이'],maxSelect:1},
    {id:'q2',type:'MULTIPLE' as const,text:'좋아하는 과목은?',required:true,options:['국어','음악','체육'],maxSelect:2},
    {id:'q3',type:'TEXT' as const,text:'더 하고 싶은 활동은?',required:false,options:[],maxSelect:1}
  ];
  const checked=validateClassSurvey('우리 반 조사',raw);
  assert.equal(checked.questions.length,3);
  assert.throws(()=>validateClassSurvey(' ',raw),/제목/);
  assert.throws(()=>validateClassSurvey('중복 선택지',[{...raw[0],options:['같음','같음']}]),/서로 다른/);
  const form={id:'survey-1',folderId:'school-2027-g6-c2',newspaperId:'paper1',
    creatorUid:'student-1',creatorName:'홍길동',title:'우리 반 조사',active:true,
    questions:checked.questions};
  const good=validateClassAnswers(form,[
    {id:'q1',choice:0},{id:'q2',choices:[0,2]},{id:'q3',text:'재미있는 활동'}
  ]);
  assert.equal(good.length,3);
  assert.throws(()=>validateClassAnswers(form,[{id:'q1',choice:9},{id:'q2',choices:[0]}]),/선택지/);
  assert.throws(()=>validateClassAnswers(form,[{id:'q1',choice:0},{id:'q2',choices:[0,1,2]}]),/복수/);
  assert.throws(()=>validateClassAnswers(form,[{id:'q1',choice:0}]),/필수/);
  assert.throws(()=>validateClassAnswers(form,[{id:'q1',choice:0},{id:'q1',choice:1},{id:'q2',choices:[0]}]),/중복/);
});

test('newspaper page two keeps independent article positions and media layouts',()=>{
  const initial=createNewspaperSlots(4);
  const second=createNewspaperSlots(2,2);
  assert.equal(second[0].slotId,'slot-13');
  assert.equal(second[0].page,2);
  let slots=[...initial,...second];
  slots=assignArticle(slots,'story-p1','slot-1');
  slots=assignArticle(slots,'story-p2','slot-13');
  const safe=validateSlots(slots,new Set(['story-p1','story-p2']));
  const placements=slotArticles(safe);
  assert.equal(placements.length,2);
  assert.equal(placements.find(item=>item.articleId==='story-p2')?.page,2);
  assert.doesNotThrow(()=>validateLayout(placements,new Set(['story-p1','story-p2'])));
  const resized=resizeSlotEdge(safe,'slot-13','right',-10);
  assert.equal(resized.find(item=>item.slotId==='slot-13')?.width,40);
  assert.equal(resized.find(item=>item.slotId==='slot-1')?.width,50);
  const design=defaultDesign('신문 이름');
  design.media={'story-p2':{'photo':{width:45,align:'right',order:1},
    'chart-abc':{width:70,align:'left',order:0}}};
  const validated=validateDesign(design,new Set(['story-p1','story-p2']));
  assert.equal(validated.media?.['story-p2']?.photo.width,45);
  assert.throws(()=>validateDesign({...design,media:{
    'story-p2':{'photo':{width:101,align:'right',order:1}}
  }},new Set(['story-p1','story-p2'])),/이미지/);
  assert.throws(()=>createNewspaperSlots(2,4),/최대 3개/);
});

test('reporter image anchors default to article end and preserve wrap after edits',()=>{
  const body='첫 문단\n두 번째 문단\n마지막 문단';
  const initial=defaultImagePosition('photo',body);
  assert.equal(initial.afterParagraph,3);
  assert.equal(initial.flow,'ROW');
  const moved=validateImagePositions([
    {...initial,afterParagraph:1,flow:'WRAP',side:'right',gap:12,width:45}
  ],body,['photo']);
  assert.equal(mapPositions(moved).photo.afterParagraph,1);
  assert.equal(mapPositions(moved).photo.side,'right');
  assert.throws(()=>validateImagePositions([{...initial,afterParagraph:5}],body,['photo']),/위치/);
  assert.throws(()=>validateImagePositions([initial],body,[]),/첨부하지/);
});
test('editor typo proof only allows short substitutions and leaves paragraphs intact',()=>{
  const original='오늘은 학교에 갔슴니다.\n즐거웠습니다.';
  const patch=createTypoPatch(original,'오늘은 학교에 갔습니다.\n즐거웠습니다.');
  assert.equal(applyTypoPatches(original,[patch]),'오늘은 학교에 갔습니다.\n즐거웠습니다.');
  assert.throws(()=>createTypoPatch(original,'오늘은 즐거웠습니다.'),/오타/);
  assert.throws(()=>createTypoPatch(original,original),/수정한 내용/);
});

test('class polls use the actual lobby folder, restrict target and keep Other details private',async()=>{
  const owner=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const aliceDb=env.authenticatedContext('poll-creator-a',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const bobDb=env.authenticatedContext('poll-voter-b',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const outsider=env.authenticatedContext('poll-outsider-c',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const root=['teachers','teacher-uid-a'] as const;
  const folder='2031-g6-c9';
  await setDoc(doc(owner,...root,'classrooms',folder),{
    id:folder,schoolId:'POLL-SCHOOL',year:2031,grade:6,classNum:9,label:'2031학년도 6학년 9반'
  });
  const tc={uid:'teacher-uid-a',projectId,db:owner,user:{uid:'teacher-uid-a'}} as any;
  const [paper,otherPaper]=await createPersonalNewspapers(tc,{
    schoolId:'POLL-SCHOOL',classFolderId:folder,teacherName:'교사',teacherType:'HOMEROOM',
    grade:6,classNum:9
  },2,crypto.randomUUID());
  const deadline=Timestamp.fromMillis(Date.now()+86400000);
  for(const [uid,assignment] of [
    ['poll-creator-a',paper.id],['poll-voter-b',paper.id],['poll-outsider-c',otherPaper.id]
  ]){
    await setDoc(doc(owner,...root,'classLobbies',folder,'students',uid),{
      name:uid,schoolId:'POLL-SCHOOL',year:2031,grade:6,classNum:9,
      status:'APPROVED',assignedNewspaperId:assignment,createdAt:serverTimestamp()
    });
    await setDoc(doc(owner,...root,'studentAccess',uid),{
      newspaperId:assignment,classFolderId:folder,active:true,expiresAt:deadline
    });
  }
  const context=(uid:string,db:any,assignment:string)=>({
    uid,db,paperId:assignment,link:{teacherUid:'teacher-uid-a'},
    classroom:{schoolId:'POLL-SCHOOL',schoolName:'테스트학교',year:2031,grade:6,classNum:9,folderId:folder}
  } as any);
  const creator=context('poll-creator-a',aliceDb,paper.id);
  const voter=context('poll-voter-b',bobDb,paper.id);
  const stranger=context('poll-outsider-c',outsider,otherPaper.id);
  assert.equal(classSurveyFolder(creator),folder);
  const question={id:'q1',type:'SINGLE' as const,text:'좋아하는 활동',required:true,
    options:['독서','축구','기타 (직접 입력)'],maxSelect:1,allowOther:true};
  await createClassSurvey(creator,'우리 신문사 조사',[question],'NEWSPAPER');
  const surveys=await assertSucceeds(getDocs(collection(aliceDb,...root,'classLobbies',folder,'surveys')));
  assert.equal(surveys.size,1);
  const survey=surveys.docs[0],id=survey.id;
  assert.equal(survey.data().audience,'NEWSPAPER');
  await assertFails(getDoc(doc(outsider,...root,'classLobbies',folder,'surveys',id,'responses','poll-voter-b')));
  await assert.rejects(()=>submitClassSurvey(stranger,id,[{id:'q1',choice:1}]),/신문사/);
  await submitClassSurvey(voter,id,[{id:'q1',choice:2,otherText:'보드게임'}]);
  const replies=await assertSucceeds(getDocs(collection(aliceDb,...root,'classLobbies',folder,'surveys',id,'responses')));
  assert.equal(replies.size,1);
  const counts=aggregateClassSurvey({id,...survey.data()} as any,replies.docs.map(d=>({id:d.id,...d.data()} as any)));
  assert.deepEqual(counts[0].counts,[0,0,1]);
  assert.deepEqual(counts[0].otherDetails,['보드게임']);
  // Teacher-owned Firebase is an administrator boundary, not a student role.
  // Detailed Other answers are restricted to survey author in the student UI,
  // although project owner retains database administrative access.
  await assertSucceeds(getDocs(collection(owner,...root,'classLobbies',folder,'surveys',id,'responses')));
  await assert.rejects(()=>createClassSurvey(creator,'학교 전체',[question],'SCHOOL'),/공동 인증/);
});

test('submitted reporter remains locked until appointed editor approves and revision resubmission atomically closes grant',async()=>{
  const owner=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const writerDb=env.authenticatedContext('locked-writer',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const editorDb=env.authenticatedContext('locked-editor',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const root=['teachers','teacher-uid-a'] as const;
  const teacher={uid:'teacher-uid-a',projectId,db:owner,user:{uid:'teacher-uid-a'}} as any;
  await setDoc(doc(owner,...root,'classrooms','2035-g6-c3'),{
    id:'2035-g6-c3',schoolId:'test-school',year:2035,grade:6,classNum:3
  });
  const [paper]=await createPersonalNewspapers(teacher,{
    schoolId:'test-school',classFolderId:'2035-g6-c3',teacherName:'Teacher',
    teacherType:'HOMEROOM',grade:6,classNum:3
  },1,crypto.randomUUID());
  const expiresAt=Timestamp.fromMillis(Date.now()+86400000);
  for(const [uid] of [['locked-writer'],['locked-editor']]){
    await setDoc(doc(owner,...root,'studentAccess',uid),{
      newspaperId:paper.id,active:true,expiresAt
    });
  }
  const reporter={uid:'locked-writer',db:writerDb,paperId:paper.id,link:{teacherUid:'teacher-uid-a'}} as any;
  const editor={uid:'locked-editor',db:editorDb,paperId:paper.id,link:{teacherUid:'teacher-uid-a'}} as any;
  const original={title:'첫 기사',subtitle:'',content:'첫 문단',submitted:true};
  await saveMyPersonalArticle(reporter,original,null);
  const first=await getMyPersonalArticle(reporter);
  assert.equal(first?.submitted,true);
  await assert.rejects(()=>saveMyPersonalArticle(reporter,{...original,content:'무단 수정'},first!.revisionToken),/승인/);
  await assertFails(updateDoc(doc(writerDb,...root,'newspapers',paper.id,'articles','locked-writer'),{
    content:'불법 수정',updatedAt:serverTimestamp()
  }));
  await setDoc(doc(owner,...root,'editorAssignments',paper.id),{
    editorUid:'locked-editor',editingUntil:Timestamp.fromMillis(0),updatedAt:serverTimestamp()
  });
  await requestArticleUnlock(reporter,'문장 오타를 수정하고 싶습니다.');
  const permissionRef=doc(owner,...root,'newspapers',paper.id,'articleUnlockRequests','locked-writer');
  assert.equal((await getDoc(permissionRef)).data()?.status,'PENDING');
  await assert.rejects(()=>saveMyPersonalArticle(reporter,{...original,content:'허가 전 수정'},first!.revisionToken),/승인/);
  await approveArticleUnlock(editor,'locked-writer');
  assert.equal((await getDoc(permissionRef)).data()?.status,'APPROVED');
  await assertFails(updateDoc(doc(writerDb,...root,'newspapers',paper.id,'articles','locked-writer'),{
    content:'허가 상태만 믿고 저장',updatedAt:serverTimestamp()
  }));
  await assert.rejects(()=>saveMyPersonalArticle(reporter,{...original,content:'미제출 수정',submitted:false},first!.revisionToken),/임시 수정본/);
  await saveMyPersonalArticle(reporter,{...original,content:'허가된 최종 수정'},first!.revisionToken);
  assert.equal((await getDoc(permissionRef)).data()?.status,'CLOSED');
  assert.equal((await getMyPersonalArticle(reporter))?.content,'허가된 최종 수정');
  const latest=await getMyPersonalArticle(reporter);
  await assert.rejects(()=>saveMyPersonalArticle(reporter,{...original,content:'재차 무단수정'},latest!.revisionToken),/승인/);
  await requestArticleUnlock(reporter,'두 번째 수정');
  assert.equal((await getDoc(permissionRef)).data()?.status,'PENDING');
});

test('phase 3: teacher duplicates submitted article without modifying student original or giving access to copy',async()=>{
  const teacher=env.authenticatedContext('teacher-uid-a',{firebase:{sign_in_provider:'google.com'}}).firestore();
  const ctx={uid:'teacher-uid-a',projectId,db:teacher,user:{uid:'teacher-uid-a'}} as any;
  const [paper]=await createPersonalNewspapers(ctx,{
    schoolId:'test-school',classFolderId:'2027-g6-c3',teacherName:'Teacher',teacherType:'HOMEROOM',
    grade:6,classNum:3
  },1,crypto.randomUUID());
  const originRef=doc(teacher,'teachers','teacher-uid-a','newspapers',paper.id,'articles','copy-reporter');
  await setDoc(originRef,{authorUid:'copy-reporter',title:'학생 기사',subtitle:'부제목',
    content:'학생이 제출한 원고',submitted:true,updatedAt:serverTimestamp()});
  const before=await loadEditorialSnapshot(ctx,paper.id);
  const origin=before.articles.find(article=>article.id==='copy-reporter');
  assert.ok(origin);
  const result=await duplicateEditorialArticle(ctx,paper.id,origin!.id,before.version,origin!.updatedAtToken);
  assert.notEqual(result.articleId,origin!.id);
  assert.equal(result.version,before.version+1);
  const after=await loadEditorialSnapshot(ctx,paper.id);
  assert.equal(after.articles.length,2);
  assert.equal(after.version,before.version+1);
  const copy=after.articles.find(article=>article.id===result.articleId);
  assert.equal(copy?.content,origin!.content);
  assert.equal(copy?.teacherCopy,true);
  assert.equal(copy?.copiedFromArticleId,origin!.id);
  assert.equal(copy?.authorUid,origin!.authorUid);
  assert.match(copy?.title||'',/복제본/);
  const original=await getDoc(originRef);
  assert.equal(original.data()?.title,'학생 기사');
  assert.equal(original.data()?.teacherCopy,undefined);
  await assert.rejects(()=>duplicateEditorialArticle(ctx,paper.id,origin!.id,
    before.version,origin!.updatedAtToken),/다른 화면/);
  const studentDb=env.authenticatedContext('copy-reporter',{
    firebase:{sign_in_provider:'anonymous'}
  }).firestore();
  await setDoc(doc(teacher,'teachers','teacher-uid-a','studentAccess','copy-reporter'),{
    active:true,newspaperId:paper.id,expiresAt:Timestamp.fromMillis(Date.now()+86400000)
  });
  await assertFails(updateDoc(doc(studentDb,'teachers','teacher-uid-a',
    'newspapers',paper.id,'articles',result.articleId),{content:'학생이 복제본 변경 시도'}));
  await assert.rejects(()=>deleteDuplicatedEditorialArticle(ctx,paper.id,
    'copy-reporter',after.version,origin!.updatedAtToken),/원본 기사/);
  const deletedVersion=await deleteDuplicatedEditorialArticle(ctx,paper.id,
    result.articleId,after.version,copy!.updatedAtToken);
  assert.equal(deletedVersion,after.version+1);
  assert.equal((await getDoc(doc(teacher,'teachers','teacher-uid-a',
    'newspapers',paper.id,'articles',result.articleId))).exists(),false);
  assert.equal((await getDoc(originRef)).data()?.content,origin!.content);
});

import {paperSurveys,stageDeviceChange,syncStudentApproval} from '../src/lib/studentDeviceChange';
import {numberedStudent,rosterKey,waitingWithPrevious} from '../src/lib/roomStudentIdentity';
import {resumeCurrentPaper,enterGroupNewspaper} from '../src/lib/classroomDirectory';

test('번호 표준화, 동명이인, 같은 번호의 다른 이름, 퇴장 후 새 기기',()=>{
  assert.equal(numberedStudent('01',' 홍길동 '),numberedStudent('1','홍길동'));
  for(const n of ['00','','-1','100','1.0'])assert.throws(()=>numberedStudent(n,'홍길동'));
  const first={classNum:3,name:numberedStudent('01','홍길동'),uid:'a',status:'LEFT',personalUid:'x'};
  assert.notEqual(rosterKey(first),rosterKey({...first,name:'2번 홍길동'}));
  assert.equal(rosterKey(first),rosterKey({...first,name:'1번 나학생'}));
  const waiting=waitingWithPrevious([first,{...first,uid:'b',status:'WAITING',personalUid:null}]);
  assert.equal(waiting.length,1);
  assert.equal((waiting[0] as any).previous[0].uid,'a');
});

test('teacher-confirmed change transfers a current paper only, restores saved work and rejects an old code',async()=>{
  const teacher='teacher-uid-a',folder='2030-g5-c3',from='former-device',to='new-device',id='device-paper';
  const db=env.authenticatedContext(teacher,{firebase:{sign_in_provider:'google.com'}}).firestore();
  const anonymous=(uid:string)=>env.authenticatedContext(uid,{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const priorDb=anonymous(from),nextDb=anonymous(to);
  const ctx={db,uid:teacher,projectId} as any;
  const base=['teachers',teacher] as const;
  const room=[...base,'classLobbies',folder] as const;
  const paper=[...base,'newspapers',id] as const;
  const profile={name:'1번 이학생',schoolId:'test-school',year:2030,grade:5,classNum:3};
  const previous={...profile,status:'APPROVED' as const,personalUid:from,uid:'previous'};
  const incoming={...profile,status:'WAITING' as const,personalUid:null,uid:'incoming'};
  const next={...incoming,status:'APPROVED' as const,personalUid:to};
  const student={uid:to,name:profile.name,db:nextDb,route:{...profile,teacherUid:teacher,folderId:folder}} as any;
  const expiry=Timestamp.fromMillis(Date.now()+86400000);
  await setDoc(doc(db,...room,'students',from),{...profile,status:'APPROVED',assignedNewspaperId:null});
  await setDoc(doc(db,...room,'students',to),{...profile,status:'WAITING',assignedNewspaperId:null});
  await setDoc(doc(db,...base,'studentAccess',from),{active:true,classFolderId:folder,code:'0917',newspaperId:id,expiresAt:expiry});
  await setDoc(doc(db,...base,'newspaperCodes','0917'),{classFolderId:folder,newspaperId:id});
  await setDoc(doc(db,...paper),{status:'EDITING',classFolderId:folder,layoutItems:[{articleId:from}],design:{fonts:{[from]:13}}});
  await setDoc(doc(db,...base,'publicPapers',id),{status:'EDITING',editorPreview:{articles:[{id:from,content:from}]}});
  await setDoc(doc(db,...base,'editorAssignments',id),{editorUid:from});
  await setDoc(doc(db,...base,'editorViews',id),{editorUid:from,slots:[{articleId:from}]});
  await setDoc(doc(db,...paper,'articles',from),{authorUid:from,title:'내 원고',submitted:true,content:from});
  await setDoc(doc(db,...paper,'articleImages',from),{dataUrl:'photo1'});
  await setDoc(doc(db,...paper,'articleCharts',from),{authorUid:from,charts:['photo2','chart1','chart2']});
  await setDoc(doc(db,...room,'surveys','s'),{newspaperId:id,creatorUid:from});
  const ownReply=doc(db,...room,'surveys','peer','responses',from);
  await setDoc(doc(db,...room,'surveys','peer'),{newspaperId:id,creatorUid:'peer'});
  await setDoc(ownReply,{answers:[{choice:1}]});
  for(let i=0;i<3;i++)
    await setDoc(doc(db,...room,'surveys','other'+i),{newspaperId:'different',creatorUid:from});
  const unrelated=doc(db,...room,'surveys','other0','responses',from);
  await setDoc(unrelated,{answers:[{choice:2}]});
  assert.deepEqual((await getDocs(paperSurveys(ctx,folder,id))).docs.map(d=>d.id).sort(),['peer','s']);
  await assertFails(getDoc(doc(nextDb,...paper,'articles',from)));
  await assert.rejects(()=>stageDeviceChange(ctx,folder,previous,{...incoming,name:'1번 다른학생'}));
  await stageDeviceChange(ctx,folder,previous,incoming);
  await assertFails(getDoc(doc(nextDb,...room,'deviceChanges',incoming.uid)));
  await setDoc(doc(db,...paper,'articles',to),{title:'충돌'});
  await assert.rejects(()=>syncStudentApproval(ctx,folder,next),/덮어쓰지/);
  assert.equal((await getDoc(doc(db,...room,'students',to))).data()?.status,'WAITING');
  await deleteDoc(doc(db,...paper,'articles',to));
  assert.equal(await syncStudentApproval(ctx,folder,next),'moved');
  assert.equal(await syncStudentApproval(ctx,folder,next),'ready');
  await assertFails(getDoc(doc(priorDb,...paper,'articles',from)));
  assert.equal((await resumeCurrentPaper(student)).paperId,id);
  assert.equal((await getDoc(doc(nextDb,...paper,'articles',to))).data()?.authorUid,to);
  assert.equal((await getDoc(doc(nextDb,...paper,'articleImages',to))).data()?.dataUrl,'photo1');
  assert.equal((await getDoc(doc(nextDb,...paper,'articleCharts',to))).data()?.charts.length,3);
  assert.equal((await getDoc(doc(db,...base,'editorAssignments',id))).data()?.editorUid,to);
  assert.equal((await getDoc(doc(db,...base,'editorViews',id))).data()?.slots[0].articleId,to);
  assert.equal((await getDoc(doc(db,...paper))).data()?.design.fonts[to],13);
  assert.equal((await getDoc(doc(db,...base,'publicPapers',id))).data()?.editorPreview.articles[0].content,from);
  assert.equal((await getDoc(doc(db,...room,'surveys','s'))).data()?.creatorUid,to);
  assert.equal((await getDoc(ownReply)).exists(),false);
  assert.deepEqual((await getDoc(doc(ownReply.parent,to))).data()?.answers,[{choice:1}]);
  assert.equal((await getDoc(doc(db,...room,'surveys','other0'))).data()?.creatorUid,from);
  assert.equal((await getDoc(unrelated)).exists(),true);
  assert.equal((await getDoc(doc(unrelated.parent,to))).exists(),false);
  assert.equal((await getDoc(doc(db,...base,'studentAccess',to))).data()?.expiresAt.toMillis(),expiry.toMillis());
  await updateDoc(doc(db,...base,'publicPapers',id),{status:'PUBLISHED'});
  assert.equal((await resumeCurrentPaper(student)).paperId,'');
  await assert.rejects(()=>enterGroupNewspaper(student,'0917'),/이전 신문/);
  await setDoc(doc(db,...base,'newspaperCodes','0944'),{classFolderId:folder,newspaperId:'second-paper'});
  await setDoc(doc(db,...base,'publicPapers','second-paper'),{status:'WRITING'});
  assert.equal(await enterGroupNewspaper(student,'0944'),'second-paper');
  assert.equal((await getDoc(doc(db,...paper,'articles',to))).data()?.title,'내 원고');
});

import {previewYearEnd,finishYearEnd} from '../src/lib/yearEnd';

test('학년말 정리는 미리 본 학급만 종료하고 선택한 원고와 하위 자료만 삭제한다',async()=>{
  const uid='teacher-uid-a';
  const db=env.authenticatedContext(uid,{firebase:{sign_in_provider:'google.com'}}).firestore();
  const ctx={uid,db,projectId} as any;
  const f={...validateClassFolder(2026,6,7),schoolId:'SCH91',id:schoolClassFolderId('SCH91',2026,6,7)};
  const ref=(path:string)=>doc(db,'teachers',uid,path);
  const lobby='classLobbies/'+f.id;
  const root='classrooms/'+f.id;
  const paper={teacherId:uid,classFolderId:f.id,schoolId:f.schoolId,status:'WRITING'};
  const del=['paperCovers/yearDraft','newspapers/yearDraft/articles/a','newspapers/yearDraft/articleImages/a',
    'newspapers/yearDraft/articleMedia/a','newspapers/yearDraft/articleCharts/a',
    'newspapers/yearDraft/surveys/s','newspapers/yearDraft/surveys/s/responses/user',
    'publicPapers/yearDraft','editorViews/yearDraft',lobby+'/students/user',lobby+'/deviceChanges/user',
    lobby+'/surveys/s1',lobby+'/surveys/s1/responses/student'];
  const keep=['paperCovers/yearPrinted','newspapers/yearPrinted/articles/a','newspapers/yearArchived/articles/a','classLobbies/other/students/user'];
  await Promise.all([...del,...keep].map(path=>setDoc(ref(path),{content:'test'})));
  await setDoc(ref(root),f);
  await setDoc(ref('newspapers/yearDraft'),paper);
  await setDoc(ref('newspapers/yearPrinted'),{...paper,status:'PUBLISHED'});
  await setDoc(ref('newspapers/yearArchived'),{...paper,status:'ARCHIVED',publishedAt:serverTimestamp()});
  await setDoc(ref('studentAccess/yearLegacy'),{newspaperId:'yearPrinted'});
  await setDoc(ref('studentAccess/yearOther'),{newspaperId:'other',classFolderId:'other'});
  await setDoc(ref('newspaperCodes/9917'),{newspaperId:'yearDraft',classFolderId:f.id});
  const options={surveys:true,drafts:true,published:false};
  const preview=()=>previewYearEnd(ctx,f,[],options);
  const plan=await preview();
  assert.equal(plan.targets.length,1);
  assert.equal(plan.keep.length,2);
  assert.equal((await getDoc(ref(root))).get('yearEndClosed'),undefined);
  await updateDoc(ref('newspapers/yearDraft'),{status:'PUBLISHED'});
  await assert.rejects(finishYearEnd(plan),/다시 확인/);
  assert.equal((await getDoc(ref(root))).get('yearEndClosed'),undefined);
  await updateDoc(ref('newspapers/yearDraft'),{status:'WRITING'});
  await finishYearEnd(await preview());
  assert.equal((await getDoc(ref(root))).get('yearEndClosed'),true);
  for(const path of [...del,'newspapers/yearDraft','studentAccess/yearLegacy','newspaperCodes/9917'])
    assert.equal((await getDoc(ref(path))).exists(),false,path);
  for(const path of [...keep,'studentAccess/yearOther','newspapers/yearPrinted','newspapers/yearArchived'])
    assert.equal((await getDoc(ref(path))).exists(),true,path);
  await finishYearEnd(await preview());
  assert.equal((await preview()).targets.length,0);
  await assert.rejects(previewYearEnd(ctx,{...f,schoolId:'other'},[],options));
});

import {managePersonalNewspaper,newspaperOrder,listPersonalNewspapers} from '../src/lib/personalFirestore';

test('신문사 번호는 1번부터 숫자순이고 삭제 후에도 다른 번호를 바꾸지 않는다',()=>{
  const rows=[10,4,11,3,1,2].map(id=>({title:id+'번 신문사',id:String(id)}));
  assert.deepEqual(rows.sort(newspaperOrder).map(row=>row.id),['1','2','3','4','10','11']);
});

test('교사가 신문사를 삭제하면 그 모둠의 승인과 원고는 남고 학생만 새 코드를 입력할 수 있다',async()=>{
  const uid='teacher-uid-a';
  const db=env.authenticatedContext(uid,{firebase:{sign_in_provider:'google.com'}}).firestore();
  const ctx={uid,db,projectId} as any;
  const folder=schoolClassFolderId('ORDER',2026,6,4);
  const ref=(path:string)=>doc(db,'teachers',uid,path);
  await setDoc(ref('classrooms/'+folder),{id:folder,schoolId:'ORDER',year:2026,grade:6,classNum:4});
  const draft={classFolderId:folder,schoolId:'ORDER',teacherName:'담임',teacherType:'HOMEROOM'};
  const [a,b]=await createPersonalNewspapers(ctx,draft,2,crypto.randomUUID());
  const member=(name:string)=>ref('classLobbies/'+folder+'/students/'+name);
  const access=(name:string)=>ref('studentAccess/'+name);
  for(const [student,paper] of [['remove-a',a],['remove-b',a],['stay',b]] as const){
    await setDoc(member(student),{name:student,status:'APPROVED',assignedNewspaperId:student==='remove-a'?null:paper.id});
    await setDoc(access(student),{newspaperId:paper.id,classFolderId:folder,active:true,code:paper.code});
  }
  await setDoc(ref('editorAssignments/'+a.id),{editorUid:'remove-a'});
  await setDoc(ref('invitations/order-test'),{newspaperId:a.id,status:'claimed'});
  const article=ref('newspapers/'+a.id+'/articles/remove-a');
  const photo=ref('newspapers/'+a.id+'/articleImages/remove-a');
  await setDoc(article,{content:'저장한 기사'});
  await setDoc(photo,{dataUrl:'saved'});
  await assert.rejects(managePersonalNewspaper(ctx,a.id,'DELETE','wrong-folder'));
  assert.equal((await getDoc(access('remove-a'))).exists(),true);
  const result=await managePersonalNewspaper(ctx,a.id,'DELETE',folder);
  assert.equal(result.affectedStudents,2);
  assert.equal((await getDoc(ref('newspaperCodes/'+a.code))).exists(),false);
  assert.equal((await getDoc(ref('invitations/order-test'))).get('status'),'revoked');
  assert.equal((await getDoc(ref('editorAssignments/'+a.id))).exists(),false);
  assert.equal((await getDoc(ref('publicPapers/'+a.id))).get('status'),'DELETED');
  assert.equal((await getDoc(article)).get('content'),'저장한 기사');
  assert.equal((await getDoc(photo)).get('dataUrl'),'saved');
  for(const id of ['remove-a','remove-b']){
    assert.equal((await getDoc(access(id))).exists(),false);
    assert.equal((await getDoc(member(id))).get('status'),'APPROVED');
    assert.equal((await getDoc(member(id))).get('assignedNewspaperId'),null);
  }
  assert.equal((await getDoc(access('stay'))).get('newspaperId'),b.id);
  assert.equal((await getDoc(member('stay'))).get('assignedNewspaperId'),b.id);
  assert.equal((await getDoc(ref('newspaperCodes/'+b.code))).get('newspaperId'),b.id);
  assert.equal((await getDoc(ref('newspapers/'+b.id))).get('title'),'2번 신문사');
  const student=env.authenticatedContext('remove-a',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const target=doc(student,'teachers',uid,'studentAccess','remove-a');
  const join=(p:typeof a)=>({newspaperId:p.id,code:p.code,classFolderId:folder,active:true,expiresAt:Timestamp.fromMillis(Date.now()+3600000)});
  await assertFails(setDoc(target,join(a)));
  await assertSucceeds(setDoc(target,join(b)));
  await setDoc(ref('newspaperCodes/'+a.code),{newspaperId:b.id,classFolderId:folder});
  await managePersonalNewspaper(ctx,a.id,'DELETE',folder);
  assert.equal((await getDoc(target)).get('newspaperId'),b.id);
  assert.equal((await getDoc(ref('newspaperCodes/'+a.code))).get('newspaperId'),b.id);
  const own=crypto.randomUUID();
  const [personal]=await createPersonalNewspapers(ctx,draft,1,own,0,true);
  await managePersonalNewspaper(ctx,personal.id,'DELETE',folder);
  const [newPersonal]=await createPersonalNewspapers(ctx,draft,1,own,0,true);
  assert.notEqual(newPersonal.id,personal.id);
  assert.equal(newPersonal.title,'4번 신문사');
  assert.deepEqual((await listPersonalNewspapers(ctx)).filter(row=>row.classFolderId===folder).map(row=>row.id),[a.id,b.id,personal.id,newPersonal.id]);
});

test('V14: no teacher preview, scoped submitted feed, edits, final proof and sealed edition',async()=>{
  const teacherUid='teacher-uid-a';
  const db=env.authenticatedContext(teacherUid,{firebase:{sign_in_provider:'google.com'}}).firestore();
  const teacher={uid:teacherUid,projectId,db,user:{uid:teacherUid}} as any;
  const [paper]=await createPersonalNewspapers(teacher,{schoolId:'test-school',classFolderId:'2027-g6-c3',
    teacherName:'Teacher',teacherType:'HOMEROOM',grade:6,classNum:3},1,crypto.randomUUID());
  const root=['teachers',teacherUid],path=[...root,'newspapers',paper.id,'articles'];
  async function student(uid:string){
    await setDoc(doc(db,...root,'studentAccess',uid),{invitationId:uid+'-invite',newspaperId:paper.id,active:true,expiresAt:Timestamp.fromMillis(Date.now()+86400000)});
    return {uid,paperId:paper.id,link:{teacherUid},db:env.authenticatedContext(uid,{firebase:{sign_in_provider:'anonymous'}}).firestore()} as any;
  }
  const editor=await student('press-editor'),writer=await student('press-writer'),late=await student('press-late');
  await saveMyPersonalArticle(editor,{title:'첫 기사',content:'안녕',submitted:true},null);
  await saveMyPersonalArticle(writer,{title:'원본',content:'기자 원문',submitted:true,appearance:{
    fontFamily:'serif',color:'#111827',fontSizePct:100,textAlign:'left',sections:{title:{fontFamily:'sans-serif'},content:{ranges:[{start:0,end:2,color:'#bd1212',bold:true}]}}
  }},null);
  const rev=await saveMyPersonalArticle(late,{title:'초안',content:'비공개',submitted:false},null);
  const feed=(s:any)=>query(collection(s.db,...path),where('submitted','==',true));
  await assertFails(getDocs(feed(editor)));
  await electSelfAsEditor(editor);await beginEditorSession(editor);
  await assertFails(getDocs(collection(editor.db,...path)));
  await assertFails(getDocs(feed(writer)));
  assert.equal((await getDocs(feed(editor))).size,2);
  await saveMyPersonalArticle(late,{title:'늦은 기사',content:'완료',submitted:true},rev);
  assert.equal((await getDocs(feed(editor))).size,3);
  const source=await loadEditorialSnapshot(teacher,paper.id);
  const original=source.articles.find(a=>a.id===writer.uid)!;
  assert.equal(original.appearance?.sections?.content?.ranges?.[0].color,'#bd1212');
  const base=buildSharedPreview(source.articles,[],source.design,[],1);
  const slots=assignArticle(createNewspaperSlots(1),writer.uid,'slot-1');
  const design={...source.design,masthead:{...source.design.masthead,leftPct:14,rightPct:28,titleSize:96,rightImage:'data:image/png;base64,AAAA'},
    edits:{[writer.uid]:{title:'교정',subtitle:'부제',content:'편집한 글',source:original.updatedAtToken}}};
  await commitEditorDesign(editor,base,slots,design,1,0);
  const view=(await getDoc(doc(writer.db,...root,'editorViews',paper.id))).data()!;
  assert.deepEqual(Object.keys(view.stories),[writer.uid]);
  assert.equal(view.stories[writer.uid].content,'기자 원문');
  assert.equal(view.design.edits[writer.uid].content,'편집한 글');
  assert.equal((await getDoc(doc(writer.db,...path,writer.uid))).data()?.content,'기자 원문');
  await requestStudentPublication(editor,1,1);
  const request={editorUid:editor.uid,baseVersion:1,revision:1};
  const items=slotArticles(slots);
  const preview=buildSharedPreview([original],items,design,slots,1);
  await assert.rejects(saveEditorialLayout(teacher,paper.id,items,1,design,slots,preview,{request:{...request,revision:2},articles:source.articles}));
  const version=await saveEditorialLayout(teacher,paper.id,items,1,design,slots,preview,{request,articles:source.articles});
  const pub=doc(writer.db,...root,'publicPapers',paper.id);
  assert.equal((await getDoc(pub)).data()?.status,'REVIEW');
  await assert.rejects(saveEditorialLayout(teacher,paper.id,items,version,design,slots,preview));
  await assert.rejects(commitEditorDesign(editor,base,slots,design,1,1));
  const locked=(await getDoc(pub)).data()!;
  await publishEditorial(teacher,paper.id,version,{request,articles:source.articles,preview});
  const sealed=(await getDoc(pub)).data()!;
  assert.equal(sealed.status,'PUBLISHED');
  assert.equal(sealed.editorPreview.edits[writer.uid].title,'교정');
  assert.deepEqual(sealed.editorPreview,locked.editorPreview);
});

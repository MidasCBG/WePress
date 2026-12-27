/**
 * Stage 5 simulation: two real Firebase SDK clients race to write one article.
 * Only the local Firebase emulator is used: no school/student production data.
 */
import {after,before,test} from 'node:test';
import assert from 'node:assert/strict';
import {initializeTestEnvironment,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,Timestamp} from 'firebase/firestore';
import {ownerPinnedRules} from '../src/lib/firebaseFirestoreSetup';
import {createPersonalNewspapers} from '../src/lib/personalFirestore';
import {getMyPersonalArticle,saveMyPersonalArticle} from '../src/lib/personalStudent';
import {changeAttachment,SECOND_PHOTO,surveyImage} from '../src/lib/personalArticleCharts';
import {buildSharedPreview} from '../src/lib/personalSharedPreview';
import {loadEditorialSnapshot} from '../src/lib/personalEditorial';
const projectId='demo-wepress-stage5-race';
let env:any;
before(async()=>{
  env=await initializeTestEnvironment({
    projectId,firestore:{rules:ownerPinnedRules('stage5-teacher')}
  });
});
after(async()=>{if(env)await env.cleanup();});

test('two browsers sharing a student account cannot silently overwrite each other',async()=>{
  const owner=env.authenticatedContext('stage5-teacher',
    {firebase:{sign_in_provider:'google.com'}}).firestore();
  const teacher={uid:'stage5-teacher',projectId,db:owner,user:{uid:'stage5-teacher'}} as any;
  await setDoc(doc(owner,'teachers','stage5-teacher','classrooms','2027-g6-c2'),{
    id:'2027-g6-c2',year:2027,grade:6,classNum:2
  });
  const [paper]=await createPersonalNewspapers(teacher,{
    schoolId:'stage5-test-school',classFolderId:'2027-g6-c2',
    teacherName:'테스트 교사',teacherType:'HOMEROOM',grade:6,classNum:2
  },1,crypto.randomUUID());
  const root=['teachers','stage5-teacher'] as const;
  const member='stage5-student';
  const inviteId='stage5-invite';
  const accessExpiresAt=Timestamp.fromMillis(Date.now()+86400000);
  await setDoc(doc(owner,...root,'invitations',inviteId),{
    projectId,teacherUid:'stage5-teacher',schoolId:'stage5-test-school',
    classFolderId:'2027-g6-c2',newspaperId:paper.id,
    status:'claimed',studentUid:member,expiresAt:accessExpiresAt,accessExpiresAt
  });
  const accessRef=doc(owner,...root,'studentAccess',member);
  await setDoc(accessRef,{invitationId:inviteId,newspaperId:paper.id,
    active:true,expiresAt:accessExpiresAt});
  // Independent authenticated SDK clients, analogous to two devices/profiles.
  const dbA=env.authenticatedContext(member,{
    firebase:{sign_in_provider:'anonymous'}}).firestore();
  const dbB=env.authenticatedContext(member,{
    firebase:{sign_in_provider:'anonymous'}}).firestore();
  const contextA={link:{teacherUid:'stage5-teacher'},uid:member,paperId:paper.id,db:dbA} as any;
  const contextB={link:{teacherUid:'stage5-teacher'},uid:member,paperId:paper.id,db:dbB} as any;
  const base={title:'우리 반 기사',subtitle:'',content:'원문',submitted:false};
  const results=await Promise.allSettled([
    saveMyPersonalArticle(contextA,{...base,content:'A가 저장한 내용'},null),
    saveMyPersonalArticle(contextB,{...base,content:'B가 저장한 내용'},null)
  ]);
  const winners=results.filter(x=>x.status==='fulfilled');
  const rejected=results.filter(x=>x.status==='rejected');
  assert.equal(winners.length,1,'A stale browser must not win the same-version save race');
  assert.equal(rejected.length,1,'A stale browser must be notified of a conflict');
  const persisted=await getMyPersonalArticle(contextA);
  assert.ok(persisted);
  assert.ok(['A가 저장한 내용','B가 저장한 내용'].includes(persisted!.content));
  // The loser can continue by reloading the new revision; no silent overwrite.
  const version=persisted!.revisionToken;
  assert.ok(version,'Successful writer must receive an actual version token');
  const next=await saveMyPersonalArticle(contextB,{
    ...base,content:'충돌 확인 후 다시 저장한 내용'
  },version);
  assert.ok(next);
  assert.equal((await getMyPersonalArticle(contextA))?.content,
    '충돌 확인 후 다시 저장한 내용');
  // A different anonymous user never inherits the reporter's article rights.
  const outsider=env.authenticatedContext('stage5-other-student',{
    firebase:{sign_in_provider:'anonymous'}}).firestore();
  await assertFails(getDoc(doc(outsider,...root,'newspapers',paper.id,'articles',member)));
  // A true teacher ejection must block any later reporter writes.
  await setDoc(accessRef,{active:false},{merge:true});
  await assert.rejects(()=>saveMyPersonalArticle(contextA,{
    ...base,content:'퇴장 후 불법 수정'
  },next));
  assert.equal((await getDoc(doc(owner,...root,'newspapers',paper.id,'articles',member)))
    .data()?.content,'충돌 확인 후 다시 저장한 내용');
});

test('editor gets the whole article plus two photos and two charts without write permission',async()=>{
  const owner=env.authenticatedContext('stage5-teacher',
    {firebase:{sign_in_provider:'google.com'}}).firestore();
  const teacher={uid:'stage5-teacher',projectId,db:owner,user:{uid:'stage5-teacher'}} as any;
  await setDoc(doc(owner,'teachers','stage5-teacher','classrooms','2027-g6-c3'),{
    id:'2027-g6-c3',year:2027,grade:6,classNum:3
  });
  const [paper]=await createPersonalNewspapers(teacher,{
    schoolId:'stage5-test-school',classFolderId:'2027-g6-c3',
    teacherName:'테스트 교사',teacherType:'HOMEROOM',grade:6,classNum:3
  },1,crypto.randomUUID());
  const root=['teachers','stage5-teacher'] as const;
  const member='stage5-author';
  const inviteId='stage5-article-invite';
  const accessExpiresAt=Timestamp.fromMillis(Date.now()+86400000);
  await setDoc(doc(owner,...root,'invitations',inviteId),{
    projectId,teacherUid:'stage5-teacher',schoolId:'stage5-test-school',
    classFolderId:'2027-g6-c3',newspaperId:paper.id,
    status:'claimed',studentUid:member,expiresAt:accessExpiresAt,accessExpiresAt
  });
  const accessRef=doc(owner,...root,'studentAccess',member);
  await setDoc(accessRef,{invitationId:inviteId,newspaperId:paper.id,
    active:true,expiresAt:accessExpiresAt});
  const author={uid:member,paperId:paper.id,link:{teacherUid:teacher.uid},
    db:env.authenticatedContext(member,{firebase:{sign_in_provider:'anonymous'}}).firestore()} as any;
  const editor='stage5-editor';
  const editorInvite='stage5-editor-invite';
  await setDoc(doc(owner,...root,'invitations',editorInvite),{
    projectId,teacherUid:teacher.uid,schoolId:'stage5-test-school',classFolderId:'2027-g6-c3',
    newspaperId:paper.id,status:'claimed',studentUid:editor,expiresAt:accessExpiresAt,accessExpiresAt
  });
  await setDoc(doc(owner,...root,'studentAccess',editor),{
    invitationId:editorInvite,newspaperId:paper.id,active:true,expiresAt:accessExpiresAt});
  await setDoc(doc(owner,...root,'editorAssignments',paper.id),{editorUid:editor});
  const reader=env.authenticatedContext(editor,{firebase:{sign_in_provider:'anonymous'}}).firestore();
  const content='한'.repeat(99996)+'\n끝문장';
  const jpeg='data:image/jpeg;base64,AAAA',png='data:image/png;base64,AAAA';
  const images=[{id:'photo',title:'사진 1',imageData:jpeg},
    {id:SECOND_PHOTO,title:'사진 2',imageData:jpeg},surveyImage('설문 1',png),surveyImage('설문 2',png)];
  for(const img of images)await changeAttachment(author,img.id,img,[],content,img.id!=='photo',0);
  await saveMyPersonalArticle(author,{title:'긴 기사',content,submitted:true},null);
  const snapshot=await loadEditorialSnapshot(teacher,paper.id);
  const preview=buildSharedPreview(snapshot.articles,[],snapshot.design);
  await setDoc(doc(owner,...root,'publicPapers',paper.id),{sharePreview:true,editorPreview:preview},{merge:true});
  const shared=(await getDoc(doc(reader,...root,'publicPapers',paper.id))).data()!.editorPreview;
  assert.equal(shared.articles.length,1);
  assert.equal(shared.articles[0].content,content);
  const ref=(path:string)=>doc(reader,...root,'newspapers',paper.id,path,member);
  assert.equal((await getDoc(ref('articleImages'))).data()?.dataUrl,jpeg);
  assert.deepEqual((await getDoc(ref('articleCharts'))).data()?.charts,images.slice(1));
  assert.equal((await getDoc(ref('articleMedia'))).data()?.items.length,4);
  await assertFails(setDoc(ref('articleImages'),{dataUrl:jpeg}));
  await assert.rejects(()=>changeAttachment(author,SECOND_PHOTO,null,[],content,true,null));
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  TEACHER_DRAFT_FORMAT,TEACHER_DRAFT_LIFETIME_MS,TEACHER_DRAFT_MAX_CHARS,
  teacherDraftKey,parseTeacherLayoutDraft,readTeacherLayoutDraft,
  writeTeacherLayoutDraft,clearTeacherLayoutDraft,teacherDraftFilename,
  classroomConnectionProblem
} from '../src/lib/classroomRecovery';
import {
  EDITOR_DRAFT_FORMAT,parseEditorDraft,EDITOR_DRAFT_MAX_CHARS
} from '../src/lib/personalEditorDraft';
import {defaultDesign} from '../src/lib/personalDesign';
import {createNewspaperSlots,validateSlots} from '../src/lib/personalSlots';
const identity={ownerSub:'teacher-student-safe',projectId:'wepress-school-2027',paperId:'paper-1'};
const student={projectId:identity.projectId,teacherUid:identity.ownerSub,
  paperId:identity.paperId,editorUid:'student-a'};
const now=Date.UTC(2026,10,29,7,0,0);
const slots=createNewspaperSlots(4);
const design=defaultDesign('우리 반 신문');
const candidate=(id=identity,savedAt=now)=>JSON.stringify({format:TEACHER_DRAFT_FORMAT,
  ...id,savedAt,baseVersion:10,slots,design});

test('stage 4: teacher recovery is scoped to exact teacher, project and paper',()=>{
  assert.notEqual(teacherDraftKey(identity),teacherDraftKey({...identity,paperId:'other-paper'}));
  assert.notEqual(teacherDraftKey(identity),teacherDraftKey({...identity,ownerSub:'other-teacher'}));
  assert.equal(parseTeacherLayoutDraft(candidate(),identity,10,now).reason,'ok');
  assert.equal(parseTeacherLayoutDraft(candidate(),{...identity,projectId:'other'},10,now).reason,'invalid');
  assert.equal(parseTeacherLayoutDraft(candidate(),{...identity,ownerSub:'other'},10,now).reason,'invalid');
  assert.equal(parseTeacherLayoutDraft(candidate(),{...identity,paperId:'other'},10,now).reason,'invalid');
  assert.throws(()=>teacherDraftKey({...identity,paperId:'../students'}),/정보/);
});
test('stage 4: outdated, expired, oversized and malformed teacher drafts never auto-restore',()=>{
  assert.equal(parseTeacherLayoutDraft(candidate(),identity,11,now).reason,'outdated');
  assert.equal(parseTeacherLayoutDraft(candidate(identity,now-TEACHER_DRAFT_LIFETIME_MS-1),
    identity,10,now).reason,'invalid');
  assert.equal(parseTeacherLayoutDraft(candidate(identity,now+60_001),identity,10,now).reason,'invalid');
  assert.equal(parseTeacherLayoutDraft('x'.repeat(TEACHER_DRAFT_MAX_CHARS+1),
    identity,10,now).reason,'invalid');
  assert.equal(parseTeacherLayoutDraft('{broken',identity,10,now).reason,'invalid');
  assert.equal(parseTeacherLayoutDraft(null,identity,10,now).reason,'missing');
  assert.match(teacherDraftFilename(identity,now),/paper-1.*\.json$/);
});
test('stage 4: the local storage round trip preserves a valid 3-page teacher layout',()=>{
  const store=new Map<string,string>();
  const previous=(globalThis as any).localStorage;
  (globalThis as any).localStorage={
    getItem:(key:string)=>store.get(key)||null,
    setItem:(key:string,val:string)=>{store.set(key,val);},
    removeItem:(key:string)=>{store.delete(key);}
  };
  try{
    const layout=[...createNewspaperSlots(12,1),
      ...createNewspaperSlots(12,2),...createNewspaperSlots(12,3)];
    assert.equal(layout.length,36);
    assert.equal(validateSlots(layout,new Set()).length,36);
    assert.equal(writeTeacherLayoutDraft(identity,10,layout,design),true);
    assert.equal(readTeacherLayoutDraft(identity,10).reason,'ok');
    assert.equal(readTeacherLayoutDraft(identity,11).reason,'outdated');
    const data=readTeacherLayoutDraft(identity,10).draft;
    assert.equal(data?.slots.length,36);
    assert.equal(data?.baseVersion,10);
    clearTeacherLayoutDraft(identity);
    assert.equal(readTeacherLayoutDraft(identity,10).reason,'missing');
  }finally{(globalThis as any).localStorage=previous;}
});
test('stage 4: student editor local draft also supports 36 slots but not more',()=>{
  const draft={format:EDITOR_DRAFT_FORMAT,...student,savedAt:now,
    baseVersion:10,committedRevision:2,
    slots:[...createNewspaperSlots(12,1),...createNewspaperSlots(12,2),...createNewspaperSlots(12,3)],
    design
  };
  assert.ok(JSON.stringify(draft).length<EDITOR_DRAFT_MAX_CHARS);
  assert.equal(parseEditorDraft(JSON.stringify(draft),student,10,2,now).reason,'ok');
  assert.equal(parseEditorDraft(JSON.stringify(draft),student,11,2,now).reason,'outdated');
  assert.equal(parseEditorDraft(JSON.stringify({...draft,slots:[...draft.slots,draft.slots[0]]}),
    student,10,2,now).reason,'invalid');
});
test('stage 4: a network failure never means teacher ejected the student',()=>{
  assert.equal(classroomConnectionProblem(false),'offline');
  assert.equal(classroomConnectionProblem(true,'unavailable'),'network');
  assert.equal(classroomConnectionProblem(true,'permission-denied'),'permission');
  assert.equal(classroomConnectionProblem(true,'unauthenticated'),'permission');
  assert.equal(classroomConnectionProblem(true),'none');
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('stage 4: teacher page stores only unsaved layout locally and never auto-overwrites Firestore',()=>{
  const s=source('src/PersonalNewspaperReview.tsx');
  assert.match(s,/readTeacherLayoutDraft\(teacherDraftIdentity,snapshot\.version\)/);
  assert.match(s,/writeTeacherLayoutDraft\(teacherDraftIdentity,data\.version,slots,design\)/);
  assert.match(s,/recoverableTeacher\.baseVersion!==data\.version/);
  assert.match(s,/validateSlots\(recoverableTeacher\.slots,allowed\)/);
  assert.match(s,/validateDesign\(recoverableTeacher\.design,allowed\)/);
  assert.match(s,/clearTeacherLayoutDraft\(teacherDraftIdentity\)/);
  assert.match(s,/미저장 지면 복원/);
  assert.match(s,/작업본 JSON 다운로드/);
  assert.match(s,/pagehide/);
});
test('stage 4: network error must never be considered confirmed student ejection',()=>{
  const s=source('src/InvitedStudentNewspaper.tsx');
  assert.doesNotMatch(s,/setRevoked\(true\)/);
  assert.match(s,/const revoked=accessRevoked\|\|paperMissing/);
  assert.match(s,/snapshot\.metadata\.fromCache/);
  assert.match(s,/setAccessSyncError\(/);
  assert.match(s,/setPaperSyncError\(/);
  assert.match(s,/setConnectionEpoch\(value=>value\+1\)/);
  assert.match(s,/if\(!deviceOnline\|\|connectionIssue\)/);
});
test('stage 4: classroom refresh cannot show a cached identity before server verification',()=>{
  const s=source('src/ClassroomEntry.tsx');
  assert.match(s,/auth\.currentUser\.uid!==saved\.uid/);
  assert.match(s,/registeredYearClass\(saved\)/);
  assert.match(s,/canRestoreStudent\(saved,auth\.currentUser\.uid,bound,verified\)/);
  assert.match(s,/setRestoreNonce\(n=>n\+1\)/);
  assert.match(s,/학생 계정 확인이 필요합니다/);
});
test('stage 4: student editor preserves drafts on pagehide, online retry is explicit',()=>{
  const s=source('src/InvitedStudentEditor.tsx');
  assert.match(s,/EDITOR_DRAFT_FORMAT|readEditorDraft/);
  assert.match(s,/window\.addEventListener\('pagehide',saveLocal\)/);
  assert.match(s,/!navigator\.onLine/);
  assert.match(s,/보안 규칙.*V1[123]/);
  const helper=source('src/lib/personalEditorDraft.ts');
  assert.match(helper,/data\.slots\.length>36/);
});
test('stage 4: teacher applies student editorial inline marks without dropping newly added styles',()=>{
  const s=source('src/PersonalNewspaperReview.tsx');
  assert.match(s,/inlineMarks:merged\.inlineMarks\|\|\{\}/);
});

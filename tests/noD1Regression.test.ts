import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';

test('retired D1 API module is gone and main app contains no D1 fallbacks',()=>{
  assert.equal(existsSync('src/lib/wepressApi.ts'),false);
  const app=readFileSync('src/App.tsx','utf8');
  assert.doesNotMatch(app,/requestWePress|LIVE_API_ENABLED|INITIAL_DB|StudentClassLobby|StudentNewspaperWorkspace/);
  assert.match(app,/TeacherFirebaseSetup/);
  assert.match(app,/PersonalNewspapersPanel/);
  assert.match(app,/onClassroomJoin/);
});
test('student and editorial Firebase routes are preserved',()=>{
  const student=readFileSync('src/lib/personalStudent.ts','utf8');
  const editorial=readFileSync('src/lib/personalEditorial.ts','utf8');
  assert.match(student,/firebase\/firestore/);
  assert.match(editorial,/firebase\/firestore/);
  const entry=readFileSync('src/ClassroomEntry.tsx','utf8');
  assert.match(entry,/<App onClassroomJoin=/);
});
test('school lookup remains exclusively routed through NEIS Cloudflare proxy',()=>{
  const source=readFileSync('src/lib/schoolLookupFirebase.ts','utf8');
  assert.match(source,/\/api\/schools/);
  assert.doesNotMatch(source,/requestWePress|\/api\/v1\/student/);
});

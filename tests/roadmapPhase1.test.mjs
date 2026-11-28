import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = file => readFileSync(new URL('../'+file,import.meta.url),'utf8');
test('release version matches source and downloaded guide',()=>{
 const version=JSON.parse(read('package.json')).version;
 assert.equal(read('VERSION').trim(),version);
 assert.ok(read('src/App.tsx').includes('WePress_위프레스_사용설명서_${APP_VERSION}.html'));
 assert.match(read('src/version.ts'), /packageInfo\.version/);
 assert.match(read('src/App.tsx'), /\{APP_VERSION\}/);
 assert.doesNotMatch(read('src/App.tsx'), /v\d+\.\d+\.\d+/);
});
test('role and management areas remain distinct',()=>{
 assert.match(read('src/TeacherClassLobby.tsx'),/교사 · 학급 관리/);
 assert.match(read('src/ClassroomStudentLobby.tsx'),/학생 · 입장 대기실/);
 assert.match(read('src/InvitedStudentEditor.tsx'),/학생 편집장 작업실/);
 assert.match(read('src/PersonalNewspaperReview.tsx'),/<summary>인쇄 및 Drive 보관<\/summary>/);
 assert.match(read('src/PersonalNewspaperReview.tsx'),/<summary>신문사 관리 · 학생 초대 및 편집장<\/summary>/);
});

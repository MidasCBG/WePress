import {test} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import TeacherStorageStatus,{StorageRoles} from '../src/TeacherStorageStatus';
import type {StorageHealth} from '../src/lib/teacherStorage';

function status(health:StorageHealth|'setup'){
  const noop=()=>{};
  return renderToStaticMarkup(<TeacherStorageStatus health={health} project="demo-missing" version={13}
    checked={false} busy={false} retry={noop} inspect={noop} change={noop} openSetup={noop}/>);
}

test('teacher setup separates classroom work from optional file backups',()=>{
  const roles=renderToStaticMarkup(<StorageRoles/>);
  assert.match(roles,/수업용 Firebase.*필수.*기사·사진·설문.*Google Drive 백업.*선택.*PNG.*JSON/);
});
test('invalid Firebase connection offers a retry before mutually exclusive recovery choices',()=>{
  const invalid=status('invalid');
  assert.match(invalid,/demo-missing.*1\. 먼저 연결.*연결 다시 확인.*2\. 계속.*기존 Firebase 다시 연결.*옮겨지지 않습니다.*새 Firebase 만들기/);
  assert.doesNotMatch(invalid,/Firebase 설정 열기|실제 규칙 확인|저장 구조 다시 보기/);
  assert.match(invalid,/<details class=.*이 브라우저에서 연결 해제.*<\/details>/);
  assert.doesNotMatch(invalid,/<details open/);
});
test('offline, partial setup and verified classrooms have distinct next steps',()=>{
  const visible=(health:StorageHealth|'setup')=>status(health).split('<details')[0];
  assert.match(visible('offline'),/인터넷 연결.*연결 다시 확인/);
  assert.doesNotMatch(visible('offline'),/새 Firebase 만들기/);
  assert.match(visible('setup'),/Firebase 설정 이어하기/);
  assert.match(visible('connected'),/실제 규칙 확인.*우리 반 신문사/);
  assert.doesNotMatch(visible('checking'),/<button/);
});

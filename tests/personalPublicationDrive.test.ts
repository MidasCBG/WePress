import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  createEditorialDriveBackup,validateEditorialDriveBackup,PERSONAL_ARCHIVE_FORMAT,
} from '../src/lib/personalPublicationDrive';

const identity={ownerSub:'teacher-google-sub',projectId:'teacher-firebase-id',
  schoolId:'school-100',paperId:'paper-100'};
const snapshot={
  paperId:identity.paperId,title:'우리 학교 소식',status:'EDITING' as const,
  version:3,items:[],slots:[],design:{},articles:[]
};

test('stage 5 creates a same-paper editable archive without Firebase credentials',()=>{
  const backup=createEditorialDriveBackup({...identity,title:'우리 학교 소식',snapshot,
    photos:{},charts:{},imagePositions:{}});
  assert.equal(backup.format,PERSONAL_ARCHIVE_FORMAT);
  assert.equal(backup.paperId,identity.paperId);
  assert.equal(backup.snapshot.version,3);
  assert.ok(!('googleCredential' in backup));
  assert.ok(!('apiKey' in backup));
  assert.equal(validateEditorialDriveBackup(backup,identity).paperId,identity.paperId);
});
test('stage 5 rejects archive belonging to another teacher, project, school or newspaper',()=>{
  const backup=createEditorialDriveBackup({...identity,title:'우리 학교 소식',snapshot,
    photos:{},charts:{},imagePositions:{}});
  for(const key of Object.keys(identity) as Array<keyof typeof identity>){
    assert.throws(()=>validateEditorialDriveBackup(backup,{...identity,[key]:'different'}),
      /다른 교사/);
  }
});
test('stage 5 rejects forged or structurally incomplete layout archives',()=>{
  const backup=createEditorialDriveBackup({...identity,title:'우리 학교 소식',snapshot,
    photos:{},charts:{},imagePositions:{}});
  assert.throws(()=>validateEditorialDriveBackup({...backup,format:'other'},identity));
  assert.throws(()=>validateEditorialDriveBackup({...backup,snapshot:{...snapshot,items:null}},identity));
  assert.throws(()=>validateEditorialDriveBackup({...backup,snapshot:{...snapshot,slots:Array(61).fill(null)}},identity));
});
test('stage 5 rejects an oversized edit archive before uploading',()=>{
  assert.throws(()=>createEditorialDriveBackup({...identity,title:'우리 학교 소식',snapshot,
    photos:{a:'x'.repeat(15_000_000)},charts:{},imagePositions:{}}),/15MB/);
});

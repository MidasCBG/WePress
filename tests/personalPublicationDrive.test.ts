import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  createEditorialDriveBackup,validateEditorialDriveBackup,PERSONAL_ARCHIVE_FORMAT,\n  saveEditorialBackupToDrive,savePublishedImageToDrive,listPersonalDriveArchives,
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

test('stage 5 creates an editable JSON file with app-scoped Drive metadata',async()=>{
  const backup=createEditorialDriveBackup({...identity,title:'우리 학교 소식',snapshot,
    photos:{},charts:{},imagePositions:{}});
  const original=globalThis.fetch;
  let requestedUrl='',requestedBody='';
  globalThis.fetch=(async(input:RequestInfo|URL,init?:RequestInit)=>{
    requestedUrl=String(input);
    requestedBody=await (init?.body as Blob).text();
    return new Response(JSON.stringify({id:'drive-file-1',name:'backup.json'}),{status:200});
  }) as typeof fetch;
  try{
    const saved=await saveEditorialBackupToDrive('private-test-token',backup);
    assert.equal(saved.id,'drive-file-1');
    assert.match(requestedUrl,/uploadType=multipart/);
    assert.match(requestedBody,/wepressPaperId/);
    assert.match(requestedBody,/paper-100/);
    assert.match(requestedBody,/wepress-personal-editorial-v1/);
    assert.doesNotMatch(requestedBody,/private-test-token/);
  }finally{globalThis.fetch=original;}
});
test('stage 5 uses resumable Drive upload for high-resolution published PNG',async()=>{
  const backup=createEditorialDriveBackup({...identity,title:'우리 학교 소식',
    snapshot:{...snapshot,status:'PUBLISHED'},photos:{},charts:{},imagePositions:{}});
  const original=globalThis.fetch;
  const called:string[]=[];
  globalThis.fetch=(async(input:RequestInfo|URL,init?:RequestInit)=>{
    called.push((init?.method||'GET')+' '+String(input));
    if(init?.method==='POST')return new Response(null,{
      status:200,headers:{Location:'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=1'}});
    return new Response(JSON.stringify({id:'published-image'}),{status:200});
  }) as typeof fetch;
  try{
    const img=new Blob([new Uint8Array(5_000_001)],{type:'image/png'});
    const file=await savePublishedImageToDrive('private-test-token',backup,img,'A3');
    assert.equal(file.id,'published-image');
    assert.ok(called[0].includes('uploadType=resumable'));
    assert.ok(called[1].startsWith('PUT https://www.googleapis.com/'));
  }finally{globalThis.fetch=original;}
});
test('stage 5 lists only Drive backups belonging to the selected teacher and paper',async()=>{
  const original=globalThis.fetch;
  const matched={id:'match',name:'same.json',createdTime:'2026-11-28T00:00:00Z',
    appProperties:{wepressOwner:identity.ownerSub,wepressProject:identity.projectId,
      wepressPaperId:identity.paperId}};
  globalThis.fetch=(async()=>new Response(JSON.stringify({files:[
    matched,{...matched,id:'other-paper',appProperties:{...matched.appProperties,wepressPaperId:'another'}},
    {...matched,id:'other-teacher',appProperties:{...matched.appProperties,wepressOwner:'another'}}
  ]}),{status:200})) as typeof fetch;
  try{
    const files=await listPersonalDriveArchives('private-test-token',identity);
    assert.deepEqual(files.map(file=>file.id),['match']);
  }finally{globalThis.fetch=original;}
});

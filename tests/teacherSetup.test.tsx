import {test} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import TeacherStorageStatus,{StorageRoles} from '../src/TeacherStorageStatus';
import type {StorageHealth} from '../src/lib/teacherStorage';
import {FirebaseFirstUse} from '../src/TeacherSetupHelp';
import {FirebaseLinkBlocked,retryFirebaseLink,startTeacherFirebaseSetup} from '../src/lib/firebaseProvisioning';

test('first use and retry both link to the official terms flow without forcing extra signup',()=>{
  const intro=renderToStaticMarkup(<FirebaseFirstUse/>);
  const retry=renderToStaticMarkup(<FirebaseFirstUse project="demo-class"/>);
  assert.match(intro,/별도 회원가입 없이.*바로 1단계.*위프레스에 로그인한 Google 계정/);
  for(const html of [intro,retry]){
    assert.match(html,/https:\/\/console\.firebase\.google\.com\/\?forceCheckTos=true/);
    assert.match(html,/target="_blank" rel="noopener noreferrer"/);
  }
  assert.match(retry,/demo-class.*같은 프로젝트로 다시 시도.*학교 계정/);
});

test('Firebase terms retry checks the Google account and never creates a second Cloud project',async t=>{
  const originalWindow=Object.getOwnPropertyDescriptor(globalThis,'window');
  const originalStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const restore=(key:string,original?:PropertyDescriptor)=>{
    if(original)Object.defineProperty(globalThis,key,original);
    else Reflect.deleteProperty(globalThis,key);
  };
  t.after(()=>{restore('window',originalWindow);restore('localStorage',originalStorage);});
  const args={ownerSub:'demo-owner',projectId:'demo-class',clientId:'mock',displayName:'demo'};
  let signedIn=args.ownerSub,created=0,links=0,stored='';
  const initTokenClient=({callback}:any)=>({requestAccessToken:()=>callback({access_token:'mock-only'})});
  Object.defineProperty(globalThis,'window',{configurable:true,value:{google:{accounts:{oauth2:{initTokenClient}}}}});
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:()=>null,setItem:(_key:string,value:string)=>{stored=value;}
  }});
  t.mock.method(globalThis,'fetch',async (url:string)=>{
    if(url.endsWith('/userinfo'))return Response.json({sub:signedIn});
    if(url.endsWith('/v3/projects')){created++;return Response.json({});}
    if(url.endsWith(':enable'))return Response.json({});
    if(url.endsWith('/projects/demo-class:addFirebase')){
      links++;
      if(links===1)return Response.json({error:{status:'PERMISSION_DENIED'}},{status:403});
      if(links===2)return Response.json({name:'operations/link'});
      return Response.json({});
    }
    if(url.endsWith('/operations/link'))return Response.json({done:true,error:{code:9,message:'Accept Firebase Terms of Service'}});
    if(url.endsWith('/webApps'))return Response.json({name:'operations/register'});
    if(url.endsWith('/operations/register'))return Response.json({done:true,response:{name:'projects/demo-class/webApps/mock'}});
    if(url.endsWith('/config'))return Response.json({projectId:args.projectId,appId:'mock',apiKey:'fixture'});
    throw Error('Unexpected operation '+url);
  });
  const blocked=await startTeacherFirebaseSetup(args).catch(e=>e);
  assert.ok(blocked instanceof FirebaseLinkBlocked);
  const retry=()=>retryFirebaseLink(blocked,args.clientId,args.ownerSub,()=>{});
  signedIn='wrong-owner';
  await assert.rejects(retry,/다릅니다/);
  assert.equal(links,1);
  signedIn=args.ownerSub;
  await assert.rejects(retry,FirebaseLinkBlocked);
  assert.equal(stored,'');
  assert.equal((await retry()).projectId,args.projectId);
  assert.equal(created,1);
  assert.equal(links,3);
  assert.doesNotMatch(stored,/mock-only/);
});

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
  assert.doesNotMatch(invalid,/Firebase 설정 열기|보안 규칙 확인·업데이트|저장 구조 다시 보기/);
  assert.match(invalid,/<details class=.*이 브라우저에서 연결 해제.*<\/details>/);
  assert.doesNotMatch(invalid,/<details open/);
});
test('offline, partial setup and verified classrooms have distinct next steps',()=>{
  const visible=(health:StorageHealth|'setup')=>status(health).split('<details')[0];
  assert.match(visible('offline'),/인터넷 연결.*연결 다시 확인/);
  assert.doesNotMatch(visible('offline'),/새 Firebase 만들기/);
  assert.match(visible('setup'),/Firebase 설정 이어하기/);
  assert.match(visible('connected'),/보안 규칙 확인·업데이트<\/button>.*우리 반 신문사/);
  assert.doesNotMatch(visible('checking'),/<button/);
});

import TeacherSetupHelp from '../src/TeacherSetupHelp';
import YearEndCleanup from '../src/YearEndCleanup';

test('2단계는 익명 자동 정리를 구분하고 학년말 추가 삭제는 모두 선택 해제로 시작한다',()=>{
  assert.match(renderToStaticMarkup(<TeacherSetupHelp step={1}/>),/익명 사용자 자동 정리.*꺼 두세요/);
  const html=renderToStaticMarkup(<YearEndCleanup folder={{id:'test',year:2026,grade:6,classNum:1,label:'1반'}}
    schoolName="시험초" token="" connect={async()=>{throw Error('예기치 않은 연결');}} refresh={async()=>{}} onClose={()=>{}}/>);
  assert.match(html,/시험초.*2026학년도.*6학년 1반/);
  assert.equal(html.match(/type="checkbox"/g)?.length,3);
  assert.doesNotMatch(html,/checked|학급 종료 및 선택 자료 삭제/);
  assert.match(html,/정리 대상 미리 보기/);
});

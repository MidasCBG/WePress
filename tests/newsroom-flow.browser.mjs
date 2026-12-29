import {createServer} from 'vite';
import {chromium} from 'playwright';
import {writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,Timestamp} from 'firebase/firestore';
import {ownerPinnedRules} from '../src/lib/firebaseFirestoreSetup.ts';
const projectId='demo-wepress-flow',owner='teacher-flow';
const endpoint=process.env.FIRESTORE_EMULATOR_HOST;
assert.match(endpoint||'',/^(127\.0\.0\.1|localhost):\d+$/);
const env=await initializeTestEnvironment({projectId,firestore:{rules:ownerPinnedRules(owner)}});
const db=env.authenticatedContext(owner,{firebase:{sign_in_provider:'google.com'}}).firestore();
const paper={id:'news',title:'우리 신문',status:'WRITING',version:1,layoutItems:[]};
const root=['teachers',owner];
await setDoc(doc(db,...root,'newspapers',paper.id),paper);
await setDoc(doc(db,...root,'publicPapers',paper.id),{title:paper.title,status:'WRITING'});
for(const uid of ['editor','reporter'])await setDoc(doc(db,...root,'studentAccess',uid),{active:true,expiresAt:Timestamp.fromMillis(Date.now()+3600000),newspaperId:'news'});
const html='flow-check.html',jsx='flow-check.tsx';
await writeFile(html,'<meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><div id="root"></div><script type=module src="./flow-check.tsx"></script>',{flag:'wx'});
await writeFile(jsx,`
import React from 'react';
import {createRoot} from 'react-dom/client';
import {initializeApp} from 'firebase/app';
import {initializeFirestore,connectFirestoreEmulator} from 'firebase/firestore';
import Student from './src/InvitedStudentNewspaper';
import Teacher from './src/PersonalNewspaperReview';
import './src/style.css';
const uid=location.search.slice(1),teacherUid='teacher-flow',projectId='demo-wepress-flow';
const db=initializeFirestore(initializeApp({projectId}),{experimentalForceLongPolling:true});
connectFirestoreEmulator(db,'127.0.0.1',${Number(endpoint.split(':')[1])},{mockUserToken:{sub:uid,firebase:{sign_in_provider:uid===teacherUid?'google.com':'anonymous'}}});
window.teacher={uid,db,projectId,user:{uid}};
const ctx={uid,db,paperId:'news',link:{teacherUid,projectId}};
createRoot(document.getElementById('root')).render(uid===teacherUid?<Teacher paper={${JSON.stringify(paper)}} session={{userId:uid,googleCredential:'emulator'}} showToast={console.log} onClose={()=>{}}/>:<Student classroomSession={ctx}/>);
`,{flag:'wx'});
const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:5491,strictPort:true},plugins:[{
  name:'teacher-emulator',enforce:'pre',transform(code,id){
    if(!id.endsWith('/src/PersonalNewspaperReview.tsx'))return;
    return code.replaceAll('getFirebaseConnection(session.userId)',"({projectId:'demo-wepress-flow',status:'READY'})")
      .replace('return connectTeacherFirestore(connection,session.googleCredential,session.googleEmail);','return window.teacher;');
  }
}]});
let browser;
const pages=[],errors=[];
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const open=async uid=>{
  const p=await browser.newPage({viewport:{width:1380,height:880}});pages.push(p);
  if(uid==='editor')await p.addInitScript(()=>{
    const schedule=window.setInterval.bind(window);
    window.setInterval=(fn,ms,...args)=>{
      if(ms===180000)window.triggerReminder=fn;
      return schedule(fn,ms,...args);
    };
  });
  p.setDefaultTimeout(12000);p.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  p.on('dialog',d=>d.accept());
  p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,180));});
  await p.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  await p.goto('http://127.0.0.1:5491/'+html+'?'+uid);
  return p;
};
async function submit(p,title){
  await p.getByPlaceholder('기사 제목을 입력하세요').fill(title);
  await p.getByPlaceholder('기사를 짧게 소개하는 부제목').fill('부제');
  const body=p.locator('[data-article-paragraph="0"]');
  await body.fill('오늘의 소식');
  await body.press('Home');await body.press('Shift+ArrowRight');await body.press('Shift+ArrowRight');
  await btn(p,'빨강').click();await btn(p,'굵게').click();
  await p.locator('[data-article-paragraph="0"] span').first().waitFor();
  await btn(p,'기사 제출').click();
}
try{
  await server.listen();
  browser=await chromium.launch({channel:'chrome',headless:true});
  const editor=await open('editor');
  await submit(editor,'기자 첫 기사');
  await btn(editor,'내가 편집장 맡기').click();
  await btn(editor,'편집 시작하기').click();
  await btn(editor,'빈 칸에 넣기').first().click();
  await editor.locator('[data-slot="slot-1"][data-print-fit="safe"]').waitFor();
  await editor.getByText(/이 기기에 임시 저장됨/).waitFor();
  assert.equal(await editor.evaluate(()=>!!window.triggerReminder),false);
  assert.equal(await editor.locator('.wp-save-share[data-remind]').count(),0);
  const view=doc(db,...root,'editorViews','news');
  assert.equal((await getDoc(view)).exists(),false,'local autosave must not share');
  await editor.reload();
  await btn(editor,'편집 시작하기').click();
  await btn(editor,'이전 작업본 복원').click();
  await editor.locator('[data-slot="slot-1"][data-print-fit="safe"]').waitFor();
  const divider=editor.getByRole('separator',{name:'마크 영역 너비'});
  await divider.press('ArrowLeft');
  assert.equal(await divider.getAttribute('aria-valuenow'),'19');
  await editor.getByRole('button',{name:/기자 관리 · 수정 허가/}).click();
  await btn(editor,'저장하고 내 기사 수정').waitFor();
  assert.equal(await editor.getByText('함께 보는 신문 편집 화면').count(),0);
  const reporter=await open('reporter');
  await submit(reporter,'두 번째 원고');
  await editor.getByRole('button',{name:/새 기사 1/}).click();
  await editor.getByText('두 번째 원고',{exact:true}).first().waitFor();
  assert.equal(await divider.getAttribute('aria-valuenow'),'19');
  await btn(editor,'빈 칸에 넣기').first().click();
  await editor.locator('.wp-studio aside:last-child > div').filter({hasText:'두 번째 원고'}).getByRole('button',{name:'기사 직접 수정'}).click();
  await editor.locator('dialog textarea').first().fill('지면 교정본');
  await btn(editor,'지면에 적용').click();
  await btn(editor,'저장 및 공유').click();
  await reporter.locator('.wp-proof-page h2').filter({hasText:'지면 교정본'}).waitFor();
  const span=reporter.locator('.wp-proof-page [data-print-article-id="editor"] span').first();
  assert.equal(await span.textContent(),'오늘');
  assert.equal(await span.evaluate(el=>getComputedStyle(el).color),'rgb(185, 28, 28)');
  const saved=(await getDoc(view)).data();
  await btn(editor,'편집 시작하기').click();
  await btn(editor,'저장 및 공유').click();
  await btn(editor,'선생님께 발간 요청').waitFor();
  assert.deepEqual((await getDoc(view)).data(),saved,'unchanged layout does not create a revision');
  await btn(editor,'편집 시작하기').click();
  await divider.press('ArrowRight');
  await btn(editor,'저장 및 공유').click();
  await btn(editor,'선생님께 발간 요청').waitFor();
  const moved=(await getDoc(view)).data();
  assert.equal(moved.revision,saved.revision+1);
  assert.equal(moved.design.masthead.leftPct,20);
  assert.deepEqual(moved.stories,saved.stories);
  assert.deepEqual(moved.design.edits,saved.design.edits);
  await btn(editor,'선생님께 발간 요청').click();
  await editor.getByText(/발간 요청 완료 · 교사 검토 중/).first().waitFor();
  const teacher=await open(owner);
  await teacher.locator('.wp-proof-page h2').filter({hasText:'지면 교정본'}).waitFor();
  await btn(teacher,'기사 직접 수정').first().click();
  await teacher.locator('dialog textarea').first().fill('선생님 최종본');
  await btn(teacher,'지면에 적용').click();
  await btn(teacher,'최종 저장 · 학생에게 공유').click();
  for(const p of [editor,reporter])await p.locator('.wp-proof-page h2').filter({hasText:'선생님 최종본'}).waitFor();
  assert.equal(await btn(editor,'편집 시작하기').count(),0);
  assert.ok(await btn(teacher,'발간 확정').isDisabled());
  await btn(teacher,'지면 잘림 검사').click();await btn(teacher,'발간 확정').click();
  for(const p of pages)await p.locator('.wp-stamp').waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS V14 Chromium: reporter selection, editor live arrival and correction, locked teacher proof, three seals');
}catch(e){
  for(const p of pages)console.log(p.url(),(await p.locator('body').innerText()).slice(0,1250));
  throw e;
}finally{
  await browser?.close();await server.close();await env.cleanup();
  await Promise.all([html,jsx].map(path=>rm(path)));
}

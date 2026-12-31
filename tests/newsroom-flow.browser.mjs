import {createServer} from 'vite';
import {chromium} from 'playwright';
import {writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,Timestamp,onSnapshot} from 'firebase/firestore';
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
import Thumbnail from './src/PaperThumbnail';
import {readCover} from './src/lib/paperCover';
window.readCover=readCover;
window.showCovers=(paper)=>{
  const div=document.createElement('div');
  document.body.prepend(div);
  createRoot(div).render(<Thumbnail ctx={window.teacher} paper={paper} onOpen={()=>window.openedCover=paper.id}/>);
  window.scrollTo(0,0);
};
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
  p.setDefaultNavigationTimeout(90000);
  await p.goto('http://127.0.0.1:5491/'+html+'?'+uid);
  return p;
};
async function checkDock(p,role){
  const dock=p.locator('.wp-dock:visible').first();
  const settle=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const view=p.viewportSize();
  for(const width of [1024,1280]){
    await p.setViewportSize({width,height:610});
    await dock.evaluate(el=>el.parentElement.scrollIntoView({block:'start'}));
    await settle();
    const first=await dock.boundingBox();
    await p.evaluate(()=>window.scrollBy(0,64));
    await settle();
    const after=await dock.boundingBox();
    assert.ok(Math.abs(first.y-after.y)<1.1&&first.height===after.height,role+' toolbar moved: '+JSON.stringify([first,after]));
    assert.equal(await dock.evaluate(el=>getComputedStyle(el).position),'fixed',role);
    assert.ok(await dock.getByRole('button',{name:'굵게',exact:true}).isVisible());
    console.log('Dock',role,width,first.y,after.y,after.height);
  }
  await p.setViewportSize(view);await settle();
}
async function dragPicture(p,frame,fraction,atText=true){
  await frame.evaluate(el=>el.scrollIntoView({block:'center'}));
  const box=await frame.boundingBox();
  const paragraph=await frame.locator('xpath=ancestor::div[contains(@class,"wp-media-body")]').locator('[data-article-paragraph="0"]').boundingBox();
  await p.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await p.mouse.down();
  await p.mouse.move(paragraph.x+paragraph.width*fraction,atText?paragraph.y+paragraph.height/3:paragraph.y+paragraph.height+6,{steps:8});
  await p.locator('.wp-drop-preview:visible').waitFor();
  await p.mouse.up();
  await p.locator('.wp-drop-preview').waitFor({state:'detached'});
}
async function submit(p,title){
  await p.getByPlaceholder('기사 제목을 입력하세요').fill(title);
  await p.getByPlaceholder('기사를 짧게 소개하는 부제목').fill('부제');
  const body=p.locator('[data-article-paragraph="0"]');
  await body.fill('오늘의 소식');
  await body.press('Home');await body.press('Shift+ArrowRight');await body.press('Shift+ArrowRight');
  await btn(p,'빨강').click();await btn(p,'굵게').click();
  await p.locator('[data-article-paragraph="0"] span').first().waitFor();
  if(p.url().endsWith('?reporter')){
    await checkDock(p,'reporter');
    await p.locator('.wp-attachments summary').click();
    const base64=await p.evaluate(()=>{
      const c=document.createElement('canvas');c.width=280;c.height=145;
      const ctx=c.getContext('2d');ctx.fillStyle='#e8e2ff';ctx.fillRect(0,0,280,145);
      ctx.fillStyle='#374298';ctx.font='bold 28px sans-serif';ctx.fillText('학교 소식',66,80);
      return c.toDataURL().split(',')[1];
    });
    await p.locator('[aria-label="기사 사진"] input[type=file]').first().setInputFiles({name:'school.png',mimeType:'image/png',buffer:Buffer.from(base64,'base64')});
    const frame=p.locator('[aria-label="기사 본문 직접 편집"] .wp-media-frame');
    await frame.scrollIntoViewIfNeeded();
    const grip=frame.locator('.wp-scale-se');
    await grip.waitFor({state:'visible'});
    const previous=Number(await grip.getAttribute('aria-valuenow'));
    const bounds=await grip.boundingBox();
    await p.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
    await p.mouse.down();await p.mouse.move(bounds.x+55,bounds.y+24,{steps:7});await p.mouse.up();
    await p.waitForFunction(old=>{const el=document.querySelector('.wp-media-frame .wp-scale-se');return el&&Number(el.getAttribute('aria-valuenow'))>old;},previous);
    await frame.click();
    const h=frame.getByRole('slider');
    assert.equal(await h.count(),8);
    await h.first().press('Home');
    await frame.locator('output').filter({hasText:'25%'}).waitFor();
    assert.equal(await p.locator('.wp-media-options select').count(),0);
    await btn(p,'어울림').click();
    await p.locator('figure[data-picture="photo"][data-slot="0"] .wp-media-frame.can-resize').waitFor();
    await dragPicture(p,frame,.93);
    await p.locator('figure[data-slot="0"] .wp-media-frame.can-resize').waitFor();
    assert.equal(await frame.evaluate(el=>getComputedStyle(el.parentElement).float),'right');
    await dragPicture(p,frame,.08);
    await p.locator('figure[data-slot="0"] .wp-media-frame.can-resize').waitFor();
    assert.equal(await frame.evaluate(el=>getComputedStyle(el.parentElement).float),'left');
    assert.equal(await body.textContent(),'오늘의 소식');
    await body.click();
    assert.ok(await btn(p,'굵게').isVisible());
  }
  await btn(p,'기사 제출').click();
}
try{
  await server.listen();
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--disable-component-update','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost']});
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
  const head=editor.locator('.wp-proof-page.is-edit .wp-head-right');
  const size=await head.boundingBox();
  assert.ok(Math.abs(size.width-size.height)<size.width*.08);
  const stock=editor.getByLabel('신문 바탕');
  assert.equal(await stock.inputValue(),'#ffffff');
  const sheet=editor.locator('.wp-proof-page.is-edit .wepress-print-sheet');
  assert.equal(await sheet.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 255, 255)');
  await stock.selectOption('#f8f3e8');
  assert.equal(await sheet.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(238, 230, 210)');
  const fields=editor.locator('.wp-head-upload input');
  assert.equal(await fields.count(),2);
  const metrics=await fields.evaluateAll(els=>els.map(el=>[getComputedStyle(el).fontSize,el.offsetHeight,el.offsetWidth]));
  assert.deepEqual(metrics[0],metrics[1]);
  const labels=await editor.locator('.wp-head-upload label,.wp-studio aside:last-child p').evaluateAll(els=>[...new Set(els.map(el=>getComputedStyle(el).fontSize))]);
  assert.deepEqual(labels,['13px']);
  const buttonHeights=await editor.locator('.wp-upload-action,.wp-side-switch button,.wp-studio aside:last-child button').evaluateAll(els=>[...new Set(els.map(el=>el.offsetHeight))]);
  assert.deepEqual(buttonHeights,[36]);
  await btn(editor,'오른쪽 글').click();
  await editor.locator('.wp-head-sides textarea').fill('제12호 · 우리 반');
  assert.equal(await head.textContent(),'제12호 · 우리 반');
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
  assert.equal(await btn(editor,'기사 직접 수정').count(),0);
  const frame=editor.locator('.wp-proof-page.is-edit [data-print-article-id="reporter"] .wp-media-frame');
  await checkDock(editor,'editor');
  const bar=editor.locator('.wp-dock:visible').first();
  const prevHeight=(await bar.boundingBox()).height;
  await frame.click();
  assert.equal((await bar.boundingBox()).height,prevHeight);
  assert.ok(await bar.getByRole('button',{name:'굵게'}).isVisible());
  const handle=frame.locator('.wp-scale-e');
  assert.equal(await handle.getAttribute('aria-valuenow'),'25');
  await handle.waitFor({state:'visible'});
  await handle.press('Shift+ArrowRight');
  assert.equal(await handle.getAttribute('aria-valuenow'),'30');
  assert.equal(await btn(editor,'어울림').getAttribute('aria-pressed'),'true');
  await dragPicture(editor,frame,.92);
  assert.equal(await frame.evaluate(el=>getComputedStyle(el.parentElement).float),'right');
  await btn(editor,'자리 차지').click();
  await dragPicture(editor,frame,.5,false);
  assert.equal(await frame.evaluate(el=>el.parentElement.dataset.slot),'1');
  await btn(editor,'어울림').click();
  await dragPicture(editor,frame,.92);
  await frame.evaluate(el=>el.scrollIntoView({block:'center'}));
  if(process.env.CHECK_SCREEN)await editor.screenshot({path:process.env.CHECK_SCREEN});
  await editor.locator('.wp-proof-page.is-edit [data-print-article-id="reporter"] [data-story-part="title"]').fill('지면 교정본');
  await editor.locator('.wp-proof-page.is-edit [data-print-article-id="reporter"] [data-article-paragraph="0"]').fill('편집장 교정 내용');
  await btn(editor,'저장 및 공유').click();
  await reporter.locator('.wp-proof-page [data-print-article-id="reporter"]').filter({hasText:'편집장 교정 내용'}).waitFor();
  await reporter.locator('.wp-proof-page h2').filter({hasText:'지면 교정본'}).waitFor();
  const span=reporter.locator('.wp-proof-page [data-print-article-id="editor"] span').first();
  assert.equal(await span.textContent(),'오늘');
  assert.equal(await span.evaluate(el=>getComputedStyle(el).color),'rgb(185, 28, 28)');
  const saved=(await getDoc(view)).data();
  assert.equal(saved.design.masthead.rightImage,'text:제12호 · 우리 반');
  assert.equal(saved.design.media.reporter.photo.width,30);
  assert.equal(saved.design.media.reporter.photo.flow,'WRAP');
  assert.equal(saved.design.media.reporter.photo.align,'right');
  assert.equal(saved.design.media.reporter.photo.afterParagraph,0);
  const original=(await getDoc(doc(db,...root,'newspapers',paper.id,'articleMedia','reporter'))).data().items[0];
  assert.equal(original.side,'left');assert.equal(original.afterParagraph,0);
  assert.equal(await reporter.locator('.wp-proof-page .wp-scale').count(),0);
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
  assert.equal(await btn(teacher,'기사 직접 수정').count(),0);
  const teacherImage=teacher.locator('.wp-proof-page.is-edit [data-print-article-id="reporter"] .wp-media-frame');
  await teacherImage.click();
  await btn(teacher,'발간 전 확인').click();
  const printTools=teacher.locator('details').filter({has:teacher.getByText('인쇄 및 저장',{exact:true})});
  const toggle=printTools.locator('summary');
  const isOpen=()=>printTools.evaluate(el=>el.open);
  assert.equal(await teacher.locator('details.wp-fold:not([open])').count(),0);
  const indicator=()=>toggle.evaluate(el=>getComputedStyle(el,'::after').content);
  assert.ok(await isOpen());
  assert.match(await indicator(),/접기/);
  assert.ok(await btn(teacher,'발간 확정').isDisabled());
  await toggle.click();
  assert.ok(!await isOpen());
  assert.match(await indicator(),/펼치기/);
  assert.equal(await teacher.getByLabel('신문 인쇄 및 저장 용지 크기').isVisible(),false);
  await toggle.press('Enter');
  assert.ok(await isOpen());
  assert.ok(await teacher.getByLabel('신문 인쇄 및 저장 용지 크기').isVisible());
  await checkDock(teacher,'teacher-proof');
  await teacherImage.click();
  assert.equal(await teacherImage.getByRole('slider').count(),8);
  assert.equal(await teacherImage.locator('.wp-scale-e').getAttribute('aria-valuenow'),'30');
  await btn(teacher,'자리 차지').click();
  await dragPicture(teacher,teacherImage,.08,false);
  assert.equal(await teacherImage.evaluate(el=>el.parentElement.dataset.slot),'1');
  await teacher.locator('.wp-proof-page.is-edit [data-print-article-id="reporter"] [data-story-part="title"]').fill('선생님 최종본');
  await btn(teacher,'최종 저장 · 학생에게 공유').click();
  for(const p of [editor,reporter])await p.locator('.wp-proof-page h2').filter({hasText:'선생님 최종본'}).waitFor();
  for(const p of [reporter,editor]){
    const fig=p.locator('.wp-proof-page [data-print-article-id="reporter"] figure[data-slot="1"]').first();
    await fig.waitFor();
    assert.equal(await fig.evaluate(el=>getComputedStyle(el).float),'none');
    assert.equal(await fig.locator('.wp-media-frame').evaluate(el=>getComputedStyle(el).marginLeft),'0px');
  }
  assert.equal(await btn(editor,'편집 시작하기').count(),0);
  assert.ok(await btn(teacher,'발간 확정').isDisabled());
  assert.equal(await teacher.locator('.wp-scale:visible,.wp-live-text:visible').count(),0);
  const check=btn(teacher,'지면 잘림 검사'),publish=btn(teacher,'발간 확정');
  const result=teacher.locator('#wp-proof-result');
  for(const width of [1380,390,320]){
    await teacher.setViewportSize({width,height:850});
    const [left,right,below]=await Promise.all([check.boundingBox(),publish.boundingBox(),result.boundingBox()]);
    assert.ok(left.x<right.x&&Math.abs(left.y-right.y)<1&&right.x-left.x-left.width<=10,JSON.stringify({width,left,right}));
    assert.ok(Math.abs(below.x-left.x)<1&&below.y>=left.y+left.height&&below.y-left.y-left.height<=10);
  }
  await teacher.setViewportSize({width:1380,height:880});
  // A deliberate overflowing tile must block publication on the real print DOM.
  const clipping=await teacher.addStyleTag({content:'#wepress-personal-print .wepress-print-tile{height:4px!important}'});
  await check.click();
  await teacher.locator('#wp-proof-result[data-state=failed]').waitFor();
  assert.match(await result.innerText(),/잘릴 수 있습니다/);
  assert.ok(await publish.isDisabled());
  await clipping.evaluate(el=>el.remove());
  await toggle.click();
  await check.click();
  await teacher.locator('#wp-proof-result[data-state=passed]').waitFor();
  assert.ok(await publish.isEnabled());
  assert.ok(!await isOpen(),'keep user choice after proof check');
  await toggle.click();
  await teacher.getByLabel('신문 인쇄 및 저장 용지 크기').selectOption('A3');
  assert.ok(await publish.isDisabled());
  assert.doesNotMatch(await result.innerText(),/잘림 검사 통과/);
  await check.click();
  await teacher.locator('#wp-proof-result[data-state=passed]').waitFor();
  assert.ok(await publish.isEnabled());
  assert.ok(await isOpen());
  if(process.env.CHECK_SCREEN){
    await teacher.evaluate(()=>window.scrollTo(0,0));
    await teacher.screenshot({path:process.env.CHECK_SCREEN.replace('.png','-proof.png')});
  }
  await publish.click();
  for(const p of pages)await p.locator('.wp-stamp').waitFor();
  const ref=doc(db,...root,'paperCovers',paper.id);
  const stored=(await getDoc(ref)).data();
  const issue=(await getDoc(doc(db,...root,'newspapers',paper.id))).data();
  assert.equal(stored.version,issue.version);
  assert.equal(stored.renderer,2);
  assert.equal(issue.design.masthead.background,'#f8f3e8');
  const checkPaper=async uri=>{
    const samples=await teacher.evaluate(async src=>{
      const img=new Image();img.src=src;await img.decode();
      const canvas=document.createElement('canvas');canvas.width=100;canvas.height=140;
      const ctx=canvas.getContext('2d');
      ctx.drawImage(img,0,0,100,140);
      return [[10,9],[14,57],[13,110],[92,134]].map(([x,y])=>Array.from(ctx.getImageData(x,y,1,1).data));
    },uri);
    assert.ok(samples.every(([r,g,b,a])=>r-b>12&&b<235&&a===255),JSON.stringify(samples));
  };
  await checkPaper(stored.image);
  assert.match(stored.image,/^data:image\/jpeg;base64,/);
  assert.ok(stored.image.length<=50*1024);
  const studentDb=env.authenticatedContext('reporter',{firebase:{sign_in_provider:'anonymous'}}).firestore();
  await assert.rejects(getDoc(doc(studentDb,...root,'paperCovers',paper.id)),{code:'permission-denied'});
  assert.equal((await getDoc(doc(db,...root,'publicPapers',paper.id))).get('cover'),undefined);
  const outputs=teacher.locator('.wp-output');
  assert.equal(await outputs.locator('section').count(),3);
  assert.equal(await outputs.getByRole('button').count(),4);
  assert.equal(await teacher.getByLabel('구글 드라이브에 저장할 자료').inputValue(),'both');
  for(const width of [1380,1024,390,320]){
    await teacher.setViewportSize({width,height:850});
    assert.ok(await outputs.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'overflow '+width);
    if(process.env.CHECK_SCREEN)await printTools.screenshot({path:process.env.CHECK_SCREEN.replace('.png','-output'+width+'.png')});
  }
  await teacher.setViewportSize({width:1380,height:880});
  await teacher.getByLabel('신문 인쇄 및 저장 용지 크기').selectOption('A4');
  for(const ext of ['jpg','png','pdf']){
    await teacher.getByLabel('내 컴퓨터에 저장할 파일 형식').selectOption(ext);
    const download=teacher.waitForEvent('download',{timeout:40000});
    await btn(teacher,'내 컴퓨터에 저장').click();
    const file=await download;
    assert.ok(file.suggestedFilename().endsWith('.'+ext));
    assert.equal(await file.failure(),null);
  }
  await teacher.evaluate(p=>window.showCovers(p),issue);
  const cover=teacher.locator('.desk-thumbnail img');
  await cover.waitFor();
  assert.equal(await cover.getAttribute('src'),stored.image);
  await cover.click();
  assert.equal(await teacher.evaluate(()=>window.openedCover),'news');
  if(process.env.CHECK_SCREEN)await cover.screenshot({path:process.env.CHECK_SCREEN.replace('.png','-cover.png')});
  assert.ok(await teacher.evaluate(async p=>await window.readCover({...window.teacher,db:null},p.id,p.version),issue),'browser cache hit');
  // v1.12.0 left an unversioned response in this browser. Bypass that
  // response even though the published paper has the very same version.
  await teacher.evaluate(async()=>{
    const cache=await caches.open('wepress-covers-v1');
    await cache.put((await cache.keys())[0],new Response('data:image/jpeg;base64,/9j/AAAA'));
  });
  assert.equal(await teacher.evaluate(async p=>await window.readCover(window.teacher,p.id,p.version),issue),stored.image);
  await setDoc(doc(db,...root,'newspapers','old'),{...issue,id:'old'});
  const oldRef=doc(db,...root,'paperCovers','old');
  await setDoc(oldRef,{version:issue.version,image:'data:image/jpeg;base64,/9j/AAAA'});
  await teacher.evaluate(p=>window.showCovers({...p,id:'old'}),issue);
  await teacher.locator('.desk-thumbnail img').nth(1).waitFor();
  await new Promise((resolve,reject)=>{
    const stop=onSnapshot(oldRef,snap=>{if(snap.get('renderer')===2){stop();resolve();}},reject);
    setTimeout(()=>{stop();reject(Error('legacy cover not saved'));},7000).unref();
  });
  await checkPaper((await getDoc(oldRef)).get('image'));
  console.log('PASS cover, teacher privacy, cache, cache recovery, old issues and three downloads',stored.image.length);
  assert.deepEqual(errors,[]);
  console.log('PASS V14 Chromium: reporter selection, editor live arrival and correction, locked teacher proof, three seals');
}catch(e){
  if(process.env.CHECK_SCREEN)for(const [i,p] of pages.entries())await p.screenshot({path:process.env.CHECK_SCREEN.replace('.png','-error'+i+'.png')});
  for(const p of pages)console.log(p.url(),(await p.locator('body').innerText()).slice(0,1250));
  throw e;
}finally{
  await browser?.close();await env.cleanup();await Promise.race([server.close(),new Promise(resolve=>setTimeout(resolve,3000))]);
  await Promise.all([html,jsx].map(path=>rm(path)));
}

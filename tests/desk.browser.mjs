import {createServer} from 'vite';
import {chromium} from 'playwright';
import {writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const folder={id:'SCH99-2026-g6-c1',year:2026,grade:6,classNum:1,schoolId:'SCH99',label:'6학년 1반'};
const papers=[{id:'one',title:'1번 신문사',classFolderId:folder.id,schoolId:folder.schoolId,status:'WRITING',code:'3456'},
  {id:'two',title:'2번 신문사',classFolderId:folder.id,schoolId:folder.schoolId,status:'PUBLISHED',code:'6789'}];
papers.reverse();
const html='desk-test.html',jsx='desk-test.tsx';
await writeFile(html,'<meta charset="utf-8"><meta name="viewport" content="width=device-width"><div id="root"></div><script type="module" src="./desk-test.tsx"></script>',{flag:'wx'});
await writeFile(jsx,`
import React from "react";
import {createRoot} from "react-dom/client";
import Panel from './src/PersonalNewspapersPanel';
import './src/style.css';
const session={userId:'demo',googleCredential:'fake',schoolId:'SCH99',grade:6,classNum:1,year:2026,name:'테스트',schoolName:'학교'};
const noop=()=>{};
function Test(){
  const [area,setArea]=React.useState('');
  return <div className="wp-desk"><Panel session={session} reportHealth={noop} showToast={noop} area={area} setArea={setArea}/></div>
}
createRoot(document.getElementById('root')).render(<Test/>);
`,{flag:'wx'});
const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:5482,strictPort:true},plugins:[{
  name:'isolate-teacher-fixtures',enforce:'pre',transform(code,id){
    if(id.endsWith('/src/TeacherClassLobby.tsx')){
      const begin=code.indexOf('  useEffect(()=>{');
      const end=code.indexOf('  // An existing room');
      return code.slice(0,begin)+`
        useEffect(()=>{
          window.mounts=(window.mounts||0)+1;
          window.requests=(waiting,repeated=[])=>setPreRows(waiting.map((uid,i)=>({
            uid,name:(i+1)+'번 학생',status:'WAITING',classNum:1,previous:repeated.includes(uid)?[{uid:'old',name:'2번 학생',classNum:1,status:'LEFT'}]:[]
          })));
          setRosterReady(true);setRegistrationPending(false);
          window.requests([]);
        },[]);
      `+code.slice(end);
    }
    if(id.endsWith('/src/PersonalNewspaperReview.tsx')){
      const start=code.indexOf('  useEffect(()=>{void refresh();},[refresh]);');
      const end=code.indexOf('  const applyStudentDesign=');
      return code.slice(0,start)+`
        const [incoming,setIncoming]=useState(null);
        const [mediaReady,setMediaReady]=useState(true);
        const [retryStream,setRetryStream]=useState(0);
        useEffect(()=>{
          const design=defaultDesign('모둠 신문');
          setData({id:paper.id,title:paper.title,version:1,design,status:paper.status,items:[],slots:[],
            articles:[{id:'story',title:'교정 검사',subtitle:'',authorUid:'student',content:'원문',submitted:true}]});
          setDesign(design);
        },[]);
      `+code.slice(end);
    }
    if(!id.endsWith('/src/PersonalNewspapersPanel.tsx'))return;
    return code
      .replaceAll('getFirebaseConnection(session.userId)',"({projectId:'demo',status:'READY'})")
      .replace('return connectTeacherFirestore(connection,session.googleCredential,session.googleEmail);','return {};')
      .replaceAll('listPersonalNewspapers(ctx)',JSON.stringify(papers))
      .replaceAll('listClassFolders(ctx)',JSON.stringify([folder]));
  }
}]});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage();
  page.setDefaultTimeout(8500);
  const errors=[];page.on('pageerror',err=>{errors.push(err.message);console.error(err.message);});
  page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,240));});
  await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  await page.goto('http://127.0.0.1:5482/'+html);
  const nav=page.locator('.wp-desk-nav button');
  await page.locator('.desk-table').waitFor();
  await page.waitForFunction(()=>!!window.requests);
  await page.getByText('원고 검토·발간',{exact:true}).click();
  await page.getByText('수정 요청',{exact:true}).click();
  await page.locator('textarea:visible').fill('편집 중');
  await page.evaluate(()=>window.requests(['student']));
  await page.locator('.desk-step.pending .desk-badge').waitFor();
  assert.equal(await page.locator('textarea:visible').isVisible(),true);
  await page.locator('.desk-notice .desk-primary').click();
  await page.getByText('1번 학생',{exact:true}).waitFor();
  await page.getByText('작업으로 돌아가기 →').click();
  assert.equal(await page.locator('textarea:visible').inputValue(),'편집 중');
  await page.evaluate(()=>window.requests(['student','new'],['new']));
  await page.locator('.desk-step.urgent').waitFor();
  await page.waitForTimeout(5250);
  assert.equal(await page.locator('.desk-notice,.desk-pulse').count(),0);
  assert.equal(await page.locator('.desk-badge').innerText(),'2');
  await page.evaluate(()=>window.requests([]));
  await page.locator('.desk-badge').waitFor({state:'detached'});
  await page.locator('.desk-review').getByText('취소',{exact:true}).click();
  await page.locator('.desk-choices').getByText('지면 편집',{exact:true}).click();
  await page.getByText('디자인 도구',{exact:true}).waitFor();
  await page.locator('.desk-choices').getByText('발간 전 확인',{exact:true}).click();
  await page.getByText('지면 잘림 검사',{exact:true}).waitFor();
  await page.getByText('← 신문사 목록으로',{exact:true}).click();
  await page.locator('.desk-table').waitFor();
  await nav.nth(0).click();
  assert.deepEqual(await page.locator('.desk-codes strong').allTextContents(),['1번 신문사','2번 신문사']);
  const cancel=page.waitForEvent('dialog').then(async dialog=>{
    assert.match(dialog.message(),/1번 신문사.*삭제/);
    assert.match(dialog.message(),/학급 승인/);
    await dialog.dismiss();
  });
  await page.getByRole('button',{name:'1번 신문사 삭제'}).click();
  await cancel;
  assert.equal(await page.locator('.desk-codes strong').count(),2);
  for(const width of [1366,390]){
    await page.setViewportSize({width,height:768});
    for(const i of [0,1,2,3,4]){
      await nav.nth(i).click();
      await page.waitForTimeout(120);
      const w=await page.evaluate(()=>document.documentElement.scrollWidth);
      assert.ok(w<=width+1,'horizontal overflow '+i+' '+w+'/'+width);
    }
  }
  assert.equal(await page.evaluate(()=>window.mounts),1);
  assert.deepEqual(errors,[]);
  console.log('Desktop/mobile navigation, editor persistence, alerts, expiry and single lobby mount passed.');
}finally{
  await browser?.close();await server.close();
  await Promise.all([html,jsx].map(f=>rm(f)));
}

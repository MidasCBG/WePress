// Run the real entry UI. External services are disabled and only the Firebase boundary is simulated.
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium} from 'playwright';
const origin='http://127.0.0.1:18369';
const server=await createServer({base:'/',server:{host:'127.0.0.1',port:18369,strictPort:true},plugins:[{
 name:'mock-classroom',enforce:'pre',transform(code,id){
   if(!id.endsWith('/src/ClassroomStudentLobby.tsx'))return;
   return code.slice(0,code.indexOf('import {getDocFromServer'))+`
const getAuth=()=>({authStateReady:async()=>{},currentUser:{uid:'uid123456',isAnonymous:true}});
const preLobbyStudentApp=()=>null;
const room={teacherName:'테스트',scope:'CLASS',ownerUid:'owner',route:{projectId:'one',teacherUid:'teacher'}};
const enterYearClass=async()=>{},selectTeacherRoom=async()=>{},attachRoomPersonalUid=async()=>{};
const watchTeacherRooms=(_,send)=>{send([room]);return ()=>{}};
const watchOwnRoomStudent=(id,r,send)=>{send({...id,status:location.search.includes('waiting')?'WAITING':'APPROVED',personalUid:'personal'});return ()=>{}};
const joinSchoolClass=async(route,name)=>({route,name,uid:'personal'});
const studentLobbyRef=s=>s,studentAccessRef=()=>null;
const onSnapshot=(s,options,handler)=>{const send=typeof options==='function'?options:handler;send({metadata:{fromCache:false,hasPendingWrites:false},exists:()=>true,data:()=>s?{name:s.name,status:'APPROVED'}:{active:true,newspaperId:'current'}});return ()=>{}};
const resumeCurrentPaper=async()=>location.search.includes('finished')?{paperId:'',notice:'이전 신문이 끝났어요.'}:{paperId:'current',notice:''};
const classroomStudentContext=()=>null;
const InvitedStudentNewspaper=()=> <p>현재 작업 지면</p>;
`+code.slice(code.indexOf('const roomKey='));
 }
}]});
let browser;
try{
 await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true});
 for(const state of ['entry','current','finished','waiting']){
   const page=await browser.newPage({viewport:{width:390,height:820}});
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   page.setDefaultTimeout(16000);
   await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
   await page.goto(origin+'/tests/fixtures/student-entry.html?'+state,{timeout:60000});
   const shown=t=>page.getByText(t,{exact:false}).first().waitFor();
   try{
     if(state==='entry'){
       await page.getByText('학생으로 시작',{exact:true}).click();
       await page.getByRole('combobox').first().fill('테스트');
       await page.getByText('테스트초등학교',{exact:true}).first().click();
       await page.locator('select').nth(0).selectOption('6');
       await page.locator('select').nth(1).selectOption('3');
       await page.getByLabel('학생 번호').fill('01');
       await page.getByLabel('학생 이름').fill('김학생');
       await shown('최대 7일간');
       await page.getByText('우리 반 입장하기',{exact:true}).click();
       await shown('1번 김학생');
     }else if(state==='current'){
       await shown('현재 작업 지면');
       await page.getByText('← 선생님 대기실로').click();
       await page.getByText('내 신문 이어서 만들기').click();
       await shown('현재 작업 지면');
     }else if(state==='finished'){
       await shown('이전 신문이 끝났어요');
       await shown('30일간');
       assert.equal(await page.getByText('현재 작업 지면').count(),0);
     }else{
       await shown('기기 표시 · 23456');
       assert.equal(await page.getByText('현재 작업 지면').count(),0);
     }
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
     assert.deepEqual(errors,[]);
     console.log('PASS',state);
   }catch(e){console.log(errors,(await page.locator('body').innerText()).slice(-340));throw e;}
   await page.close();
 }
 }catch(e){console.log(String(e).slice(0,490));process.exitCode=1;}
 finally{await browser?.close();await server.close();}

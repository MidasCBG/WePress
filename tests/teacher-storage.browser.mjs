// Exercise the real teacher screens with only the Google/Firebase boundary simulated.
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium} from 'playwright';
const mocks={
  'firebaseProvisioning.ts':{
    startTeacherFirebaseSetup:'return fixture(args)',
    connectExistingTeacherFirebase:'return fixture(args)'
  },
  'firebaseFirestoreSetup.ts':{
    verifyPersonalGoogleAuthProvider:'return',
    preparePersonalFirestore:"if(window.scenario){if(!args.rulesOnly)throw Error('unexpected setup');window.applies=(window.applies||0)+1;args.onProgress('저장 확인')}return {}",
    inspectPersonalFirestoreRules:"window.checks=(window.checks||0)+1;if(window.scenario==='fail'&&window.checks===1)throw Error('창을 닫았습니다.');return window.scenario==='custom'?{status:'custom',version:null}:window.scenario==='old'?{status:'outdated',version:13}:{status:'current',version:14}"
  },
  'personalFirestore.ts':{
    connectTeacherFirestore:"if(connection.projectId==='demo-old'&&location.search.includes('deleted'))throw Error('auth/api-key-not-valid.-please-pass-a-valid-api-key.');if(location.search.includes('offline'))throw Error('unavailable');return {}",
    listClassFolders:'return []',
    listPersonalNewspapers:'return []'
  }
};
const server=await createServer({base:'/',server:{host:'127.0.0.1',port:18367,strictPort:true},
  plugins:[{name:'fixture-boundaries',enforce:'pre',transform(code,id){
    const name=id.split('/').pop(), replacements=mocks[name];
    if(!replacements)return;
    for(const [fn,body] of Object.entries(replacements)){
      const start=code.indexOf('export async function '+fn+'(');
      const end=start+code.slice(start).search(/\n\}(?=\r?\n|$)/);
      assert.ok(start>=0&&end>start,fn);
      const arg=fn==='connectTeacherFirestore'?'connection':'args';
      code=code.slice(0,start)+'export async function '+fn+'('+arg+'){'+body+'}'+code.slice(end+2);
    }
    if(name==='firebaseProvisioning.ts')code+='\nfunction fixture({ownerSub,projectId}){const item={ownerSub,projectId,appId:"fixture",apiKey:"fixture",authDomain:"demo.invalid",createdAt:"2",status:"SETUP_REQUIRED"};saveFirebaseConnection(item);return item;}';
    return code;
  }}]});
let browser,page;
try{
  await server.listen();
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true});
  const errors=[];
  if(process.argv.includes('--rules')){
    for(const state of ['old','unknown','fail','custom','verified']){
      page=await browser.newPage({viewport:{width:state==='old'?390:1280,height:800}});
      page.setDefaultTimeout(16000);
      page.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,200))});
      await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:18367/')?r.continue():r.abort());
      await page.addInitScript(state=>{
        window.scenario=state;
        if(state==='old'||state==='verified')localStorage.setItem('wepress:personal-rules-checked:v'+(state==='old'?13:14)+':teacher:demo-old','verified');
      },state);
      await page.goto('http://127.0.0.1:18367/tests/fixtures/teacher-storage.html?state='+state);
      const banner=page.locator('.wp-rule-banner');
      const dialog=page.locator('.wp-rule-dialog');
      const open=()=>banner.getByRole('button',{name:'업데이트 안내',exact:true}).click();
      const click=name=>dialog.getByRole('button',{name,exact:true}).click();
      const calls=()=>page.evaluate(()=>[window.checks||0,window.applies||0]);
      if(state==='verified'){
        await page.getByText('✓ Firebase 연결됨',{exact:true}).first().waitFor();
        assert.equal(await banner.count(),0);
        assert.deepEqual(await calls(),[0,0]);
        await page.getByText('✓ Firebase 연결됨',{exact:true}).click();
        await page.getByRole('button',{name:'보안 규칙 확인·업데이트',exact:true}).click();
        await click('나중에');
        assert.equal(await banner.count(),0);
        assert.deepEqual(await calls(),[0,0]);
      }else{
        await banner.waitFor();
        if(state==='old')assert.match(await banner.innerText(),/V13/);
        await open();
        await dialog.waitFor();
        assert.match(await dialog.innerText(),/신문사 배정과 승인/);
        assert.match(await dialog.innerText(),/기사·사진·설문·편집 지면/);
        assert.ok(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1&&d.getBoundingClientRect().right<=innerWidth));
        await click('나중에');await open();
        assert.deepEqual(await calls(),[0,0]);
        await click('실제 규칙 확인');
        if(state==='fail')await click('실제 규칙 다시 확인');
        if(state==='custom'){
          await dialog.getByText('기존 규칙을 덮어쓰지 않았습니다.').waitFor();
          assert.equal(await dialog.getByRole('button',{name:'V14 보안 규칙 적용'}).count(),0);
          await click('나중에');await banner.getByText('대처 방법 보기').waitFor();
          assert.deepEqual(await calls(),[1,0]);
        }else{
          if(state==='old'){
            await dialog.getByText('현재 V13 → V14 적용 필요').waitFor();
            assert.deepEqual(await calls(),[1,0]);
            await click('V14 보안 규칙 적용');
          }
          await click('제작실로 돌아가기');
          await banner.waitFor({state:'detached'});
          assert.deepEqual(await calls(),[state==='fail'?2:1,state==='old'?1:0]);
          assert.equal(await page.evaluate(()=>localStorage.getItem('wepress:personal-rules-checked:v14:teacher:demo-old')),'verified');
        }
      }
      console.log('PASS rules guide',state);
      await page.close();
    }
  }else for(const state of ['first','deleted','offline','ok']){
    page=await browser.newPage({viewport:{width:state==='deleted'?390:1200,height:800}});
    await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:18367/')?r.continue():r.abort());
    page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,120));});
    page.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,170))});
    page.setDefaultTimeout(9000);page.setDefaultNavigationTimeout(35000);
    const button=name=>page.getByRole('button',{name,exact:true});
    const shown=text=>page.getByText(text,{exact:false}).first().waitFor({state:'visible'});
    const hidden=async text=>assert.equal(await page.getByText(text,{exact:false}).count(),0,text);
    await page.goto('http://127.0.0.1:18367/tests/fixtures/teacher-storage.html'+(state==='first'?'':'?state='+state));
    const setup=page.getByRole('region',{name:'수업 준비'});
    if(state!=='ok'){
      await shown('수업용 Firebase');await shown('Google Drive 백업');
      await shown('필수');await shown('선택');
    }
    if(state==='first'){
      assert.equal(await setup.getByRole('button').count(),1);
      await shown('4. 학급과 신문사 준비');
      await button('Firebase 설정 시작하기').click();
      await shown('왜 처음에 설정하나요?');
      await button('확인하고 설정 시작하기 →').click();
      page.on('dialog',d=>d.accept());
      await page.getByRole('dialog').getByRole('button',{name:'새 Firebase 만들기',exact:true}).click();
      await shown('선생님과 학생 로그인 설정');
      assert.equal(await button('다음 단계 →').isDisabled(),true);
      await button('Google·익명 로그인 설정 확인').click();
      await button('다음 단계 →').click();
      await button('저장 공간 준비 및 연결 확인').click();
      await button('확인 완료 · 다음 →').click();
      await button('설정 마치기 ✓').click();
      await shown('수업용 Firebase 연결됨');
      await shown('우리 반 신문사(모둠)');
    }else if(state==='deleted'){
      await shown('프로젝트가 삭제되었거나');
      await shown('1. 먼저 연결을 다시 확인하세요');
      await shown('2. 계속 열리지 않으면');
      await hidden('Firebase 설정 열기');await hidden('저장 구조 다시 보기');
      assert.equal(await button('이 브라우저에서 연결 해제').isVisible(),false);
      await button('연결 다시 확인').click();
      await shown('프로젝트가 삭제되었거나');
      await hidden('수업용 Firebase 연결됨');await hidden('실제 규칙 확인');await hidden('우리 반 신문사(모둠)');
      await hidden('auth/api-key');await hidden('Firebase 사용량 및 잔여 한도');
      page.once('dialog',d=>d.dismiss());
      await button('새 Firebase 만들기').click();
      await shown('demo-old');
      page.on('dialog',d=>d.accept());
      await button('기존 Firebase 다시 연결').click();
      const id=page.locator('#wepress-firebase-project-id');
      assert.equal(await id.inputValue(),'demo-old');
      await id.fill('demo-recovered');
      await button('기존 Firebase 연결').click();
      await shown('선생님과 학생 로그인 설정');
      await button('설정 창 닫기').click();
      await shown('demo-recovered');await button('Firebase 설정 이어하기').waitFor();
      await page.getByText('Firebase 변경·연결 해제',{exact:true}).click();
      await button('새 Firebase 만들기').click();
      assert.match(await id.inputValue(),/^wepress-/);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    }else if(state==='offline'){
      await shown('인터넷 연결을 확인');
      await button('연결 다시 확인').click();
      await shown('인터넷 연결을 확인');
      await hidden('수업용 Firebase 연결됨');
    }else{
      await button('업데이트 안내').click();
      await shown('확인 기록이 없습니다');
      await button('실제 규칙 확인').click();
      await shown('최신 규칙 V14 확인이 완료');
      await button('제작실로 돌아가기').click();
      await hidden('업데이트 안내');
      await page.getByText('Firebase 변경·연결 해제',{exact:true}).click();
      page.once('dialog',d=>d.accept());
      await button('이 브라우저에서 연결 해제').click();
      await button('Firebase 설정 시작하기').waitFor();
      await hidden('우리 반 신문사(모둠)');
    }
    console.log('PASS',state);
    await page.close();
  }
  assert.deepEqual(errors,[]);
} catch(e){
  if(page&&!page.isClosed())console.log((await page.locator('body').innerText({timeout:1200}).catch(()=>'' )).slice(-540));
  throw e;
} finally {await browser?.close();await server.close();}

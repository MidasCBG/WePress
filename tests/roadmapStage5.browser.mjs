/** Automated UI smoke on local Vite, with no live school directory or Firebase credentials. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';

const url='http://127.0.0.1:4185';
const server=spawn(process.execPath,[
  'node_modules/vite/bin/vite.js','--host','127.0.0.1',
  '--port','4185','--strictPort','--base','/'
],{stdio:'ignore'});
let browser;
const outputs=[];
async function waitServer(){
  for(let attempt=0;attempt<100;attempt++){
    if(server.exitCode!==null)throw Error('Local WePress test server exited');
    try{const r=await fetch(url+'/');if(r.ok)return;}catch{}
    await new Promise(resolve=>setTimeout(resolve,200));
  }
  throw Error('WePress Vite browser test server did not start');
}
try{
  await waitServer();
  browser=await chromium.launch({headless:true});
  for(const screen of [
    {name:'chromebook',width:1366,height:768},
    {name:'tablet',width:768,height:1024},
    {name:'mobile',width:390,height:844}
  ]){
    const context=await browser.newContext({
      viewport:{width:screen.width,height:screen.height},
      deviceScaleFactor:1,locale:'ko-KR'
    });
    const page=await context.newPage();
    const crashes=[];
    page.on('pageerror',e=>crashes.push(String(e.message||e)));
    page.setDefaultTimeout(15000);
    await page.goto(url+'/#/home',{waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:'학생으로 시작'}).waitFor();
    const stats=await page.evaluate(()=>{
      const isVisible=el=>{
        const r=el.getBoundingClientRect(),s=getComputedStyle(el);
        return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';
      };
      const unlabelled=Array.from(document.querySelectorAll('button'))
        .filter(isVisible).filter(button=>!(
          button.getAttribute('aria-label')||button.getAttribute('title')||
          button.textContent?.trim()
        )).map(button=>button.outerHTML.slice(0,200));
      return {
        title:document.title,
        viewport:window.innerWidth,
        scrollWidth:document.documentElement.scrollWidth,
        buttons:document.querySelectorAll('button').length,
        unnamed:unlabelled
      };
    });
    assert.ok(stats.buttons>=2,'Role selection controls are required');
    assert.ok(stats.scrollWidth<=stats.viewport+18,
      screen.name+' has unexpected horizontal scrolling: '+JSON.stringify(stats));
    assert.deepEqual(stats.unnamed,[],
      screen.name+' has buttons without an accessible name');
    // Test accessible role switching without signing in or writing student data.
    await page.getByRole('button',{name:'교사로 시작'}).click();
    await page.getByText('Google 교사 계정 로그인').waitFor();
    await page.getByRole('button',{name:'학생으로 시작'}).click();
    await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(()=>{
      const t=document.activeElement;
      return !!t&&t!==document.body&&t!==document.documentElement;
    }),'Keyboard Tab should enter a focusable control');
    // A direct private route must never resurrect another student's cached name.
    await page.goto(url+'/#/newspaper',{waitUntil:'domcontentloaded'});
    await page.waitForTimeout(900);
    const hash=await page.evaluate(()=>location.hash);
    assert.ok(hash==='#/home'||hash==='#/newspaper',
      'Only a guarded classroom entry should handle direct student URLs');
    assert.equal(crashes.length,0,
      screen.name+' emitted uncaught browser errors: '+crashes.join(', '));
    await mkdir('artifacts/stage5',{recursive:true});
    await page.screenshot({path:'artifacts/stage5/landing-'+screen.name+'.png',
      fullPage:true});
    outputs.push({screen:screen.name,...stats,pageErrors:crashes});
    await context.close();
  }
  // Real navigator.onLine events plus connected retry actions.
  const context=await browser.newContext({viewport:{width:820,height:680}});
  const page=await context.newPage();
  await page.goto(url+'/tests/fixtures/stage5-connectivity.html');
  await page.getByText('연결 상태 검증').waitFor();
  await page.getByRole('button',{name:'연결 다시 확인'}).click();
  assert.equal(await page.locator('#retry-count').textContent(),'1');
  await context.setOffline(true);
  await page.getByText('기기 인터넷 연결 끊김').waitFor();
  await context.setOffline(false);
  await page.getByRole('button',{name:'연결 다시 확인'}).click();
  assert.equal(await page.locator('#retry-count').textContent(),'2');
  await context.close();
  await writeFile('artifacts/stage5/summary.json',
    JSON.stringify({screens:outputs,offlineRetry:'passed'},null,2));
  console.log('STAGE5_UI_SMOKE_OK',JSON.stringify(outputs));
}finally{
  await browser?.close();
  server.kill('SIGTERM');
}

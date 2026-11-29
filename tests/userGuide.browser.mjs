/** Independent, stable guide-window browser QA. No Firebase credentials needed. */
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';

const origin='http://127.0.0.1:4186';
const server=spawn(process.execPath,[
  'node_modules/vite/bin/vite.js','--host','127.0.0.1',
  '--port','4186','--strictPort','--base','/'
],{stdio:'ignore'});
let browser;
async function waitForServer(){
  for(let attempt=0;attempt<90;attempt++){
    if(server.exitCode!==null)throw Error('Local Vite server exited');
    try{if((await fetch(origin+'/')).ok)return;}catch{}
    await new Promise(resolve=>setTimeout(resolve,200));
  }
  throw Error('Vite server did not start');
}
try{
  await waitForServer();
  browser=await chromium.launch({headless:true});
  const context=await browser.newContext({viewport:{width:1280,height:820},locale:'ko-KR'});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/#/home');
  const help=page.getByRole('button',{name:'사용법 도움말 열기'});
  await help.click();
  await page.getByRole('dialog',{name:'WePress 사용법 도움말'}).waitFor();
  await page.getByText('처음 사용하나요? 이렇게 시작하면 됩니다.').waitFor();
  assert.equal(await page.getByText('이용 전 확인:').count(),0);
  // Simulate opening a second window without losing the original workspace.
  const [popup]=await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('button',{name:'사용법을 새 창에서 열기'}).click()
  ]);
  await popup.waitForLoadState('domcontentloaded');
  assert.equal(new URL(popup.url()).searchParams.get('guide'),'1');
  await popup.getByRole('heading',{name:'WePress 쉬운 사용법'}).waitFor();
  for(const text of ['선생님은 이렇게 시작','선생님','학생','내 저장 공간','교사 승인']){
    assert.ok((await popup.getByText(text,{exact:false}).count())>0,
      'Missing standalone guide content: '+text);
  }
  assert.equal(await popup.getByRole('button',{name:'인쇄·PDF'}).count(),1);
  assert.equal(await popup.getByRole('button',{name:'설명서 저장'}).count(),1);
  await popup.reload();
  await popup.getByRole('heading',{name:'WePress 쉬운 사용법'}).waitFor();
  assert.equal(await page.getByRole('dialog',{name:'WePress 사용법 도움말'}).count(),1,
    'Opening separate guide should not navigate the original WePress page');
  await mkdir('artifacts/help',{recursive:true});
  await popup.screenshot({path:'artifacts/help/standalone-desktop.png',fullPage:true});

  // Mobile: button is icon-only but must remain accessible, guide must not
  // overflow horizontally at 390px.
  const mobile=await browser.newContext({viewport:{width:390,height:844},locale:'ko-KR'});
  const compact=await mobile.newPage();
  await compact.goto(origin+'/?guide=1');
  await compact.getByRole('heading',{name:'WePress 쉬운 사용법'}).waitFor();
  const measure=await compact.evaluate(()=>({
    viewport:innerWidth,content:document.documentElement.scrollWidth,
    cards:document.querySelectorAll('main section').length
  }));
  assert.ok(measure.content<=measure.viewport+18,
    'Standalone guide has mobile horizontal overflow '+JSON.stringify(measure));
  assert.ok(measure.cards>=5);
  await compact.screenshot({path:'artifacts/help/standalone-mobile.png',fullPage:true});
  assert.deepEqual(errors,[],'Browser JS errors in help modal / guide window');
  await writeFile('artifacts/help/summary.json',JSON.stringify({
    popupUrl:popup.url(),standaloneReload:true,
    mainModalKeptOpen:true,mobile:measure,errors
  },null,2));
  console.log('WEPRESS_HELP_WINDOW_OK',JSON.stringify(measure));
}finally{
  await browser?.close();
  server.kill('SIGTERM');
}

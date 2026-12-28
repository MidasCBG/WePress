import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
const server=await createServer({base:'/',server:{host:'127.0.0.1',port:18365,strictPort:true}});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true});
  const p=await browser.newPage({viewport:{width:1280,height:980}});
  const errors=[];
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,180));});
  p.setDefaultTimeout(8000);
  await p.goto('http://127.0.0.1:18365/tests/fixtures/newsroom-fit.html');
  const button=name=>p.getByRole('button',{name,exact:true}).click();
  const check=async(state,n=1)=>{
    const tile=p.locator('[data-slot="slot-'+n+'"][data-print-fit="'+state+'"]');
    await tile.waitFor();console.log(n,state);
    if(state==='safe'||state==='overflow')assert.equal(await tile.evaluate(t=>getComputedStyle(t).borderColor),
      state==='safe'?'rgb(4, 120, 87)':'rgb(190, 18, 60)');
  };
  await check('safe');
  assert.equal(await p.locator('[data-slot="slot-3"]').getAttribute('data-print-fit'),null);
  await button('대기');await check('checking');await button('연결');await check('safe');
  const input=p.getByLabel('원고',{exact:true});
  await input.fill('한'.repeat(99996)+'\n끝문장');
  await check('overflow');await check('safe',2);
  await button('원문 전체 보기');
  assert.ok((await p.locator('dialog').innerText()).includes('끝문장'));
  assert.ok(await p.locator('dialog img').evaluateAll(imgs=>imgs.length===4&&imgs.every(i=>i.complete&&i.naturalWidth>0)));
  await p.keyboard.press('Escape');
  await p.locator('dialog').waitFor({state:'detached'});
  await input.fill('짧은 글');await check('safe');
  await button('사진');await check('overflow');
  await button('축소');await check('overflow');
  const sliders=p.locator('fieldset input[type="range"]');
  assert.equal(await sliders.count(),4);
  for(const slider of await sliders.all())await slider.press('Home');
  await check('safe');
  const first=sliders.first();
  assert.ok((await first.boundingBox()).width>100);
  await first.press('End');assert.equal(await first.inputValue(),'100');
  await first.press('Home');assert.equal(await first.inputValue(),'25');
  await check('safe');await button('오류');await check('error');await check('safe',2);
  assert.deepEqual(errors,[]);
  console.log('PASS fit, empty, loading, long text, reader, 4 visuals, zoom, resize and image error');
}catch(e){
  console.error(String(e).slice(0,600));
  for(const p of browser?.contexts()[0]?.pages()||[])console.log((await p.locator('body').innerText()).slice(-340));
  throw e;
}finally{await browser?.close();await Promise.race([server.close(),new Promise(resolve=>setTimeout(resolve,2000))]);}

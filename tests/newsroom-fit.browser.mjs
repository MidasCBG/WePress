import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
const server=await createServer({base:'/',server:{host:'127.0.0.1',port:18365,strictPort:true}});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--disable-background-networking','--disable-component-update','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost']});
  const p=await browser.newPage({viewport:{width:1280,height:980}});
  const errors=[];
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,180));});
  p.setDefaultTimeout(8000);
  await p.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  p.setDefaultNavigationTimeout(90000);
  await p.goto('http://127.0.0.1:18365/tests/fixtures/newsroom-fit.html');
  const button=name=>p.getByRole('button',{name,exact:true}).click();
  const check=async(state,n=1)=>{
    const tile=p.locator('[data-slot="slot-'+n+'"][data-print-fit="'+state+'"]');
    await tile.waitFor();console.log(n,state);
    if(state==='safe'||state==='overflow')assert.equal(await tile.evaluate(t=>getComputedStyle(t).borderColor),
      state==='safe'?'rgb(4, 120, 87)':'rgb(190, 18, 60)');
  };
  if(process.env.CHECK_SCREEN)await p.screenshot({path:process.env.CHECK_SCREEN});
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
  const tile=p.locator('.wp-proof-page.is-edit [data-print-article-id="one"]');
  const frames=tile.locator('.wp-media-frame');
  assert.equal(await frames.count(),4);
  assert.equal(await p.locator('fieldset input[type=range]').count(),0);
  for(const f of await frames.all()){
    await f.click();
    const handles=f.getByRole('slider');
    assert.equal(await handles.count(),8);
    await handles.first().press('Home');
    assert.equal(await handles.first().getAttribute('aria-valuenow'),'25');
  }
  await check('safe');
  await p.getByLabel('신문 지면 확대 비율').selectOption('100');
  for(const i of [0,2]){
    const f=frames.nth(i);
    await f.click();
    const handle=f.locator(i===0?'.wp-scale-e':'.wp-scale-se');
    await handle.scrollIntoViewIfNeeded();
    const rect=await handle.boundingBox();
    await p.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);
    await p.mouse.down();await p.mouse.move(rect.x+32,rect.y+16,{steps:6});await p.mouse.up();
    assert.ok(Number(await handle.getAttribute('aria-valuenow'))>25,'drag to enlarge '+i);
    await handle.press('End');assert.equal(await handle.getAttribute('aria-valuenow'),'100');
    await handle.press('Home');assert.equal(await handle.getAttribute('aria-valuenow'),'25');
  }
  // Exercise every direction with a real pointer on both a photo and a survey graph.
  for(const i of [0,2]){
    const f=frames.nth(i);
    await f.click();
    for(const [name,x,y] of [['se',1,1],['s',0,1],['sw',-1,1],['w',-1,0],['nw',-1,-1],['n',0,-1],['ne',1,-1],['e',1,0]]){
      const h=f.locator('.wp-scale-'+name);
      await h.scrollIntoViewIfNeeded();
      const rect=await h.boundingBox();
      const cx=rect.x+rect.width/2,cy=rect.y+rect.height/2;
      await p.mouse.move(cx,cy);await p.mouse.down();
      await p.mouse.move(cx+12*x,cy+12*y,{steps:5});await p.mouse.up();
      assert.ok(Number(await h.getAttribute('aria-valuenow'))>25,'resize '+i+' '+name);
      await h.press('Home');
    }
    console.log('PASS eight pointer directions',i);
  }
  const copy=tile.locator('[data-article-paragraph="0"]');
  await copy.click();await copy.press('Home');
  await copy.press('Shift+ArrowRight');await button('빨강');
  assert.equal(await copy.locator('span').first().textContent(),'짧');
  await copy.press('End');await p.keyboard.insertText(' 추가');
  assert.equal(await copy.textContent(),'짧은 글 추가');
  await copy.press('Enter');await p.keyboard.insertText('둘째 문단');
  assert.equal(await tile.locator('[data-article-paragraph="1"]').textContent(),'둘째 문단');
  p.once('dialog',d=>d.accept());await button('기자 원문으로 복원');
  await check('safe');
  assert.equal(await copy.textContent(),'짧은 글');
  await button('오류');await check('error');await check('safe',2);
  assert.deepEqual(errors,[]);
  console.log('PASS fit, empty, loading, long text, reader, 4 visuals, zoom, resize and image error');
}catch(e){
  for(const page of browser?.contexts()[0]?.pages()||[])if(process.env.CHECK_SCREEN)await page.screenshot({path:process.env.CHECK_SCREEN});
  console.error(String(e).slice(0,600));
  for(const p of browser?.contexts()[0]?.pages()||[])console.log((await p.locator('body').innerText()).slice(-340));
  throw e;
}finally{await browser?.close();await Promise.race([server.close(),new Promise(resolve=>setTimeout(resolve,2000))]);}

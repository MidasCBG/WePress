import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';

const base='http://127.0.0.1:4178';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4178','--strictPort','--base','/'],
  {stdio:'ignore'});
let browser;
async function ready(){
  for(let i=0;i<100;i++){
    if(server.exitCode!==null)throw Error('Vite exited before the fixture loaded');
    try{
      const res=await fetch(base+'/tests/fixtures/stage2-print.html');
      if(res.ok)return;
    }catch{}
    await new Promise(resolve=>setTimeout(resolve,200));
  }
  throw Error('Vite fixture did not start');
}
try{
  await ready();
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:1200,height:1400},
    deviceScaleFactor:1});
  for(const overflowing of [false,true]){
    await page.goto(base+'/tests/fixtures/stage2-print.html'+
      (overflowing?'?overflow=1':''));
    await page.locator('.wepress-print-sheet').waitFor();
    await page.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all(Array.from(document.images).map(img=>
        img.decode().catch(()=>{})));
    });
    const result=await page.evaluate(()=>{
      const sheet=document.querySelector('.wepress-print-sheet');
      const masthead=document.querySelector('.wepress-print-masthead');
      const tiles=Array.from(document.querySelectorAll('.wepress-print-tile'));
      const mm=96/25.4;
      const overflow=el=>el.scrollHeight-el.clientHeight>2||
        el.scrollWidth-el.clientWidth>2;
      return {
        width:sheet.getBoundingClientRect().width,
        height:sheet.getBoundingClientRect().height,
        expectedWidth:210*mm,expectedHeight:297*mm,
        headline:masthead.textContent,
        titles:tiles.map(t=>t.querySelector('h2')?.textContent),
        photos:sheet.querySelectorAll('.wepress-print-photo').length,
        clipped:tiles.filter(overflow).map(t=>t.dataset.printArticleId),
        mastheadClipped:overflow(masthead),
        sheetOverflow:overflow(sheet)
      };
    });
    assert.ok(Math.abs(result.width-result.expectedWidth)<2,'A4 width mismatch');
    assert.ok(Math.abs(result.height-result.expectedHeight)<2,'A4 height mismatch');
    assert.match(result.headline,/우리 반 뉴스/);
    assert.deepEqual(result.titles,['우리 동네의 변화','함께 만드는 환경 소식']);
    assert.equal(result.photos,1);
    assert.equal(result.mastheadClipped,false);
    if(overflowing)assert.ok(result.clipped.includes('article-1'),
      'Long Korean article should trigger overflow warning');
    else assert.deepEqual(result.clipped,[],
      'Ordinary Korean newspaper should not clip stories');
    const pdf=await page.pdf({preferCSSPageSize:true,printBackground:true});
    assert.equal(pdf.subarray(0,4).toString(),'%PDF');
    const pages=(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length;
    assert.equal(pages,1,'A4 newspaper must generate exactly one PDF page');
    if(!overflowing){
      await mkdir('artifacts/stage2',{recursive:true});
      await writeFile('artifacts/stage2/wepress-a4.pdf',pdf);
      await page.screenshot({path:'artifacts/stage2/wepress-a4.png',
        fullPage:true});
    }
    console.log(overflowing?'Overflow case passed':'A4 PDF case passed',result);
  }
}finally{
  await browser?.close();
  server.kill('SIGTERM');
}

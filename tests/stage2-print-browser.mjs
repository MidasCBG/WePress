import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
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
  for(const size of ['A4','A3'])for(const overflowing of [false,true]){
    await page.goto(base+'/tests/fixtures/stage2-print.html?size='+size+
      (overflowing?'&overflow=1':''));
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
        tileMetrics:tiles.map(t=>({id:t.dataset.printArticleId,scrollHeight:t.scrollHeight,
          clientHeight:t.clientHeight,scrollWidth:t.scrollWidth,clientWidth:t.clientWidth})),
        mastheadClipped:overflow(masthead),
        sheetOverflow:overflow(sheet)
      };
    });
    if(result.clipped.length)console.log('PRINT_TILE_OVERFLOW',size,JSON.stringify(result.tileMetrics));
    const expected=size==='A3'?{width:297,height:420}:{width:210,height:297};
    assert.ok(Math.abs(result.width-expected.width*(96/25.4))<2,size+' width mismatch');
    assert.ok(Math.abs(result.height-expected.height*(96/25.4))<2,size+' height mismatch');
    // A3 is a proportional enlargement: story layout stays unchanged.
    assert.ok(Math.abs(result.width/result.height-expected.width/expected.height)<0.001);
    const targetPixels=expected.width*300/25.4;
    assert.ok(targetPixels>2000,'300dpi export must exceed ordinary screen resolution');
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
    assert.equal(pages,1,size+' newspaper must generate exactly one PDF page');
    const media=pdf.toString('latin1').match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/);
    assert.ok(media,'PDF must report its physical page size');
    assert.ok(Math.abs(Number(media[1])-expected.width*72/25.4)<2,size+' PDF physical width');
    assert.ok(Math.abs(Number(media[2])-expected.height*72/25.4)<2,size+' PDF physical height');
    if(!overflowing){
      await mkdir('artifacts/stage2',{recursive:true});
      await writeFile('artifacts/stage2/wepress-'+size.toLowerCase()+'.pdf',pdf);
      await page.screenshot({path:'artifacts/stage2/wepress-'+size.toLowerCase()+'.png',
        fullPage:true});
    }
    console.log(size,overflowing?'Overflow case passed':'PDF paper-size case passed',result);
  }
  // Phase 3: test the actual one-click client-side two-page PDF in Chromium.
  await page.goto(base+'/tests/fixtures/stage3-multipage.html');
  await page.waitForFunction(()=>window.phase3Ready===true);
  assert.deepEqual(await page.evaluate(()=>window.phase3Pages()),[1,2],
    'Stored pages must export in numeric order even if DOM order differs');
  for(const size of ['A4','A3']){
    const [download,count]=await Promise.all([
      page.waitForEvent('download',{timeout:60000}),
      page.evaluate(size=>window.phase3Pdf(size),size)
    ]);
    assert.equal(count,2,'Both pages must export together');
    assert.match(download.suggestedFilename(),/2면\.pdf$/);
    const path=await download.path();
    const bytes=await readFile(path);
    assert.equal(bytes.subarray(0,4).toString(),'%PDF');
    assert.equal((bytes.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,2,
      'Exported PDF must contain precisely two numbered sheets');
    const media=bytes.toString('latin1').match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/);
    assert.ok(media,'PDF must declare physical paper dimensions');
    const dims=size==='A4'?{width:210,height:297}:{width:297,height:420};
    assert.ok(Math.abs(Number(media[1])-dims.width*72/25.4)<2);
    assert.ok(Math.abs(Number(media[2])-dims.height*72/25.4)<2);
    await mkdir('artifacts/stage2',{recursive:true});
    await writeFile('artifacts/stage2/wepress-phase3-'+size.toLowerCase()+'-2pages.pdf',bytes);
  }
}finally{
  await browser?.close();
  server.kill('SIGTERM');
}

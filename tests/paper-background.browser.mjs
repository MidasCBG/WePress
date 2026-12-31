import {createServer} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';

const server=await createServer({configFile:false,optimizeDeps:{entries:['tests/fixtures/stage2-print.html'],include:['html-to-image']},server:{host:'127.0.0.1',port:5494,strictPort:true}});
await server.listen();
let browser;
try{
  browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||undefined,headless:true});
  const page=await browser.newPage({viewport:{width:1250,height:1670}});
  page.on('pageerror',e=>console.error(e.message));
  for(const size of ['A4','A3']){
    for(const [stock,rgb] of Object.entries({'':[255,255,255],f8f3e8:[238,230,210],f1f5f9:[241,245,249],fff7ed:[255,247,237],f0fdf4:[240,253,244]})){
      await page.goto('http://127.0.0.1:5494/tests/fixtures/stage2-print.html?half&size='+size+(stock?'&stock='+stock:''));
      const sheet=page.locator('.wepress-print-sheet');
      await sheet.waitFor();
      await page.emulateMedia({media:'print'});
      const printed=await sheet.screenshot();
      if(process.env.CHECK_SCREEN)await writeFile(process.env.CHECK_SCREEN+'-'+size+'-'+(stock||'white')+'.png',printed);
      await page.emulateMedia({media:'screen'});
      const preview=await page.evaluate(async()=>{
        const {renderCover}=await import('/src/lib/paperCover.ts');
        return renderCover(document.getElementById('wepress-personal-print'));
      });
      const samples=await page.evaluate(async sources=>{
        return await Promise.all(sources.map(async src=>{
          const image=new Image();
          image.src=src;
          await image.decode();
          const canvas=document.createElement('canvas');
          canvas.width=210;canvas.height=297;
          const ctx=canvas.getContext('2d');
          ctx.drawImage(image,0,0,210,297);
          // Head, left article, right article, unused lower half and footer margin.
          return [[21,25],[32,155],[115,155],[72,240],[21,281]].map(([x,y])=>{
            const px=ctx.getImageData(x,y,5,5).data;
            return [0,1,2].map(c=>Math.round(px.filter((_,i)=>i%4===c).reduce((a,b)=>a+b,0)/25));
          });
        }));
      },['data:image/png;base64,'+printed.toString('base64'),preview]);
      if(process.env.CHECK_SCREEN)await writeFile(process.env.CHECK_SCREEN+'-'+size+'-'+(stock||'white')+'.jpg',Buffer.from(preview.split(',')[1],'base64'));
      for(const [i,points] of samples.entries())for(const point of points){
        assert.ok(point.every((v,c)=>Math.abs(v-rgb[c])<=(stock==='f8f3e8'?10:3)),
          JSON.stringify({size,stock,source:i?'thumbnail':'print',point,rgb}));
      }
      samples[0].forEach((point,i)=>assert.ok(point.every((v,c)=>Math.abs(v-samples[1][i][c])<=4),'printed and preview colours differ'));
      console.log('PASS',size,stock||'default white',samples[1]);
    }
  }
}finally{
  await browser?.close();
  await server.close();
}

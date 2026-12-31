import React from 'react';
import {createRoot} from 'react-dom/client';
import PersonalPrintablePage,{personalPrintableCss,PAPER_DIMENSIONS,type NewspaperPaperSize} from '../../src/PersonalPrintablePage';
import {defaultDesign} from '../../src/lib/personalDesign';
import {createNewspaperSlots,assignArticle,slotArticles} from '../../src/lib/personalSlots';
import type {EditorialSnapshot} from '../../src/lib/personalEditorial';

const search=new URLSearchParams(location.search);
const overflowing=search.has('overflow');
const paperSize:NewspaperPaperSize=search.get('size')==='A3'?'A3':'A4';
const design=defaultDesign('우리 반 뉴스 · 특별호');
if(search.has('stock'))design.masthead.background='#'+search.get('stock');
design.masthead.date='2026-11-25';
design.masthead.publishers='6학년 신문사';
design.masthead.tagline='함께 읽는 우리 마을 이야기';
design.masthead.kicker='WEPRESS';
design.fonts['article-1']=12;
design.fonts['article-2']=11;
let slots=createNewspaperSlots(2);
slots=assignArticle(slots,'article-1','slot-1');
slots=assignArticle(slots,'article-2','slot-2');
if(search.has('half')){
  design.masthead.paperTitle='우리 반 신문';
  slots=slots.map(slot=>({...slot,height:50}));
}
const data:EditorialSnapshot={
  paperId:'a4-browser-fixture',title:'6학년 신문',status:'EDITING',version:3,
  design,slots,items:slotArticles(slots),
  articles:[
    {id:'article-1',authorUid:'anonymous-a',title:'우리 동네의 변화',
      subtitle:'모두의 공간을 가꾸다',
      content:overflowing?'긴 신문 원고 내용. '.repeat(2600):
        '학교 주변에서 친구들이 발견한 변화와 작은 실천을 소개합니다.\n'.repeat(search.has('half')?2:7),
      submitted:true,updatedAtToken:null},
    {id:'article-2',authorUid:'anonymous-b',title:'함께 만드는 환경 소식',
      subtitle:'자원 순환을 위한 약속',
      content:'종이를 아끼고 분리배출을 실천하면 더 좋은 학교가 됩니다.\n'.repeat(search.has('half')?2:7),
      submitted:true,updatedAtToken:null}
  ]
};
const pixel='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl9XFsAAAAASUVORK5CYII=';
createRoot(document.getElementById('root')!).render(<>
  <style>{personalPrintableCss+`
    @page { size: ${paperSize} portrait; margin:0; }
    body {margin:0;background:#eee;}
    #wepress-personal-print {width:${PAPER_DIMENSIONS[paperSize].widthMm}mm;margin:0 auto;}
    @media print { body {background:white;} #wepress-personal-print{margin:0;} }
  `}</style>
  <div id="wepress-personal-print">
    <PersonalPrintablePage data={data} photos={{'article-2':pixel}} paperSize={paperSize}/>
  </div>
</>);

import {test} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ArticleVisualBody from '../src/ArticleVisualBody';
import {
  activeInlineMarks,articleTextRuns,setArticleInlineAppearance,
  toggleArticleInlineStyle,validateArticleInlineMarks
} from '../src/lib/articleInlineFormatting';
import {defaultDesign,validateDesign} from '../src/lib/personalDesign';
import {orderedPrintableSheets,pdfPageDimensions,PDF_EXPORT_DPI}
  from '../src/lib/personalMultiPagePdf';

test('phase 3 completion: per-phrase font and relative size persist with existing bold',()=>{
  const body='문장별 글꼴과 크기를 선택합니다.';
  const marks=toggleArticleInlineStyle(body,[],'글꼴과 크기',1,'bold');
  const font=setArticleInlineAppearance(body,marks,'글꼴과 크기',1,
    {fontFace:'Noto Serif KR',sizePct:130});
  assert.equal(font.length,1);
  assert.equal(font[0].bold,true);
  assert.equal(font[0].fontFace,'Noto Serif KR');
  assert.equal(font[0].sizePct,130);
  const runs=articleTextRuns(body,font);
  assert.equal(runs.map(r=>r.text).join(''),body);
  assert.equal(runs.find(r=>r.style?.fontFace)?.text,'글꼴과 크기');
  assert.deepEqual(validateDesign({...defaultDesign('신문'),inlineMarks:{reporter:font}},
    new Set(['reporter'])).inlineMarks?.reporter,font);
});
test('phase 3 completion: remove appearance without deleting independently set emphasis',()=>{
  const body='같은 문장';
  const bold=toggleArticleInlineStyle(body,[],'같은',1,'bold');
  const styled=setArticleInlineAppearance(body,bold,'같은',1,
    {fontFace:'Georgia',sizePct:120});
  const removed=setArticleInlineAppearance(body,styled,'같은',1,
    {fontFace:null,sizePct:100});
  assert.equal(removed[0].bold,true);
  assert.equal(removed[0].fontFace,undefined);
  assert.equal(removed[0].sizePct,undefined);
  assert.deepEqual(setArticleInlineAppearance(body,removed,'같은',1,{sizePct:100}),removed);
});
test('phase 3 completion: arbitrary or excessive rich styling is rejected',()=>{
  const body='가나다라';
  assert.throws(()=>setArticleInlineAppearance(body,[],'가나',1,
    {fontFace:'Comic Sans' as any}),/글꼴/);
  assert.throws(()=>setArticleInlineAppearance(body,[],'가나',1,{sizePct:160}),/80~150/);
  assert.throws(()=>setArticleInlineAppearance(body,[],'가나',1,{sizePct:105}),/80~150/);
  assert.throws(()=>validateArticleInlineMarks([{start:0,end:2,anchor:'가나',sizePct:NaN}]),/확인/);
  assert.throws(()=>validateArticleInlineMarks([{start:0,end:2,anchor:'가나',fontFace:'<font>'}]),/확인/);
});
test('phase 3 completion: rendered print and preview show same font, relative size and emphasis',()=>{
  const body='첫 문장에 구절을 넣었습니다.';
  const bold=toggleArticleInlineStyle(body,[],'구절',1,'bold');
  const marks=setArticleInlineAppearance(body,bold,'구절',1,{fontFace:'Georgia',sizePct:120});
  const edit=renderToStaticMarkup(<ArticleVisualBody body={body} visuals={[]} inlineMarks={marks}/>);
  const print=renderToStaticMarkup(<ArticleVisualBody body={body} visuals={[]} inlineMarks={marks} printMode/>);
  for(const markup of [edit,print]){
    assert.match(markup,/font-family:Georgia/);
    assert.match(markup,/font-size:120%/);
    assert.match(markup,/font-weight:bold/);
    assert.equal(markup.replace(/<[^>]*>/g,''),body);
  }
  assert.deepEqual(activeInlineMarks('바뀐 '+body,marks),[]);
});
test('phase 3 completion: chart/photo order comes from saved presentation order, not upload order',()=>{
  const body='신문의 설문 결과';
  const visuals=[
    {key:'photo',src:'data:image/png;base64,AA==',title:'기사 사진'},
    {key:'chart-one',src:'data:image/png;base64,BB==',title:'설문 결과'},
  ];
  const markup=renderToStaticMarkup(<ArticleVisualBody body={body} visuals={visuals}
    positions={{
      photo:{key:'photo',afterParagraph:1,flow:'ROW',side:'left',gap:8,width:75},
      'chart-one':{key:'chart-one',afterParagraph:1,flow:'ROW',side:'left',gap:8,width:75}
    }}
    widthStyles={{photo:{width:70,align:'left',order:1},
      'chart-one':{width:70,align:'left',order:0}}} printMode/>);
  assert.ok(markup.indexOf('alt="설문 결과"')<markup.indexOf('alt="기사 사진"'));
});
test('phase 3 completion: a multi-page export is sorted and gaps/duplicates are rejected',()=>{
  const make=(pages:number[])=>({querySelectorAll:()=>pages.map(page=>({dataset:{sheetPage:String(page)}}))} as any);
  assert.deepEqual(orderedPrintableSheets(make([3,1,2])).map(s=>Number(s.dataset.sheetPage)),[1,2,3]);
  assert.throws(()=>orderedPrintableSheets(make([1,3])),/연속/);
  assert.throws(()=>orderedPrintableSheets(make([1,1])),/중복/);
  assert.throws(()=>orderedPrintableSheets(make([4])),/잘못된/);
  assert.throws(()=>orderedPrintableSheets(make([])),/1~3/);
  assert.deepEqual(pdfPageDimensions.A4,{width:210,height:297});
  assert.deepEqual(pdfPageDimensions.A3,{width:297,height:420});
  assert.ok(PDF_EXPORT_DPI>=120&&PDF_EXPORT_DPI<=200);
});

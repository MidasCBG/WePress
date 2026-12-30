import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildSharedPreview} from '../src/lib/personalSharedPreview';
import {defaultImagePosition,validateImagePositions} from '../src/lib/articleImagePositions';
import {defaultDesign,validateDesign} from '../src/lib/personalDesign';
import {articleTextRuns,toggleArticleInlineStyle} from '../src/lib/articleInlineFormatting';
import {SECOND_PHOTO,surveyImage,updateAttachments} from '../src/lib/personalArticleCharts';
import ManuscriptReader from '../src/ManuscriptReader';

const design=defaultDesign('우리 반 신문');
const story=(length:number,id='reporter')=>({
  id,authorUid:id,submitted:true,title:'취재 기사',subtitle:'부제목',updatedAtToken:null,
  content:'한'.repeat(length-4)+'\n끝문장',teacherFeedback:'비공개 의견'
});
for(const length of [1499,1500,1501,5000,10000,100000]){
  test('preserves full manuscript and last phrase styling at '+length,()=>{
    const article=story(length);
    const preview=buildSharedPreview([article,{...story(1800,'other'),submitted:false}],[],design);
    assert.equal(preview.articles.length,1);
    const [copy]=preview.articles;
    assert.equal(copy.content,article.content);
    assert.equal('teacherFeedback' in copy,false);
    const marks=toggleArticleInlineStyle(copy.content,[],'끝문장',1,'bold');
    const last=articleTextRuns(copy.content,marks).at(-1);
    assert.equal(last?.end,length);
    assert.equal(last?.text,'끝문장');
    assert.equal(last?.style?.bold,true);
  });
}

test('full text reader includes both photos, both graphs and final sentence',()=>{
  const jpeg='data:image/jpeg;base64,AAAA';
  const chart=()=>surveyImage('우리 반 설문','data:image/png;base64,AAAA');
  const photo={id:SECOND_PHOTO,title:'사진 2',imageData:jpeg};
  let extras=updateAttachments([],photo.id,photo);
  for(const graph of [chart(),chart()])extras=updateAttachments(extras,graph.id,graph);
  const third=chart();
  assert.throws(()=>updateAttachments(extras,third.id,third),/두 개/);
  const [article]=buildSharedPreview([story(100000)],[],design).articles;
  const html=renderToStaticMarkup(<ManuscriptReader article={article} photo={jpeg}
    extras={extras} positions={[]} onClose={()=>{}}/>);
  assert.equal(html.match(/<img\b/g)?.length,4);
  assert.ok(html.includes('한'.repeat(99996)));
  assert.match(html,/끝문장/);
  assert.equal(updateAttachments(extras,photo.id,photo).length,3);
  assert.equal(updateAttachments(extras,photo.id,null).length,2);
});

test('oversize issues fail explicitly and never shorten the source',()=>{
  const articles=['one','two','three'].map(id=>story(100000,id));
  assert.throws(()=>buildSharedPreview(articles,[],design),/용량/);
  assert.equal(articles[2].content.length,100000);
  assert.throws(()=>buildSharedPreview(Array.from({length:37},(_,i)=>story(100,String(i))),[],design),/36/);
});

import {formatPart,defaultArticleAppearance,rebaseText,normalizeArticleAppearance} from '../src/lib/articleAppearance';
test('서식은 제목, 부제와 본문을 분리하고 겹친 선택과 입력 위치를 보존한다',()=>{
  let style=formatPart(defaultArticleAppearance,'title',0,0,{fontFamily:'monospace'});
  style=formatPart(style,'content',1,5,{bold:true});
  style=formatPart(style,'content',3,7,{italic:true,color:'#cf0000'});
  assert.equal(style.fontFamily,'serif');
  assert.equal(style.sections?.title?.fontFamily,'monospace');
  assert.equal(style.sections?.subtitle,undefined);
  const plain=normalizeArticleAppearance(JSON.parse(JSON.stringify(style)));
  assert.deepEqual(plain.sections?.content?.ranges?.map(s=>[s.start,s.end,!!s.bold,!!s.italic]),
    [[1,3,true,false],[3,5,true,true],[5,7,false,true]]);
  const moved=rebaseText(style,'content','가나다라마바사','한가나다라마바사');
  assert.equal(moved.sections?.content?.ranges?.[1].start,4);
  assert.equal(moved.sections?.content?.ranges?.[2].color,'#cf0000');
  const bad=normalizeArticleAppearance({sections:{title:{color:'bad',fontFamily:'bad',ranges:[{start:-2,end:12}]}}});
  assert.deepEqual(bad.sections?.title,{ranges:[]});
});

test('그림의 문단·줄·가로 위치를 기자 원문과 편집 지면에 각각 보관한다',()=>{
  const body='원문은 그대로 둡니다.';
  const original=defaultImagePosition('photo',body);
  const checked=(p:typeof original)=>validateImagePositions([p],body,['photo'])[0];
  assert.deepEqual(checked(original),original);
  const moved={...original,afterParagraph:0,offsetPct:75,line:1,order:0};
  assert.deepEqual(checked(moved),moved);
  const placement={width:35,align:'right' as const,order:1,flow:'WRAP' as const,afterParagraph:0,offsetPct:100,line:2};
  const validate=(p:typeof placement)=>validateDesign({...design,media:{reporter:{photo:p}}},new Set(['reporter']));
  assert.deepEqual(validate(placement).media?.reporter.photo,placement);
  assert.equal(moved.offsetPct,75);
  for(const bad of [{line:-1},{line:1.5},{offsetPct:101},{offsetPct:-2},{order:11},{afterParagraph:-1}]){
    assert.throws(()=>checked({...moved,...bad}));
    assert.throws(()=>validate({...placement,...bad}));
  }
});

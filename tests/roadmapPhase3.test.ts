import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  activeInlineMarks,articleTextRuns,inlineMatchRange,toggleArticleInlineStyle,
  validateArticleInlineMarks
} from '../src/lib/articleInlineFormatting';
import {defaultDesign,validateDesign} from '../src/lib/personalDesign';
import {designForPlacedArticles} from '../src/lib/editorLayoutDesign';
import {ownerPinnedRules} from '../src/lib/firebaseFirestoreSetup';
import {buildSharedPreview} from '../src/lib/personalSharedPreview';

test('phase 3: only the exact selected phrase becomes bold; text remains unchanged',()=>{
  const body='우리는 신문을 만들어요. 우리는 함께 편집해요.';
  const marks=toggleArticleInlineStyle(body,[],'신문을 만들어요',1,'bold');
  assert.equal(marks.length,1);
  assert.equal(body.slice(marks[0].start,marks[0].end),marks[0].anchor);
  const runs=articleTextRuns(body,marks);
  assert.equal(runs.map(run=>run.text).join(''),body);
  assert.equal(runs.filter(run=>run.style?.bold).map(run=>run.text).join(''),'신문을 만들어요');
  assert.equal(runs.filter(run=>run.style?.italic).length,0);
});

test('phase 3: same phrase styles combine, toggle off independently, and undo data stays serializable',()=>{
  const body='우리 반 소식';
  const first=toggleArticleInlineStyle(body,[],'반',1,'bold');
  const second=toggleArticleInlineStyle(body,first,'반',1,'italic');
  assert.equal(second.length,1);
  assert.equal(second[0].bold,true);
  assert.equal(second[0].italic,true);
  const third=toggleArticleInlineStyle(body,second,'반',1,'bold');
  assert.equal(third.length,1);
  assert.equal(third[0].bold,undefined);
  assert.equal(third[0].italic,true);
  const fourth=toggleArticleInlineStyle(body,third,'반',1,'italic');
  assert.deepEqual(fourth,[]);
  assert.deepEqual(JSON.parse(JSON.stringify(second)),second);
});

test('phase 3: repeated phrases require explicit occurrence, not a guessed match',()=>{
  const body='신문 신문 신문';
  assert.deepEqual(inlineMatchRange(body,'신문',2),{start:3,end:5});
  const marks=toggleArticleInlineStyle(body,[],'신문',2,'underline');
  assert.equal(articleTextRuns(body,marks).filter(run=>run.style?.underline).map(run=>run.text).join(''),'신문');
  assert.equal(articleTextRuns(body,marks).find(run=>run.start===0)?.style,null);
  assert.throws(()=>inlineMatchRange(body,'신문',4),/찾을 수/);
});

test('phase 3: stale anchors are ignored after reporter edits without reformatting another word',()=>{
  const body='신문 기사';
  const marks=toggleArticleInlineStyle(body,[],'기사',1,'italic');
  const revised='길어진 신문 기사';
  assert.equal(activeInlineMarks(revised,marks).length,0);
  assert.equal(articleTextRuns(revised,marks).map(x=>x.text).join(''),revised);
  assert.equal(articleTextRuns(revised,marks).some(x=>x.style),false);
});

test('phase 3: paragraph subranges keep absolute UTF-16 offsets and preserve exact text',()=>{
  const body='첫 문장\n둘째 문장\n셋째';
  const marks=toggleArticleInlineStyle(body,[],'둘째 문장',1,'bold');
  const secondStart=body.indexOf('둘째');
  const runs=articleTextRuns(body,marks,secondStart,secondStart+5);
  assert.deepEqual(runs.map(x=>x.text),['둘째 문장'.slice(0,5)]);
  assert.equal(runs[0].style?.bold,true);
  assert.deepEqual(articleTextRuns(body,marks,0,4).map(x=>x.text).join(''),body.slice(0,4));
});

test('phase 3: unsafe spans, overlap, excessive count and markup are rejected safely',()=>{
  const mark={start:0,end:2,anchor:'신문',bold:true};
  assert.throws(()=>validateArticleInlineMarks([mark,{start:1,end:2,anchor:'문',italic:true}]),/겹칩니다/);
  assert.throws(()=>validateArticleInlineMarks([{...mark,start:-1}]),/확인/);
  assert.throws(()=>validateArticleInlineMarks([{...mark,anchor:'다른 글자'}]),/확인/);
  assert.throws(()=>validateArticleInlineMarks(Array.from({length:25},()=>mark)),/24개/);
  assert.throws(()=>validateArticleInlineMarks([{...mark,anchor:'<b>'}]),/확인/);
});

test('phase 3: legacy designs omit new fields until partial formatting is used',()=>{
  const design=validateDesign(defaultDesign('예전 신문'),new Set(['a']));
  assert.equal(Object.prototype.hasOwnProperty.call(design,'inlineMarks'),false);
  assert.equal(Object.prototype.hasOwnProperty.call(designForPlacedArticles(design,[]),'inlineMarks'),false);
});

test('phase 3: teacher-pinned Firestore rules permit bounded inline marks for elected editor',()=>{
  const rules=ownerPinnedRules('teacher-phase-3');
  assert.match(rules,/WEPRESS_RULES_V1[234]/);
  assert.match(rules,/['"]inlineMarks['"]/);
  assert.match(rules,/get\('inlineMarks',\{\}\)\.size\(\) <= 36/);
});

test('phase 3: inline formatting is validated, filtered by placed article, and shared for print',()=>{
  const body='첫 소식입니다.';
  const marks=toggleArticleInlineStyle(body,[],'소식',1,'bold');
  const design=validateDesign({
    ...defaultDesign('학급 신문'),
    inlineMarks:{a:marks}
  },new Set(['a']));
  assert.deepEqual(design.inlineMarks?.a,marks);
  assert.throws(()=>validateDesign({...design,inlineMarks:{outsider:marks}},new Set(['a'])),/배치되지 않은/);
  const filtered=designForPlacedArticles({...design,inlineMarks:{a:marks,b:marks}},[{articleId:'a'}]);
  assert.deepEqual(Object.keys(filtered.inlineMarks||{}),['a']);
  const article={id:'a',authorUid:'student-1',title:'소식',subtitle:'',content:body,submitted:true,
    updatedAtToken:null};
  const shared=buildSharedPreview([article],[],design,[],1,{});
  assert.deepEqual(shared.inlineMarks?.a,marks);
  assert.deepEqual(articleTextRuns(shared.articles[0].content,shared.inlineMarks?.a),
    articleTextRuns(body,marks));
});

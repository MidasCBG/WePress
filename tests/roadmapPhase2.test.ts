import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EditorialHistory} from '../src/lib/editorHistory';
import {designForPlacedArticles} from '../src/lib/editorLayoutDesign';
import {defaultDesign,validateDesign} from '../src/lib/personalDesign';
import {createNewspaperSlots,assignArticle,setSlotRectangle} from '../src/lib/personalSlots';

const base=()=>{
  const slots=assignArticle(createNewspaperSlots(2),'reporter1','slot-1');
  return {slots,design:defaultDesign('우리 반 신문')};
};
test('phase 2: undo and redo restores layout and heading without network writes',()=>{
  const history=new EditorialHistory();
  const first=base();history.reset(first);
  const changed={...first,design:{...first.design,masthead:{...first.design.masthead,paperTitle:'다시 만든 신문'}}};
  assert.equal(history.commit(changed),true);
  assert.equal(history.canUndo,true);
  assert.equal(history.undo(changed)?.design.masthead.paperTitle,'우리 반 신문');
  assert.equal(history.redo(first)?.design.masthead.paperTitle,'다시 만든 신문');
});
test('phase 2: undo catches pending drag and new edit invalidates stale redo',()=>{
  const history=new EditorialHistory(2);
  const first=base();history.reset(first);
  const moved={...first,slots:assignArticle(first.slots,'reporter1','slot-2')};
  const reverted=history.undo(moved);
  assert.deepEqual(reverted?.slots,first.slots);
  assert.equal(history.canRedo,true);
  history.commit({...first,design:{...first.design,fonts:{reporter1:13}}});
  assert.equal(history.canRedo,false);
});
test('phase 2: reset after teacher save clears local history',()=>{
  const history=new EditorialHistory();
  const first=base();history.reset(first);
  const changed={...first,design:{...first.design,fonts:{reporter1:14}}};
  history.commit(changed);history.reset(changed);
  assert.equal(history.canUndo,false);assert.equal(history.undo(changed),null);
});
test('phase 2: article-level style validation preserves approved formatting',()=>{
  const original=defaultDesign('학급 신문');
  const design={...original,articleStyles:{reporter1:{
    bold:true,italic:true,underline:false,align:'center' as const,lineHeight:1.5
  }}};
  const parsed=validateDesign(design,new Set(['reporter1']));
  assert.deepEqual(parsed.articleStyles?.reporter1,{...design.articleStyles.reporter1,paddingMm:2});
  assert.throws(()=>validateDesign({...design,articleStyles:{stranger:design.articleStyles.reporter1}},new Set(['reporter1'])));
  assert.throws(()=>validateDesign({...design,articleStyles:{reporter1:{lineHeight:3}}},new Set(['reporter1'])));
});

test('phase 2: numeric slot geometry is validated against overlaps and bounds',()=>{
  const baseline=createNewspaperSlots(2);
  const narrower=setSlotRectangle(baseline,'slot-1',{width:40});
  assert.equal(narrower[0].width,40);
  const moved=setSlotRectangle(narrower,'slot-1',{x:10});
  assert.equal(moved[0].x,10);
  assert.throws(()=>setSlotRectangle(baseline,'slot-1',{width:65}),/겹칩니다/);
  assert.throws(()=>setSlotRectangle(baseline,'slot-1',{x:-1}),/페이지 밖/);
  assert.throws(()=>setSlotRectangle(baseline,'slot-1',{width:Number.NaN}),/숫자/);
});

test('phase 2: removed articles do not leave invalid formatting when teacher saves',()=>{
  const design=defaultDesign('우리 반 신문');
  const withStyles={
    ...design,
    fonts:{reporter1:12,withdrawn:15},
    faces:{reporter1:'serif',withdrawn:'Georgia'},
    ink:{withdrawn:'#1e3a8a'},
    media:{withdrawn:{}},
    articleStyles:{reporter1:{bold:true},withdrawn:{underline:true}},
    proofs:{withdrawn:[]},
  };
  const clean=designForPlacedArticles(withStyles,[{articleId:'reporter1'}]);
  assert.deepEqual(Object.keys(clean.fonts),['reporter1']);
  assert.deepEqual(Object.keys(clean.faces||{}),['reporter1']);
  assert.deepEqual(Object.keys(clean.ink||{}),[]);
  assert.deepEqual(Object.keys(clean.articleStyles||{}),['reporter1']);
  assert.deepEqual(Object.keys(clean.proofs||{}),[]);
  assert.deepEqual(Object.keys(clean.media||{}),[]);
  assert.equal(validateDesign(clean,new Set(['reporter1'])).articleStyles?.reporter1?.bold,true);
  assert.equal(designForPlacedArticles(design,[]).masthead.paperTitle,'우리 반 신문');
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('phase 3: one inline text renderer is reused by teacher canvas, student shared preview and print',()=>{
  const body=read('src/ArticleVisualBody.tsx');
  assert.match(body,/articleTextRuns\(body,inlineMarks/);
  assert.match(body,/renderText\(0,body\.length\)/);
  assert.doesNotMatch(body,/dangerouslySetInnerHTML/);
  for(const path of ['src/PersonalPageCanvas.tsx','src/InvitedStudentSharedPreview.tsx']){
    assert.match(read(path),/<PaperProof /);
  }
  assert.match(read('src/PaperProof.tsx'),/<PersonalPrintablePage /);
  assert.match(read('src/PersonalPrintablePage.tsx'),/inlineMarks=/);
});
test('phase 3: editor and teacher both offer selected-article inline formatting controls',()=>{
  for(const path of ['src/PersonalNewspaperReview.tsx','src/InvitedStudentEditor.tsx']){
    const src=read(path);
    assert.match(src,/<PageStudio /);
    assert.doesNotMatch(src,/기사 직접 수정/);
    const studio=read('src/PageStudio.tsx');
    assert.match(studio,/<StoryFormatting /);
    assert.match(studio,/withEdit/);
    assert.match(studio,/rebaseText/);
    assert.match(read('src/InvitedStudentNewspaper.tsx'),/<StoryFormatting /);
  }
});
test('phase 3: publication and editor snapshots retain only placed article ranges',()=>{
  assert.match(read('src/lib/editorLayoutDesign.ts'),/inlineMarks:permitted\(design.inlineMarks\)/);
  assert.match(read('src/lib/personalSharedPreview.ts'),/inlineMarks:safeDesign.inlineMarks/);
  assert.match(read('src/lib/personalEditorWorkspace.ts'),/inlineMarks:Object\.fromEntries/);
  assert.match(read('src/lib/personalDesign.ts'),/validateArticleInlineMarks/);
});

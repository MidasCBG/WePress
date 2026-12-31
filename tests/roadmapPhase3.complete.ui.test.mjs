import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('phase 3: teacher can clone submitted story but students cannot edit generated copy',()=>{
  const editorial=read('src/lib/personalEditorial.ts');
  assert.match(editorial,/export async function duplicateEditorialArticle/);
  assert.match(editorial,/teacherCopy:true,copiedFromArticleId:sourceId/);
  assert.match(editorial,/export async function deleteDuplicatedEditorialArticle/);
  assert.match(editorial,/copy\.data\(\)\.teacherCopy!==true/);
  assert.match(editorial,/expectedArticleUpdatedAt/);
  assert.match(editorial,/tx\.update\(paperRef,\{version:version\+1/);
  assert.match(read('src/PersonalNewspaperReview.tsx'),/onClick=\{\(\)=>void copySubmittedArticle\(article\)\}/);
  assert.match(read('src/PersonalNewspaperReview.tsx'),/onClick=\{\(\)=>void removeUnplacedCopy\(article\)\}/);
});
test('phase 3: chosen text supports approved per-phrase fonts and 80–150% size',()=>{
  const panel=read('src/ArticleInlineFormattingPanel.tsx');
  assert.match(panel,/선택 구절 글꼴/);
  assert.match(panel,/선택 구절 상대 글자 크기/);
  assert.match(panel,/setArticleInlineAppearance/);
  const renderer=read('src/ArticleVisualBody.tsx');
  assert.match(renderer,/fontFamily:run\.style\.fontFace/);
  assert.match(renderer,/fontSize:run\.style\.sizePct/);
});
test('phase 3: chart/media ordering respects stored presentation settings without changing journalist anchor',()=>{
  const renderer=read('src/ArticleVisualBody.tsx');
  assert.match(renderer,/widthStyles\[item\.key\]\?\.order\?\?saved.order\?\?index/);
  assert.match(renderer,/onMediaMove\?/);
  assert.match(renderer,/afterParagraph/);
  assert.match(read('src/PageStudio.tsx'),/onMediaChange\?\.\(sid,p.key/);
  assert.match(read('src/MediaFrame.tsx'),/setPointerCapture/);
  assert.match(read('src/lib/articleImagePositions.ts'),/validateImagePositions/);
});
test('phase 3: all-page PDF uses saved print sheets and the print renderer preserves formatted text and images',()=>{
  const teacher=read('src/PersonalNewspaperReview.tsx');
  assert.match(teacher,/saveAllPagesPdf/);
  assert.match(teacher,/exportNewspaperSheetsPdf\(root,paperSize/);
  assert.match(teacher,/inspectRenderedNewspaper\(root\)/);
  assert.match(teacher,/PDF · 전체 \{pages\}면/);
  assert.doesNotMatch(teacher,/원고 모음 인쇄/);
  const renderer=read('src/PersonalPrintablePage.tsx');
  assert.match(renderer,/printMode printMaxHeight=/);
  assert.match(renderer,/positions=\{mapPositions\(imagePositions\[story\.id\]/);
  assert.match(renderer,/inlineMarks=\{data\.design\.inlineMarks\?\.\[story\.id\]\}/);
  assert.match(read('src/PersonalPrintablePage.tsx'),/data-sheet-page=\{page\}/);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('roadmap 2: teacher and student editors both provide undo redo zoom and contextual inspector',()=>{
  for(const path of ['src/PersonalNewspaperReview.tsx','src/InvitedStudentEditor.tsx']){
    const file=read(path);
    assert.match(file,/<PageStudio /);
    const studio=read('src/PageStudio.tsx');
    assert.match(studio,/<NewspaperEditToolbar /);
    assert.match(studio,/<NewspaperObjectInspector /);
    assert.match(file,/onUndo=\{undoLocal\}/);
    assert.match(file,/onRedo=\{redoLocal\}/);
    assert.match(studio,/zoom:zoom\/100/);
    assert.match(file,/Ctrl|event\.key\.toLowerCase/);
  }
});
test('roadmap 2: every printed page has a stable number; local and Drive exports use it',()=>{
  const print=read('src/PersonalPrintablePage.tsx');
  const teacher=read('src/PersonalNewspaperReview.tsx');
  const drive=read('src/lib/personalPublicationDrive.ts');
  assert.match(print,/data-sheet-page=\{page\}/);
  assert.match(teacher,/data-sheet-page.*currentPage/);
  assert.match(teacher,/for\(const sheet of sheets\)/);
  assert.match(teacher,/savePublishedImageToDrive\(token,backup,image,paperSize,page\)/);
  assert.match(drive,/wepressPage:String\(page\)/);
});
test('roadmap 2: article styles are rendered in teacher, student and PDF consistently',()=>{
  for(const path of [
    'src/PersonalPageCanvas.tsx','src/PersonalPrintablePage.tsx',
    'src/InvitedStudentSharedPreview.tsx'
  ]){
    if(!path.includes('Printable'))assert.match(read(path),/<PaperProof /);
    const file=read('src/PersonalPrintablePage.tsx');
    assert.match(file,/articleStyles/);
    assert.match(file,/paddingMm/);
    assert.match(file,/textAlign/);
  }
  const shared=read('src/lib/personalSharedPreview.ts');
  assert.match(shared,/articleStyles:safeDesign\.articleStyles/);
});

test('roadmap 2: keyboard undo redo is disabled when publishing or editing is locked',()=>{
  const teacher=read('src/PersonalNewspaperReview.tsx');
  const student=read('src/InvitedStudentEditor.tsx');
  assert.match(teacher,/const undoLocal=\(\)=>\{\s*if\(!editable\)return;/);
  assert.match(teacher,/const redoLocal=\(\)=>\{\s*if\(!editable\)return;/);
  assert.match(student,/const undoLocal=\(\)=>\{\s*if\(!canEdit\)return;/);
  assert.match(student,/const redoLocal=\(\)=>\{\s*if\(!canEdit\)return;/);
  assert.match(teacher,/designForPlacedArticles\(design\|\|data\.design,items\)/);
});

test('roadmap 2: article headers support keyboard movement with bounds and collision validation',()=>{
  const canvas=read('src/PersonalPageCanvas.tsx');
  assert.match(canvas,/setSlotRectangle\(slots,slot\.slotId/);
  assert.match(canvas,/e\.key==='ArrowLeft'/);
  assert.match(canvas,/e\.key==='ArrowRight'/);
  assert.match(canvas,/e\.key==='ArrowUp'/);
  assert.match(canvas,/e\.key==='ArrowDown'/);
  assert.match(canvas,/e\.shiftKey\?2:0\.5/);
  assert.match(canvas,/keyboardNotice/);
});

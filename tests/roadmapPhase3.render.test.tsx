import {test} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ArticleVisualBody from '../src/ArticleVisualBody';
import {toggleArticleInlineStyle} from '../src/lib/articleInlineFormatting';

test('phase 3: print and on-screen article both apply the exact same marked words',()=>{
  const body='학생의 기사에는 중요한 표현이 있습니다.';
  const marks=toggleArticleInlineStyle(body,[],'중요한 표현',1,'bold');
  const editor=renderToStaticMarkup(
    <ArticleVisualBody body={body} visuals={[]} inlineMarks={marks}/>
  );
  const print=renderToStaticMarkup(
    <ArticleVisualBody body={body} visuals={[]} inlineMarks={marks} printMode/>
  );
  assert.match(editor,/font-weight:bold[^>]*>중요한 표현<\/span>/);
  assert.match(print,/font-weight:bold[^>]*>중요한 표현<\/span>/);
  assert.equal(editor.replace(/<[^>]*>/g,''),print.replace(/<[^>]*>/g,''));
});
test('phase 3: image anchors and paragraph formatting coexist without shifting',()=>{
  const body='첫 단락\n두 번째 단락\n마지막';
  const marks=toggleArticleInlineStyle(body,[],'두 번째 단락',1,'underline');
  const markup=renderToStaticMarkup(
    <ArticleVisualBody body={body} inlineMarks={marks}
      visuals={[{key:'photo',src:'data:image/png;base64,AA==',title:'사진'}]}
      positions={{photo:{key:'photo',afterParagraph:1,flow:'ROW',side:'left',gap:8,width:75}}}/>
  );
  assert.match(markup,/text-decoration:underline[^>]*>두 번째 단락<\/span>/);
  assert.equal((markup.match(/<img/g)||[]).length,1);
  assert.match(markup,/첫 단락/);
  assert.match(markup,/마지막/);
});
test('phase 3: rich text is rendered as safe React text, not raw HTML',()=>{
  const body='<script>alert("x")</script> 중요한 말';
  const marks=toggleArticleInlineStyle(body,[],'중요한 말',1,'italic');
  const markup=renderToStaticMarkup(
    <ArticleVisualBody body={body} visuals={[]} inlineMarks={marks} printMode/>
  );
  assert.doesNotMatch(markup,/<script>/);
  assert.match(markup,/&lt;script&gt;/);
  assert.match(markup,/font-style:italic[^>]*>중요한 말<\/span>/);
});

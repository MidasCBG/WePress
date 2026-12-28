import type {EditorialArticle} from './personalEditorial';
import type {NewspaperDesign,StoryEdit} from './personalDesign';
import {displayTypoPatches} from './editorProofs';
import {rebaseText} from './articleAppearance';
export function storyForPage(article:EditorialArticle,design:NewspaperDesign):EditorialArticle{
  const edit=design.edits?.[article.id];
  if(edit&&edit.source===article.updatedAtToken)return {...article,...edit};
  const content=displayTypoPatches(article.content,design.proofs?.[article.id]);
  return {...article,content,...(article.appearance?{appearance:rebaseText(article.appearance,'content',article.content,content)}:{})};
}
export function withEdit(design:NewspaperDesign,id:string,edit:StoryEdit|null){
  const edits={...design.edits},proofs={...design.proofs};
  if(edit)edits[id]=edit;else delete edits[id];
  delete proofs[id];
  return {...design,edits,proofs};
}

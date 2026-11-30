import type {EditorialArticle,PaperLayoutItem} from './personalEditorial';
import type {NewspaperDesign} from './personalDesign';
import {validateDesign} from './personalDesign';
import {validateLayout} from './personalEditorial';
import type {NewspaperSlot} from './personalSlots';
import {normalizeArticleAppearance,type ArticleAppearance} from './articleAppearance';
import {activeInlineMarks,type ArticleInlineMark} from './articleInlineFormatting';
import {normalizeParagraphAlignments,type ParagraphAlignment} from './reporterFormatting';

export type SharedArticle={
  id:string;title:string;subtitle:string;content:string;authorName?:string;appearance?:ArticleAppearance;
  inlineMarks?:ArticleInlineMark[];paragraphAlignments?:ParagraphAlignment[];
};
export type SharedPreview={
  masthead:NewspaperDesign['masthead'];fonts:Record<string,number>;inlineMarks?:NewspaperDesign['inlineMarks'];media?:NewspaperDesign['media'];faces?:NewspaperDesign['faces'];ink?:NewspaperDesign['ink'];proofs?:NewspaperDesign['proofs'];articleStyles?:NewspaperDesign['articleStyles'];
  items:PaperLayoutItem[];articles:SharedArticle[];
  baseVersion?:number;
  slots?:Array<Pick<NewspaperSlot,'slotId'|'articleId'|'x'|'y'|'width'|'height'|'page'>>;
};

/** No student identifiers, access tokens, email, internal codes, notes or private photos. */
export function buildSharedPreview(articles:EditorialArticle[],items:PaperLayoutItem[],
  design:NewspaperDesign,slots?:NewspaperSlot[],baseVersion=1,
  bylines:Record<string,string>={}):SharedPreview{
  const visible=articles.filter(a=>a.submitted).slice(0,36);
  const allowed=new Set(visible.map(a=>a.id));
  const placements=validateLayout(items.filter(i=>allowed.has(i.articleId)),allowed);
  const safeDesign=validateDesign({
    ...design,fonts:Object.fromEntries(Object.entries(design.fonts).filter(([id])=>allowed.has(id)))
  },allowed);
  return {
    masthead:safeDesign.masthead,fonts:safeDesign.fonts,media:safeDesign.media||{},faces:safeDesign.faces||{},ink:safeDesign.ink||{},proofs:safeDesign.proofs||{},articleStyles:safeDesign.articleStyles||{},inlineMarks:safeDesign.inlineMarks||{},items:placements,baseVersion,
    ...(slots?.length?{slots:slots.map(({slotId,articleId,x,y,width,height,page})=>({
      slotId,articleId:articleId&&allowed.has(articleId)?articleId:null,x,y,width,height,
      ...(page&&page>1?{page}:{})}))}:{}),
    articles:visible.map(a=>({
      id:a.id,title:a.title.slice(0,200),
      ...(bylines[a.authorUid]?{authorName:bylines[a.authorUid].slice(0,40)}:{}),
      subtitle:a.subtitle.slice(0,250),
      ...(a.appearance?{appearance:normalizeArticleAppearance(a.appearance)}:{}),
      ...(a.inlineMarks?.length?{inlineMarks:activeInlineMarks(a.content.slice(0,1500),a.inlineMarks)}:{}),
      ...(a.paragraphAlignments?.length?{paragraphAlignments:normalizeParagraphAlignments(a.paragraphAlignments)}:{}),
      content:a.content.slice(0,1500)
    }))
  };
}

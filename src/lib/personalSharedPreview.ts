import type {EditorialArticle,PaperLayoutItem} from './personalEditorial';
import type {NewspaperDesign} from './personalDesign';
import {validateDesign} from './personalDesign';
import {validateLayout} from './personalEditorial';
import type {NewspaperSlot} from './personalSlots';
import {normalizeArticleAppearance,type ArticleAppearance} from './articleAppearance';

export type SharedArticle={
  id:string;title:string;subtitle:string;content:string;authorName?:string;updatedAtToken?:string|null;appearance?:ArticleAppearance;
};
export type SharedPreview={
  edits?:NewspaperDesign['edits'];
  masthead:NewspaperDesign['masthead'];fonts:Record<string,number>;inlineMarks?:NewspaperDesign['inlineMarks'];media?:NewspaperDesign['media'];faces?:NewspaperDesign['faces'];ink?:NewspaperDesign['ink'];proofs?:NewspaperDesign['proofs'];articleStyles?:NewspaperDesign['articleStyles'];
  items:PaperLayoutItem[];articles:SharedArticle[];
  baseVersion?:number;
  slots?:Array<Pick<NewspaperSlot,'slotId'|'articleId'|'x'|'y'|'width'|'height'|'page'>>;
};

/** Share only submitted manuscripts. Images are loaded separately by article ID. */
export function buildSharedPreview(articles:EditorialArticle[],items:PaperLayoutItem[],
  design:NewspaperDesign,slots?:NewspaperSlot[],baseVersion=1,
  bylines:Record<string,string>={}):SharedPreview{
  const visible=articles.filter(a=>a.submitted);
  if(visible.length>36)throw Error('한 신문에 공유할 수 있는 기사는 최대 36개입니다. 신문사를 나눠 주세요.');
  const allowed=new Set(visible.map(a=>a.id));
  const placements=validateLayout(items.filter(i=>allowed.has(i.articleId)),allowed);
  const safeDesign=validateDesign({
    ...design,fonts:Object.fromEntries(Object.entries(design.fonts).filter(([id])=>allowed.has(id)))
  },allowed);
  const preview:SharedPreview={
    ...(safeDesign.edits?{edits:safeDesign.edits}:{}),masthead:safeDesign.masthead,fonts:safeDesign.fonts,media:safeDesign.media||{},faces:safeDesign.faces||{},ink:safeDesign.ink||{},proofs:safeDesign.proofs||{},articleStyles:safeDesign.articleStyles||{},inlineMarks:safeDesign.inlineMarks||{},items:placements,baseVersion,
    ...(slots?.length?{slots:slots.map(({slotId,articleId,x,y,width,height,page})=>({
      slotId,articleId:articleId&&allowed.has(articleId)?articleId:null,x,y,width,height,
      ...(page&&page>1?{page}:{})}))}:{}),
    articles:visible.map(a=>({
      id:a.id,updatedAtToken:a.updatedAtToken??null,title:a.title.slice(0,200),
      ...(bylines[a.authorUid]?{authorName:bylines[a.authorUid].slice(0,40)}:{}),
      subtitle:a.subtitle.slice(0,250),
      ...(a.appearance?{appearance:normalizeArticleAppearance(a.appearance)}:{}),
      content:a.content
    }))
  };
  if(new TextEncoder().encode(JSON.stringify(preview)).byteLength>850_000)
    throw Error('공유할 원고가 너무 큽니다. 본문 또는 로고 용량을 줄여 주세요. 원본은 그대로 남아 있습니다.');
  return preview;
}

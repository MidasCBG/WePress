import type {EditorialArticle,PaperLayoutItem} from './personalEditorial';
import type {NewspaperDesign} from './personalDesign';
import {validateDesign} from './personalDesign';
import {validateLayout} from './personalEditorial';

export type SharedArticle={
  id:string;title:string;subtitle:string;content:string;
};
export type SharedPreview={
  masthead:NewspaperDesign['masthead'];fonts:Record<string,number>;
  items:PaperLayoutItem[];articles:SharedArticle[];
};

/** No student identifiers, access tokens, email, internal codes, notes or private photos. */
export function buildSharedPreview(articles:EditorialArticle[],items:PaperLayoutItem[],
  design:NewspaperDesign):SharedPreview{
  const visible=articles.filter(a=>a.submitted&&items.some(item=>item.articleId===a.id))
    .slice(0,12);
  const allowed=new Set(visible.map(a=>a.id));
  const placements=validateLayout(items.filter(i=>allowed.has(i.articleId)),allowed);
  const safeDesign=validateDesign({
    ...design,fonts:Object.fromEntries(Object.entries(design.fonts).filter(([id])=>allowed.has(id)))
  },allowed);
  return {
    masthead:safeDesign.masthead,fonts:safeDesign.fonts,items:placements,
    articles:visible.map(a=>({
      id:a.id,title:a.title.slice(0,200),
      subtitle:a.subtitle.slice(0,250),
      content:a.content.slice(0,1500)
    }))
  };
}

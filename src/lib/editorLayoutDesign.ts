/**
 * Keep article-specific formatting attached only to stories on the saved sheet.
 * A reporter may withdraw/revise an article after it was selected; stale style
 * records must not make teacher saving fail Firebase validation.
 * Does not touch original content, members, student permissions or paper status.
 */
import type {NewspaperDesign} from './personalDesign';

type Placement={articleId:string};

export function designForPlacedArticles(design:NewspaperDesign,items:Placement[]):NewspaperDesign{
  const ids=new Set(items.map(item=>item.articleId));
  const permitted=<T>(map:Record<string,T>|undefined):Record<string,T>=>Object.fromEntries(
    Object.entries(map||{}).filter(([articleId])=>ids.has(articleId))
  );
  return {
    ...design,
    ...(design.edits?{edits:permitted(design.edits)}:{}),
    fonts:permitted(design.fonts),
    media:permitted(design.media),
    faces:permitted(design.faces),
    ink:permitted(design.ink),
    proofs:permitted(design.proofs),
    articleStyles:permitted(design.articleStyles),
    ...(Object.keys(design.inlineMarks||{}).length?{
      inlineMarks:permitted(design.inlineMarks)
    }:{}),
  };
}

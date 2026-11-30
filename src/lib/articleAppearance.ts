import type {CSSProperties} from 'react';
/** Reporter-owned article typography. Strict choices prevent untrusted CSS in shared newspapers. */
export const articleFonts=['serif','sans-serif','monospace'] as const;
export const articleColors=['#111827','#374151','#1d4ed8','#991b1b','#166534'] as const;
export const articleAlignments=['left','center','right','justify'] as const;
export const articleSizes=[80,90,100,110,120,130,140] as const;
export type ArticleAppearance={
  fontFamily:typeof articleFonts[number];
  color:typeof articleColors[number];
  fontSizePct:typeof articleSizes[number];
  textAlign:typeof articleAlignments[number];
};
export const defaultArticleAppearance:ArticleAppearance={
  fontFamily:'serif',color:'#111827',fontSizePct:100,textAlign:'left'
};
export function normalizeArticleAppearance(raw:unknown):ArticleAppearance{
  if(!raw||typeof raw!=='object')return {...defaultArticleAppearance};
  const value=raw as Record<string,unknown>;
  return {
    fontFamily:articleFonts.includes(value.fontFamily as ArticleAppearance['fontFamily'])
      ?value.fontFamily as ArticleAppearance['fontFamily']:defaultArticleAppearance.fontFamily,
    color:articleColors.includes(value.color as ArticleAppearance['color'])
      ?value.color as ArticleAppearance['color']:defaultArticleAppearance.color,
    fontSizePct:articleSizes.includes(value.fontSizePct as ArticleAppearance['fontSizePct'])
      ?value.fontSizePct as ArticleAppearance['fontSizePct']:defaultArticleAppearance.fontSizePct,
    textAlign:articleAlignments.includes(value.textAlign as ArticleAppearance['textAlign'])
      ?value.textAlign as ArticleAppearance['textAlign']:defaultArticleAppearance.textAlign,
  };
}
export function articleAppearanceStyle(raw:unknown):CSSProperties{
  const style=normalizeArticleAppearance(raw);
  return {fontFamily:style.fontFamily,color:style.color,fontSize:style.fontSizePct+'%',textAlign:style.textAlign};
}

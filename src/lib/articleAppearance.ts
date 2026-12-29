import type {CSSProperties} from 'react';
/** Reporter-owned article typography. Strict choices prevent untrusted CSS in shared newspapers. */
export const articleFonts=['serif','sans-serif','monospace'] as const;
export const articleColors=['#111827','#374151','#1d4ed8','#991b1b','#166534'] as const;
export const articleAlignments=['left','center','right','justify'] as const;
export const articleSizes=[80,90,100,110,120,130,140] as const;
export type Part='title'|'subtitle'|'content';
export type Ink={bold?:boolean;italic?:boolean;underline?:boolean;color?:string;fontFamily?:string;fontSizePct?:number};
export type Span=Ink&{start:number;end:number};
export type Section=Ink&{textAlign?:ArticleAppearance['textAlign'];ranges?:Span[]};
export type ArticleAppearance={
  sections?:Partial<Record<Part,Section>>;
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
  const sections=cleanSections(value.sections);
  return {
    ...(sections?{sections}:{}),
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

export function cleanInk(input:any):Ink{
  const style:Ink={};
  for(const key of ['bold','italic','underline'] as const)
    if(typeof input?.[key]==='boolean')style[key]=input[key];
  if(typeof input?.color==='string'&&/^#[0-9a-f]{6}$/i.test(input.color))style.color=input.color;
  if(articleFonts.includes(input?.fontFamily))style.fontFamily=input.fontFamily;
  if(articleSizes.includes(input?.fontSizePct))style.fontSizePct=input.fontSizePct;
  return style;
}
function cleanSections(input:any){
  if(!input||typeof input!=='object')return;
  const sections:NonNullable<ArticleAppearance['sections']>={};
  for(const part of ['title','subtitle','content'] as const){
    const raw=input[part];if(!raw)continue;
    const section:Section=cleanInk(raw);
    if(articleAlignments.includes(raw.textAlign))section.textAlign=raw.textAlign;
    let prev=0;
    if(Array.isArray(raw.ranges))section.ranges=raw.ranges.slice(0,512).flatMap((item:any)=>{
      if(!item||!Number.isInteger(item.start)||!Number.isInteger(item.end)||item.start<prev||item.end<=item.start||item.end>100000)return [];
      prev=item.end;return [{start:item.start,end:item.end,...cleanInk(item)}];
    });
    sections[part]=section;
  }
  return sections;
}
export function inkStyle(ink:Section):CSSProperties{
  return {fontFamily:ink.fontFamily,color:ink.color,fontSize:ink.fontSizePct?ink.fontSizePct+'%':undefined,
    fontWeight:ink.bold==null?undefined:ink.bold?'bold':'normal',fontStyle:ink.italic==null?undefined:ink.italic?'italic':'normal',
    textDecoration:ink.underline==null?undefined:ink.underline?'underline':'none',textAlign:ink.textAlign};
}
export function sectionStyle(appearance:ArticleAppearance|undefined,part:Part):CSSProperties{
  if(!appearance)return {};
  const {sections,...base}=normalizeArticleAppearance(appearance);
  const result=inkStyle({...base,...sections?.[part]});
  if(part==='title')result.fontSize=1.22*(sections?.title?.fontSizePct??base.fontSizePct)+'%';
  if(part==='subtitle')result.fontSize=.9*(sections?.subtitle?.fontSizePct??base.fontSizePct)+'%';
  return result;
}
// Split at both boundaries to preserve other decorations across overlapping selections.
export function formatPart(style:ArticleAppearance,part:Part,start:number,end:number,patch:Section):ArticleAppearance{
  const section={...style.sections?.[part]};
  if(end<=start||patch.textAlign){
    Object.assign(section,patch);
    section.ranges=section.ranges?.flatMap(s=>{
      const next={...s};for(const key of Object.keys(patch))delete (next as any)[key];
      return Object.keys(next).length>2?[next]:[];
    })||[];
  }else{
    const before=section.ranges||[],cuts=[...new Set([start,end,...before.flatMap(s=>[s.start,s.end])])].sort((a,b)=>a-b);
    const spans:Span[]=[];
    cuts.slice(1).forEach((b,i)=>{
      const a=cuts[i],old=before.find(v=>v.start<=a&&v.end>=b);
      const next=cleanInk({...old,...(a>=start&&b<=end?patch:{})});
      if(!Object.keys(next).length)return;
      const last=spans.at(-1);
      if(last&&last.end===a&&JSON.stringify(cleanInk(last))===JSON.stringify(next))last.end=b;
      else spans.push({...next,start:a,end:b});
    });
    if(spans.length>512)throw Error('부분 서식이 많아요. 같은 모양의 구절을 묶어서 적용해 주세요.');
    section.ranges=spans;
  }
  return {...style,sections:{...style.sections,[part]:section}};
}
export function rebaseText(style:ArticleAppearance,part:Part,old:string,value:string){
  const section=style.sections?.[part];if(!section?.ranges?.length||old===value)return style;
  let first=0,tail=0;
  while(first<old.length&&old[first]===value[first])first++;
  while(tail<Math.min(old.length,value.length)-first&&old[old.length-1-tail]===value[value.length-1-tail])tail++;
  const delta=value.length-old.length;
  const ranges=section.ranges.flatMap(s=>{
    if(s.end<=first)return [s];
    if(s.start>=old.length-tail)return [{...s,start:s.start+delta,end:s.end+delta}];
    const start=Math.min(s.start,first),end=s.end>=old.length-tail?s.end+delta:first;
    return end>start?[{...s,start,end}]:[];
  });
  return {...style,sections:{...style.sections,[part]:{...section,ranges}}};
}

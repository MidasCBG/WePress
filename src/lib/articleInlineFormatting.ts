/** Roadmap phase 3: non-destructive, plain-text inline styling for submitted articles.
 * The text stays in its original Firestore article. Only validated offset/anchor
 * ranges are stored in the editor design, so print and preview agree.
 * Stale anchors are deliberately ignored rather than formatting the wrong text.
 */
export type InlineStyleKey='bold'|'italic'|'underline';
export const INLINE_FONTS=['sans-serif','serif','Georgia','monospace','Noto Serif KR'] as const;
export type InlineFont=(typeof INLINE_FONTS)[number];
export type ArticleInlineMark={
  start:number;end:number;anchor:string;
  bold?:boolean;italic?:boolean;underline?:boolean;
  /** Optional per-phrase font and relative size; inherited font/size when absent. */
  fontFace?:InlineFont;sizePct?:number;color?:string;
};
export type ArticleTextRun={
  start:number;end:number;text:string;
  style:Pick<ArticleInlineMark,'bold'|'italic'|'underline'|'fontFace'|'sizePct'|'color'>|null;
};
export const MAX_INLINE_MARKS=24;
export const MAX_INLINE_ANCHOR_CHARS=120;
export const MAX_INLINE_ARTICLE_CHARS=1500;

const styleKeys:InlineStyleKey[]=['bold','italic','underline'];
const nonempty=(mark:ArticleInlineMark)=>styleKeys.some(key=>mark[key]===true)||!!mark.fontFace||mark.sizePct!==undefined||!!mark.color;

/** Reject malformed or overlapping ranges before they reach Firestore. */
export function validateArticleInlineMarks(input:unknown):ArticleInlineMark[]{
  if(!Array.isArray(input)||input.length>MAX_INLINE_MARKS)
    throw Error('기사의 부분 서식은 최대 24개까지 지정할 수 있습니다.');
  const marks:ArticleInlineMark[]=input.map(raw=>{
    if(!raw||typeof raw!=='object'||Array.isArray(raw))
      throw Error('기사의 부분 서식 형식이 잘못되었습니다.');
    const item=raw as ArticleInlineMark;
    if(!Number.isInteger(item.start)||!Number.isInteger(item.end)||
      item.start<0||item.end<=item.start||item.end>MAX_INLINE_ARTICLE_CHARS||
      typeof item.anchor!=='string'||item.anchor.length<1||
      item.anchor.length>MAX_INLINE_ANCHOR_CHARS||
      item.anchor.length!==item.end-item.start||
      item.anchor.includes('\n')||!nonempty(item)||styleKeys.some(key=>
        item[key]!==undefined&&typeof item[key]!=='boolean')||
      (item.fontFace!==undefined&&!INLINE_FONTS.includes(item.fontFace))||
      (item.color!==undefined&&!['#111827','#374151','#1d4ed8','#991b1b','#166534'].includes(item.color))||
      (item.sizePct!==undefined&&(!Number.isInteger(item.sizePct)||
        item.sizePct<80||item.sizePct>150||item.sizePct%10!==0)))
      throw Error('부분 서식의 위치·길이·글자 효과를 확인해 주세요.');
    return {start:item.start,end:item.end,anchor:item.anchor,
      ...(item.bold===true?{bold:true}:{}),
      ...(item.italic===true?{italic:true}:{}),
      ...(item.underline===true?{underline:true}:{}),
      ...(item.fontFace?{fontFace:item.fontFace}:{}),
      ...(item.color?{color:item.color}:{}),
      ...(item.sizePct!==undefined?{sizePct:item.sizePct}:{})};
  }).sort((a,b)=>a.start-b.start||a.end-b.end);
  for(let i=1;i<marks.length;i++)if(marks[i].start<marks[i-1].end)
    throw Error('부분 서식 구간이 겹칩니다. 구절을 다시 선택해 주세요.');
  return marks;
}
/** Show only marks that still point to the same exact characters. */
export function activeInlineMarks(body:string,marks:ArticleInlineMark[]|undefined):ArticleInlineMark[]{
  const safe:ArticleInlineMark[]=[];
  for(const raw of (Array.isArray(marks)?marks:[])){
    try{
      const mark=validateArticleInlineMarks([raw])[0];
      if(mark.end<=body.length && body.slice(mark.start,mark.end)===mark.anchor &&
        !safe.some(old=>mark.start<old.end&&old.start<mark.end))safe.push(mark);
    }catch{/* Missing or outdated marks never alter student text. */}
  }
  return safe.sort((a,b)=>a.start-b.start);
}
/** Plain text pieces, with exact UTF-16 offsets shared by editor and print. */
export function articleTextRuns(body:string,marks:ArticleInlineMark[]|undefined,
  from=0,to=body.length):ArticleTextRun[]{
  const begin=Math.max(0,Math.min(body.length,Math.trunc(from)));
  const end=Math.max(begin,Math.min(body.length,Math.trunc(to)));
  if(begin===end)return [];
  const boundaries=new Set([begin,end]);
  const active=activeInlineMarks(body,marks).filter(mark=>mark.end>begin&&mark.start<end);
  active.forEach(mark=>{
    boundaries.add(Math.max(begin,mark.start));
    boundaries.add(Math.min(end,mark.end));
  });
  const sorted=[...boundaries].sort((a,b)=>a-b);
  return sorted.slice(0,-1).map((start,index)=>{
    const stop=sorted[index+1];
    const mark=active.find(item=>item.start<=start&&item.end>=stop);
    return {start,end:stop,text:body.slice(start,stop),
      style:mark?{bold:mark.bold,italic:mark.italic,underline:mark.underline,
        fontFace:mark.fontFace,sizePct:mark.sizePct,color:mark.color}:null};
  });
}
/** Find the requested occurrence instead of guessing when text repeats. */
export function inlineMatchRange(body:string,phrase:string,occurrence=1):{start:number;end:number}{
  const text=phrase.trim();
  if(!text||text.length>MAX_INLINE_ANCHOR_CHARS||text.includes('\n'))
    throw Error('서식을 적용할 한 줄 구절을 1~120자로 입력해 주세요.');
  if(!Number.isInteger(occurrence)||occurrence<1||occurrence>50)
    throw Error('동일 구절의 순서를 확인해 주세요.');
  let cursor=0;
  for(let index=1;index<=occurrence;index++){
    const at=body.indexOf(text,cursor);
    if(at<0)throw Error('기사 본문에서 지정한 구절을 찾을 수 없습니다.');
    if(index===occurrence){
      if(at+text.length>MAX_INLINE_ARTICLE_CHARS)
        throw Error('부분 서식은 본문 앞 1,500자까지 적용할 수 있습니다.');
      return {start:at,end:at+text.length};
    }
    cursor=at+text.length;
  }
  throw Error('구절을 찾을 수 없습니다.');
}
/** Toggle a style while keeping other styles and rejecting ambiguous overlaps. */
export function toggleArticleInlineStyle(
  body:string,input:ArticleInlineMark[]|undefined,phrase:string,
  occurrence:number,key:InlineStyleKey
):ArticleInlineMark[]{
  if(!styleKeys.includes(key))throw Error('지원하지 않는 서식입니다.');
  const range=inlineMatchRange(body,phrase,occurrence);
  const existing=activeInlineMarks(body,input);
  if(existing.some(mark=>range.start<mark.end&&mark.start<range.end &&
      (mark.start!==range.start||mark.end!==range.end)))
    throw Error('서식 구간이 겹칩니다. 기존 구절 서식을 해제하거나 범위를 조정해 주세요.');
  const previous=existing.find(mark=>mark.start===range.start&&mark.end===range.end);
  const next:ArticleInlineMark={...range,anchor:body.slice(range.start,range.end),
    ...(previous||{})};
  if(next[key]===true)delete next[key];
  else next[key]=true;
  return validateArticleInlineMarks([
    ...existing.filter(mark=>mark!==previous),
    ...(nonempty(next)?[next]:[])
  ]);
}

/** Apply an approved font or relative size to an exact phrase, preserving other effects.
 * Empty font/100% size remove only that appearance setting.
 */
export function setArticleInlineAppearance(
  body:string,input:ArticleInlineMark[]|undefined,phrase:string,
  occurrence:number,patch:{fontFace?:InlineFont|null;sizePct?:number|null}
):ArticleInlineMark[]{
  if(patch.fontFace!==undefined&&patch.fontFace!==null&&!INLINE_FONTS.includes(patch.fontFace))
    throw Error('지원하지 않는 글꼴입니다.');
  if(patch.sizePct!==undefined&&patch.sizePct!==null&&patch.sizePct!==100&&
    (!Number.isInteger(patch.sizePct)||patch.sizePct<80||patch.sizePct>150||
    patch.sizePct%10!==0))throw Error('구절 크기는 80~150% 범위에서 10% 단위로 지정해 주세요.');
  const range=inlineMatchRange(body,phrase,occurrence);
  const existing=activeInlineMarks(body,input);
  if(existing.some(mark=>range.start<mark.end&&mark.start<range.end&&
    (mark.start!==range.start||mark.end!==range.end)))
    throw Error('서식 구간이 겹칩니다. 기존 구절 서식을 해제하거나 범위를 조정해 주세요.');
  const previous=existing.find(mark=>mark.start===range.start&&mark.end===range.end);
  const next:ArticleInlineMark={...range,anchor:body.slice(range.start,range.end),
    ...(previous||{})};
  if(patch.fontFace!==undefined){
    if(patch.fontFace===null)delete next.fontFace;
    else next.fontFace=patch.fontFace;
  }
  if(patch.sizePct!==undefined){
    if(patch.sizePct===null||patch.sizePct===100)delete next.sizePct;
    else next.sizePct=patch.sizePct;
  }
  return validateArticleInlineMarks([
    ...existing.filter(mark=>mark!==previous),
    ...(nonempty(next)?[next]:[])
  ]);
}

import {articleAlignments,articleColors,articleFonts,articleSizes,type ArticleAppearance} from './articleAppearance';
import {activeInlineMarks,validateArticleInlineMarks,MAX_INLINE_ANCHOR_CHARS,type ArticleInlineMark} from './articleInlineFormatting';

export type ParagraphAlignment={index:number;align:ArticleAppearance['textAlign']};
export type ArticleTextSelection={start:number;end:number;paragraph:number};

export function normalizeParagraphAlignments(raw:unknown):ParagraphAlignment[]{
  if(!Array.isArray(raw))return [];
  const result:ParagraphAlignment[]=[];
  for(const item of raw.slice(0,100)){
    if(item&&Number.isInteger(item.index)&&item.index>=0&&item.index<100&&
      articleAlignments.includes(item.align)&&!result.some(p=>p.index===item.index))
      result.push({index:item.index,align:item.align});
  }
  return result.sort((a,b)=>a.index-b.index);
}
export function paragraphForOffset(body:string,offset:number):number{
  const bounded=Math.max(0,Math.min(body.length,Math.trunc(offset)));
  return body.slice(0,bounded).split('\n').length-1;
}
export function currentParagraphRange(body:string,index:number){
  const lines=body.split('\n');
  const line=Math.max(0,Math.min(lines.length-1,index));
  let start=0;
  for(let i=0;i<line;i++)start+=lines[i].length+1;
  return {start,end:start+lines[line].length};
}
export function setParagraphAlignment(body:string,alignments:ParagraphAlignment[],
  selection:ArticleTextSelection,align:ParagraphAlignment['align']):ParagraphAlignment[]{
  if(!articleAlignments.includes(align))throw Error('지원하지 않는 정렬 방식입니다.');
  const start=Math.max(0,Math.min(body.length,selection.start));
  const end=Math.max(start,Math.min(body.length,selection.end));
  const from=paragraphForOffset(body,start);
  const to=paragraphForOffset(body,end>start?end-1:start);
  const next=new Map(normalizeParagraphAlignments(alignments).map(x=>[x.index,x.align]));
  for(let i=from;i<=to;i++)next.set(i,align);
  return normalizeParagraphAlignments([...next].map(([index,value])=>({index,align:value})));
}
/** Keep formatting attached to its text when edits occur before it. Never attach
 * old marks to unrelated replacements. Anchors are revalidated on every read. */
export function rebaseWriterMarks(before:string,after:string,marks:ArticleInlineMark[]):ArticleInlineMark[]{
  if(before===after)return activeInlineMarks(before,marks);
  let prefix=0;
  while(prefix<before.length&&prefix<after.length&&before[prefix]===after[prefix])prefix++;
  let suffix=0;
  while(suffix<before.length-prefix&&suffix<after.length-prefix&&
        before[before.length-1-suffix]===after[after.length-1-suffix])suffix++;
  const oldEnd=before.length-suffix,delta=after.length-before.length;
  const moved:ArticleInlineMark[]=[];
  for(const mark of activeInlineMarks(before,marks)){
    let start=mark.start,end=mark.end;
    if(mark.end<=prefix){/* unchanged left */}
    else if(mark.start>=oldEnd){start+=delta;end+=delta;}
    else if(mark.start<=prefix&&mark.end>=oldEnd){
      // Insertion or replacement within a single styled span inherits its style.
      end+=delta;
    }else continue;
    if(start<0||end>after.length||end<=start||end-start>MAX_INLINE_ANCHOR_CHARS||
      after.slice(start,end).includes('\n'))continue;
    moved.push({...mark,start,end,anchor:after.slice(start,end)});
  }
  try{return validateArticleInlineMarks(moved);}catch{return activeInlineMarks(after,moved);}
}
export function rebaseParagraphAlignments(before:string,after:string,input:ParagraphAlignment[]):ParagraphAlignment[]{
  const marks=normalizeParagraphAlignments(input);
  if(before===after)return marks;
  let prefix=0;
  while(prefix<before.length&&prefix<after.length&&before[prefix]===after[prefix])prefix++;
  let suffix=0;
  while(suffix<before.length-prefix&&suffix<after.length-prefix&&before[before.length-1-suffix]===after[after.length-1-suffix])suffix++;
  const oldTail=before.length-suffix,newTail=after.length-suffix;
  const oldFirst=paragraphForOffset(before,prefix);
  const oldLast=paragraphForOffset(before,oldTail);
  const newLast=paragraphForOffset(after,newTail);
  const delta=newLast-oldLast;
  const next=marks.map(m=>m.index>oldLast?{...m,index:m.index+delta}:m)
    .filter(m=>m.index>=0&&m.index<after.split('\n').length);
  return normalizeParagraphAlignments(next);
}
type TextPatch={fontFamily?:ArticleAppearance['fontFamily'];fontSizePct?:ArticleAppearance['fontSizePct'];color?:ArticleAppearance['color']};
export function setWriterTextStyle(body:string,input:ArticleInlineMark[],
  selection:ArticleTextSelection,patch:TextPatch):ArticleInlineMark[]{
  if(patch.fontFamily!==undefined&&!articleFonts.includes(patch.fontFamily))throw Error('지원하지 않는 글꼴입니다.');
  if(patch.fontSizePct!==undefined&&!articleSizes.includes(patch.fontSizePct))throw Error('지원하지 않는 글자 크기입니다.');
  if(patch.color!==undefined&&!articleColors.includes(patch.color))throw Error('지원하지 않는 글자 색입니다.');
  const rawStart=Math.max(0,Math.min(body.length,selection.start));
  const rawEnd=Math.max(rawStart,Math.min(body.length,selection.end));
  const paragraph=currentParagraphRange(body,selection.paragraph);
  const start=rawStart===rawEnd?paragraph.start:rawStart;
  const end=rawStart===rawEnd?paragraph.end:rawEnd;
  if(start===end)throw Error('서식을 지정할 글자를 입력하거나 선택해 주세요.');
  const existing=activeInlineMarks(body,input);
  const cuts=new Set<number>([0,body.length,start,end]);
  for(const m of existing){cuts.add(m.start);cuts.add(m.end);}
  for(let i=0;i<body.length;i++)if(body[i]==='\n'){cuts.add(i);cuts.add(i+1);}
  const bounds=[...cuts].sort((a,b)=>a-b);
  const output:ArticleInlineMark[]=[];
  const add=(from:number,to:number,style:Omit<ArticleInlineMark,'start'|'end'|'anchor'>)=>{
    const nonempty=style.bold||style.italic||style.underline||
      style.fontFace!==undefined||style.sizePct!==undefined||style.color!==undefined;
    if(!nonempty||from===to)return;
    for(let i=from;i<to;i+=MAX_INLINE_ANCHOR_CHARS){
      const last=Math.min(to,i+MAX_INLINE_ANCHOR_CHARS);
      output.push({start:i,end:last,anchor:body.slice(i,last),...style});
    }
  };
  for(let i=0;i<bounds.length-1;i++){
    const from=bounds[i],to=bounds[i+1];
    if(from>=to||body[from]==='\n')continue;
    const prior=existing.find(mark=>mark.start<=from&&mark.end>=to);
    const style:Omit<ArticleInlineMark,'start'|'end'|'anchor'>=prior?{
      ...(prior.bold?{bold:true}:{}),...(prior.italic?{italic:true}:{}),
      ...(prior.underline?{underline:true}:{}),
      ...(prior.fontFace?{fontFace:prior.fontFace}:{}),
      ...(prior.sizePct!==undefined?{sizePct:prior.sizePct}:{}),
      ...(prior.color?{color:prior.color}:{})
    }:{};
    if(from>=start&&to<=end){
      if(patch.fontFamily!==undefined)style.fontFace=patch.fontFamily;
      if(patch.fontSizePct!==undefined)style.sizePct=patch.fontSizePct;
      if(patch.color!==undefined)style.color=patch.color;
    }
    add(from,to,style);
  }
  // Recombine adjacent equal-style pieces without crossing a paragraph or anchor cap.
  const combined:ArticleInlineMark[]=[];
  for(const m of output){
    const prev=combined.at(-1);
    const same=prev&&prev.end===m.start&&prev.anchor.length+m.anchor.length<=MAX_INLINE_ANCHOR_CHARS&&
      JSON.stringify({...prev,start:0,end:0,anchor:''})===JSON.stringify({...m,start:0,end:0,anchor:''});
    if(same){prev.end=m.end;prev.anchor+=m.anchor;}else combined.push({...m});
  }
  return validateArticleInlineMarks(combined);
}

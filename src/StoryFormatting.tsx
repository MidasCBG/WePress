import React from 'react';
import {Bold,Italic,Underline} from 'lucide-react';
import {articleFonts,articleSizes,articleAlignments,formatPart,inkStyle,type ArticleAppearance,type Part,type Section,type Span} from './lib/articleAppearance';

export function styledText(value:string,ranges:Span[]=[],offset=0){
  let pos=0;const out:React.ReactNode[]=[];
  for(const s of ranges){
    const a=Math.max(0,s.start-offset),b=Math.min(value.length,s.end-offset);
    if(b<=a)continue;
    out.push(value.slice(pos,a),<span key={a} style={inkStyle(s)}>{value.slice(a,b)}</span>);pos=b;
  }
  out.push(value.slice(pos));return out;
}
export const startSelection={part:'content' as Part,start:0,end:0};
export function bodySelection(body:string){
  const selection=window.getSelection();
  if(!selection?.rangeCount)return;
  const range=selection.getRangeAt(0);
  const at=(node:Node,offset:number)=>{
    const paragraph=(node instanceof Element?node:node.parentElement)?.closest<HTMLElement>('[data-article-paragraph]');
    if(!paragraph)return;
    const prefix=document.createRange();prefix.selectNodeContents(paragraph);prefix.setEnd(node,offset);
    return body.split('\n').slice(0,Number(paragraph.dataset.articleParagraph)).reduce((n,s)=>n+s.length+1,0)+prefix.toString().length;
  };
  const start=at(range.startContainer,range.startOffset),end=at(range.endContainer,range.endOffset);
  if(start!=null&&end!=null)return {...startSelection,start,end};
}
export function StoryFormatting({style,selection,setSelection,onChange,disabled}:{
  style:ArticleAppearance;selection:typeof startSelection;setSelection:(s:typeof startSelection)=>void;
  onChange:(v:ArticleAppearance)=>void;disabled:boolean
}){
  const {part,start,end}=selection,section=style.sections?.[part];
  const current={bold:part!=='content',...style,...section,...section?.ranges?.find(s=>s.start<=start&&s.end>=end)};
  const [warning,warn]=React.useState('');
  const change=(patch:Section)=>{try{onChange(formatPart(style,part,start,end,patch));warn('');}catch(e:any){warn(e.message);}};
  const parts={title:'표제',subtitle:'부제',content:'본문'};
  return <fieldset disabled={disabled} className="story-format" aria-label="기사 글꼴과 문단 모양">
    <div>{(Object.keys(parts) as Part[]).map(key=><button type="button" key={key} aria-pressed={key===part}
      onClick={()=>setSelection({...startSelection,part:key})}>{parts[key]}</button>)}
      <strong role="status">{parts[part]} · {end>start?'선택한 '+(end-start)+'자':'전체'}</strong></div>
    <div>
      <select aria-label="글꼴" value={current.fontFamily} onChange={e=>change({fontFamily:e.target.value})}>
        {articleFonts.map((f,i)=><option key={f} value={f}>{['명조체','고딕체','고정폭'][i]}</option>)}</select>
      <button type="button" aria-label="글자 작게" disabled={current.fontSizePct<=articleSizes[0]} onMouseDown={e=>e.preventDefault()} onClick={()=>change({fontSizePct:current.fontSizePct-10})}>−</button>
      <select aria-label="글자 크기" value={current.fontSizePct} onChange={e=>change({fontSizePct:Number(e.target.value)})}>
        {articleSizes.map(s=><option key={s} value={s}>{s}%</option>)}</select>
      <button type="button" aria-label="글자 크게" disabled={current.fontSizePct>=140} onMouseDown={e=>e.preventDefault()} onClick={()=>change({fontSizePct:current.fontSizePct+10})}>＋</button>
      {([['bold','굵게',Bold],['italic','기울임',Italic],['underline','밑줄',Underline]] as const).map(([key,label,Icon])=>
        <button key={key} type="button" title={label} aria-label={label} aria-pressed={!!current[key]}
          onMouseDown={e=>e.preventDefault()} onClick={()=>change({[key]:!current[key]})}><Icon size={16}/></button>)}
      <select aria-label="영역 정렬" value={current.textAlign} onChange={e=>change({textAlign:e.target.value as Section['textAlign']})}>
        {articleAlignments.map((a,i)=><option key={a} value={a}>{['왼쪽','가운데','오른쪽','양쪽'][i]}</option>)}</select>
      {['#111827','#b91c1c','#c2410c','#166534','#1d4ed8','#7e22ce'].map((color,i)=>
        <button type="button" key={color} className="ink-swatch" aria-label={['검정','빨강','주황','초록','파랑','보라'][i]}
          onMouseDown={e=>e.preventDefault()} onClick={()=>change({color})} style={{background:color}}/>)}
      <input type="color" aria-label="색상 팔레트" value={current.color} onChange={e=>change({color:e.target.value})}/>
    </div>

    {warning&&<p role="alert">{warning}</p>}
  </fieldset>;
}

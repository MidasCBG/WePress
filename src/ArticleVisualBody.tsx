import {useMediaMove} from './MediaMove';
import {MediaFrame,type MediaFocus} from './MediaFrame';
import {styledText} from './StoryFormatting';
import {inkStyle,type Span} from './lib/articleAppearance';
import React from 'react';
import {
  defaultImagePosition,paragraphs,type ArticleImagePosition,type ArticleImagePositionMap
} from './lib/articleImagePositions';
import type {MediaPlacement} from './lib/personalDesign';
import {articleTextRuns,type ArticleInlineMark} from './lib/articleInlineFormatting';

function placeCaret(node:HTMLElement,offset:number){
  const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
  let part=walker.nextNode();
  while(part){const size=part.textContent?.length||0;
    if(offset<=size){window.getSelection()?.collapse(part,offset);return;}
    offset-=size;part=walker.nextNode();
  }
  window.getSelection()?.collapse(node,node.childNodes.length);
}
/** A plain-text paragraph edited in place. All text remains in the legacy
 * article.content field: no HTML is stored, and image locations stay in their
 * existing stable paragraph-anchor records. */
export function EditableArticleParagraph({value,index,offsetStart,spans,onEdit,onSplit,onMerge,onCaret,heading,printMode,marks=[]}:{
  heading?:'title'|'subtitle';printMode?:boolean;marks?:ArticleInlineMark[];
  value:string;index:number;offsetStart:number;spans:Span[];
  onEdit:(index:number,text:string)=>void;
  onSplit:(index:number,offset:number)=>void;
  onMerge:(index:number)=>void;
  onCaret:(index:number)=>void;
}){
  const ref=React.useRef<HTMLParagraphElement|null>(null);
  const composing=React.useRef(false);
  const [composition,setComposition]=React.useState(0);
  const key=JSON.stringify([spans,marks]);
  React.useLayoutEffect(()=>{
    const node=ref.current;if(!node||composing.current)return;
    if(node.textContent===value&&!spans.length&&!marks.length&&!node.querySelector('span'))return;
    const focused=document.activeElement===node,caret=focused?offset():0;
    const nodes:Node[]=[];
    const segments=marks.length?articleTextRuns(value,marks):[{start:0,end:value.length,text:value,style:null}];
    for(const seg of segments){
      const children:Node[]=[];
      let pos=seg.start;
      for(const span of spans){
        const start=Math.max(seg.start,span.start-offsetStart),end=Math.min(seg.end,span.end-offsetStart);
        if(end<=start)continue;
        if(pos<start)children.push(document.createTextNode(value.slice(pos,start)));
        const el=document.createElement('span');el.textContent=value.slice(start,end);
        Object.assign(el.style,inkStyle(span));children.push(el);pos=end;
      }
      if(pos<seg.end)children.push(document.createTextNode(value.slice(pos,seg.end)));
      if(seg.style){
        const outer=document.createElement('span');
        Object.assign(outer.style,inkStyle({...seg.style,fontFamily:seg.style.fontFace,fontSizePct:seg.style.sizePct}));
        outer.append(...children);nodes.push(outer);
      }else nodes.push(...children);
    }
    node.replaceChildren(...nodes);
    if(focused)placeCaret(node,caret);
  },[value,key,offsetStart,composition]);
  const offset=()=>{
    const node=ref.current;const selection=window.getSelection();
    if(!node||!selection||!selection.rangeCount||!node.contains(selection.anchorNode))return 0;
    const range=selection.getRangeAt(0).cloneRange();
    range.selectNodeContents(node);range.setEnd(selection.anchorNode!,selection.anchorOffset);
    return range.toString().length;
  };
  const Tag=heading?'span':'p';
  return <Tag ref={ref} contentEditable suppressContentEditableWarning
    role="textbox" aria-multiline={!heading} aria-label={heading?(heading==='title'?'기사 제목':'기사 부제목'):'기사 본문 '+(index+1)+'번째 문단'}
    data-article-paragraph={heading?undefined:index} data-story-part={heading}
    spellCheck={true}
    onCompositionStart={()=>{composing.current=true;}}
    onCompositionEnd={()=>{composing.current=false;setComposition(n=>n+1);}}
    onFocus={()=>onCaret(index)}
    onClick={()=>onCaret(index)}
    onKeyUp={()=>onCaret(index)}
    onInput={event=>{onCaret(index);onEdit(index,event.currentTarget.textContent||'');}}
    onKeyDown={event=>{
      if(event.nativeEvent.isComposing)return;
      if(event.key==='Enter'){
        event.preventDefault();if(!heading)onSplit(index,offset());else event.currentTarget.blur();
      }else if(event.key==='Backspace'&&index>0&&window.getSelection()?.isCollapsed&&offset()===0){
        event.preventDefault();onMerge(index);
      }
    }}
    onPaste={event=>{
      event.preventDefault();
      const text=event.clipboardData.getData('text/plain');
      const selection=window.getSelection();
      if(!selection||!selection.rangeCount)return;
      const range=selection.getRangeAt(0);range.deleteContents();
      range.insertNode(document.createTextNode(text.replace(/\r\n?/g,'\n')));
      range.collapse(false);selection.removeAllRanges();selection.addRange(range);
      const updated=event.currentTarget.textContent||'';
      onEdit(index,updated);onCaret(index);
    }}
    className={printMode?"wp-live-text":"whitespace-pre-wrap break-words outline-none min-h-[1.5em] rounded-sm focus:bg-amber-50 focus:ring-1 focus:ring-amber-300 leading-relaxed empty:before:content-['기사_내용을_입력하세요'] empty:before:text-slate-400"}/>;
}
export type ArticleVisual={key:string;src:string;title:string};
export type ArticleVisualsProps={
  body:string;visuals:ArticleVisual[];inlineMarks?:ArticleInlineMark[];spans?:Span[];
  positions?:ArticleImagePositionMap;
  widthStyles?:Record<string,MediaPlacement>;
  editable?:boolean;
  onPositionChange?:(item:ArticleImagePosition)=>void;
  onMediaMove?:(items:ArticleImagePosition[])=>void;
  /** Reporter-only in-place editor, reusing plain-text article storage. */
  onBodyChange?:(text:string)=>void;
  onCaretParagraph?:(index:number)=>void;
  mediaKey?:string|null;onMediaFocus?:(item:MediaFocus)=>void;
  onMediaResize?:(item:MediaFocus,width:number)=>void;
  compact?:boolean;
  printMode?:boolean;
  printMaxHeight?:string;
};

/** One renderer for journalist, student editor, teacher, and final print.
 * No automatic image rearrangement is performed when the article box resizes.
 */
export default function ArticleVisualBody({
  body,visuals,mediaKey,onMediaFocus,onMediaResize,inlineMarks=[],spans=[],positions={},widthStyles={},editable=false,onPositionChange,onMediaMove,onBodyChange,onCaretParagraph,compact=false,printMode=false,printMaxHeight='18mm'
}:ArticleVisualsProps){
  const renderText=(from:number,to:number)=>articleTextRuns(body,inlineMarks,from,to).map(run=>
    run.style?<span key={run.start} style={{
      fontWeight:run.style.bold?'bold':undefined,
      fontStyle:run.style.italic?'italic':undefined,
      textDecoration:run.style.underline?'underline':undefined,
      fontFamily:run.style.fontFace||undefined,
      fontSize:run.style.sizePct?run.style.sizePct+'%':undefined
    }}>{styledText(run.text,spans,run.start)}</span>:<React.Fragment key={run.start}>{styledText(run.text,spans,run.start)}</React.Fragment>
  );
  const root=React.useRef<HTMLDivElement>(null);
  const startMove=useMediaMove(root,!!onMediaMove);
  const [preview,setPreview]=React.useState<{key:string;width:number}|null>(null);
  React.useEffect(()=>{if(!onMediaResize&&!editable)setPreview(null);},[!!onMediaResize,editable]);
  // Plain-text articles should keep the original one-paragraph print model.
  // Wrapping every line in extra block elements can cause false clipping in
  // short newspaper slots despite the contents being unchanged.
  if(!visuals.length&&!editable&&!onBodyChange){
    return <p className={printMode?'wepress-print-copy':'whitespace-pre-wrap break-words'}>{renderText(0,body.length)}</p>;
  }
  const parts=paragraphs(body);
  // Compute paragraph offsets once, including each separating newline.
  let offset=0;
  const starts=parts.map(part=>{
    const start=offset;
    offset+=part.length+1;
    return start;
  });
  const positioned=visuals.map((item,index)=>{
    const saved=positions[item.key]||defaultImagePosition(item.key,body);
    const style=widthStyles[item.key];
    const at=Math.max(0,Math.min(parts.length,style?.afterParagraph??saved.afterParagraph));
    const position:ArticleImagePosition={...saved,afterParagraph:at,
      width:style?.width??saved.width,side:style?.flow?style.align:saved.side,flow:style?.flow??saved.flow,
      line:Math.min(style?.line??saved.line??0,parts[at]?.length??0),
      offsetPct:style?.offsetPct??saved.offsetPct,order:style?.order??saved.order};
    return {...item,position,order:widthStyles[item.key]?.order??saved.order??index,origin:index};
  });
  const sortedAt=(at:number)=>positioned.filter(item=>item.position.afterParagraph===at)
    .sort((a,b)=>a.order-b.order||a.origin-b.origin);
  const move=(next:ArticleImagePosition,before?:string)=>{
    if(!onMediaMove)return;
    const stack=sortedAt(next.afterParagraph).filter(i=>i.key!==next.key);
    const index=stack.findIndex(i=>i.key===before);
    const ordered=stack.map(i=>i.position);
    ordered.splice(index<0?ordered.length:index,0,next);
    onMediaMove(ordered.map((item,order)=>({...item,order})));
  };
  const imageCard=(item:typeof positioned[number])=>{
    const pos=item.position,row=pos.flow==='ROW';
    const width=preview?.key===item.key?preview.width:pos.width;
    const focusItem:MediaFocus={key:item.key,title:item.title,position:{...pos,width}};
    const resize=onMediaResize||editable&&onPositionChange;
    const active=!!resize&&mediaKey===item.key;
    const line=pos.line||0;
    const gap=printMode?0:pos.gap;
    const style:React.CSSProperties=row?{clear:'both',width:'100%',paddingTop:gap,paddingBottom:gap,paddingLeft:gap,paddingRight:gap}:{
      float:pos.side,width:width+'%',maxWidth:'calc(100% - '+gap+'px)',
      margin:pos.side==='left'?gap+'px '+gap+'px '+gap+'px 0':gap+'px 0 '+gap+'px '+gap+'px'
    };
    // A transparent part of the float leaves the beginning of a long paragraph
    // untouched. Never split editable text or introduce artificial newlines.
    if(line){
      const lead=line+'lh';
      // Blink rounds line boxes and shape edges independently at fractional zoom.
      // Keep the preceding line clear of the exclusion by one CSS pixel.
      Object.assign(style,{float:row?'left':pos.side,paddingTop:lead,shapeOutside:'inset(calc('+lead+' + 1px) 0 0 0)'});
    }
    return <figure key={item.key} data-picture={item.key} data-slot={pos.afterParagraph} data-line={line}
      draggable={false} onDragStart={e=>e.preventDefault()}
      onPointerDown={onMediaMove?e=>startMove(e,pos,move):undefined}
      onKeyDown={onMediaMove?e=>{
        if(!(e.target as HTMLElement).matches('.wp-media-frame')||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;
        e.preventDefault();e.stopPropagation();
        const step=e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:1;
        if(e.key==='ArrowUp'||e.key==='ArrowDown'){
          move({...pos,line:0,afterParagraph:Math.max(0,Math.min(parts.length,pos.afterParagraph+step))});
        }else{
          const pct=row?Math.max(0,Math.min(100,(pos.offsetPct??50)+step*10)):step<0?0:100;
          move({...pos,offsetPct:pct,side:pct<50?'left':'right'});
        }
      }:undefined}
      data-flow={pos.flow} className="wp-inline-picture" style={{boxSizing:'border-box',...style}}>
      <MediaFrame src={item.src} title={item.title} row={row} width={width} printMode={printMode}
        offsetPct={pos.offsetPct??50}
        maxHeight={printMode?printMaxHeight:compact?150:'none'}
        active={active} focus={resize?()=>onMediaFocus?.(focusItem):undefined}
        preview={w=>setPreview(w==null?null:{key:item.key,width:w})}
        commit={resize?w=>onMediaResize?onMediaResize(focusItem,w):onPositionChange?.({...pos,width:w}):undefined}/>
    </figure>;
  };
  const editParagraph=(index:number,text:string)=>{
    if(!onBodyChange)return;
    const updated=[...paragraphs(body)];
    if(text.includes('\n'))updated.splice(index,1,...text.split('\n'));
    else updated[index]=text;
    onBodyChange(updated.join('\n'));
  };
  const focusParagraph=(index:number,at:number)=>{
    window.requestAnimationFrame(()=>{
      const node=root.current?.querySelector<HTMLElement>('[data-article-paragraph="'+index+'"]');
      if(!node)return;
      node.focus();
      placeCaret(node,at);
    });
  };
  const splitParagraph=(index:number,offset:number)=>{
    if(!onBodyChange)return;
    const updated=[...paragraphs(body)];
    const before=updated[index]||'';
    updated.splice(index,1,before.slice(0,offset),before.slice(offset));
    onBodyChange(updated.join('\n'));
    onCaretParagraph?.(index+1);focusParagraph(index+1,0);
  };
  const mergeParagraph=(index:number)=>{
    if(!onBodyChange||index<1)return;
    const updated=[...paragraphs(body)];const offset=updated[index-1]?.length||0;
    updated.splice(index-1,2,(updated[index-1]||'')+(updated[index]||''));
    onBodyChange(updated.join('\n'));
    onCaretParagraph?.(index-1);focusParagraph(index-1,offset);
  };
  const slot=(at:number)=>{
    const images=sortedAt(at);
    return <React.Fragment key={'inline-'+at}>
      {images.map(imageCard)}
      {at<parts.length&&(onBodyChange
        ? <EditableArticleParagraph key={'edit-'+at} index={at} offsetStart={starts[at]} spans={spans} printMode={printMode}
            marks={inlineMarks.filter(m=>m.start>=starts[at]&&m.end<=starts[at]+parts[at].length).map(m=>({...m,start:m.start-starts[at],end:m.end-starts[at]}))} value={parts[at]||''}
            onEdit={editParagraph} onSplit={splitParagraph} onMerge={mergeParagraph}
            onCaret={index=>onCaretParagraph?.(index)}/>
        : <p className="whitespace-pre-wrap break-words min-h-[1em]">{parts[at]?renderText(starts[at],starts[at]+parts[at].length):'\u00a0'}</p>)}
    </React.Fragment>;
  };
  return <div ref={root} className="flow-root min-w-0 wp-media-body" aria-label="본문 및 기자가 지정한 이미지 위치">
    {Array.from({length:parts.length+1},(_,at)=>slot(at))}
  </div>;
}

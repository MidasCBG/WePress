import React from 'react';
import {
  defaultImagePosition,paragraphs,type ArticleImagePosition,type ArticleImagePositionMap
} from './lib/articleImagePositions';
import type {MediaPlacement} from './lib/personalDesign';
import {articleTextRuns,type ArticleInlineMark} from './lib/articleInlineFormatting';
import type {ParagraphAlignment,ArticleTextSelection} from './lib/reporterFormatting';

/** A plain-text paragraph edited in place. All text remains in the legacy
 * article.content field: no HTML is stored, and image locations stay in their
 * existing stable paragraph-anchor records. */
function EditableArticleParagraph({value,index,inlineMarks,globalStart,alignment,onEdit,onSplit,onMerge,onCaret,onDropImage}:{
  value:string;index:number;inlineMarks:ArticleInlineMark[];globalStart:number;
  alignment?:string;
  onEdit:(index:number,text:string)=>void;
  onSplit:(index:number,offset:number)=>void;
  onMerge:(index:number)=>void;
  onCaret:(index:number)=>void;
  onDropImage?:(index:number,offset:number,event:React.DragEvent<HTMLParagraphElement>)=>void;
}){
  const ref=React.useRef<HTMLParagraphElement|null>(null);
  const signature=React.useRef('');
  const composing=React.useRef(false);
  const offset=()=>{
    const node=ref.current,selection=window.getSelection();
    if(!node||!selection||!selection.rangeCount||!node.contains(selection.anchorNode))return 0;
    const range=selection.getRangeAt(0).cloneRange();
    range.selectNodeContents(node);range.setEnd(selection.anchorNode!,selection.anchorOffset);
    return range.toString().length;
  };
  React.useLayoutEffect(()=>{
    const node=ref.current;if(!node||composing.current)return;
    const runs=articleTextRuns(value,inlineMarks,globalStart,globalStart+value.length);
    const key=JSON.stringify(runs);
    if(signature.current===key&&node.textContent===value)return;
    const selected=window.getSelection();
    const active=selected?.rangeCount&&selected.anchorNode&&node.contains(selected.anchorNode);
    const caret=active?offset():null;
    const fragment=document.createDocumentFragment();
    for(const run of runs){
      const text=document.createTextNode(run.text);
      if(!run.style){fragment.append(text);continue;}
      const span=document.createElement('span');
      if(run.style.bold)span.style.fontWeight='bold';
      if(run.style.italic)span.style.fontStyle='italic';
      if(run.style.underline)span.style.textDecoration='underline';
      if(run.style.fontFace)span.style.fontFamily=run.style.fontFace;
      if(run.style.sizePct)span.style.fontSize=run.style.sizePct+'%';
      if(run.style.color)span.style.color=run.style.color;
      span.append(text);fragment.append(span);
    }
    node.replaceChildren(fragment);
    signature.current=key;
    if(caret!==null&&selected){
      const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
      let remaining=Math.min(caret,value.length),current=walker.nextNode(),last:Node|null=null;
      while(current){
        last=current;const length=current.textContent?.length||0;
        if(remaining<=length)break;
        remaining-=length;current=walker.nextNode();
      }
      const range=document.createRange();
      if(last&&last.nodeType===Node.TEXT_NODE)range.setStart(last,Math.min(remaining,last.textContent?.length||0));
      else range.selectNodeContents(node);
      range.collapse(true);selected.removeAllRanges();selected.addRange(range);
    }
  },[value,inlineMarks,globalStart]);
  return <p ref={ref} contentEditable suppressContentEditableWarning
    role="textbox" aria-multiline="true" aria-label={'기사 본문 '+(index+1)+'번째 문단'}
    data-article-paragraph={index}
    style={{textAlign:alignment as React.CSSProperties['textAlign']}}
    spellCheck={true}
    onDragOver={event=>{if(event.dataTransfer.types.includes('application/x-wepress-article-image'))event.preventDefault();}}
    onDrop={event=>{
      const node=event.currentTarget;
      const doc=document as Document & {
        caretRangeFromPoint?:(x:number,y:number)=>Range|null;
        caretPositionFromPoint?:(x:number,y:number)=>{offsetNode:Node;offset:number}|null;
      };
      const point=doc.caretRangeFromPoint?.(event.clientX,event.clientY);
      const caret=point?{node:point.startContainer,offset:point.startOffset}:
        doc.caretPositionFromPoint?.(event.clientX,event.clientY);
      let offset=value.length;
      if(caret&&node.contains('node' in caret?caret.node:caret.offsetNode)){
        const range=document.createRange();
        range.selectNodeContents(node);
        const inside='node' in caret?caret.node:caret.offsetNode;
        try{range.setEnd(inside,caret.offset);offset=range.toString().length;}catch{}
      }
      onDropImage?.(index,Math.max(0,Math.min(value.length,offset)),event);
    }}
    onFocus={()=>onCaret(index)}
    onClick={()=>onCaret(index)}
    onKeyUp={()=>onCaret(index)}
    onCompositionStart={()=>{composing.current=true;}}
    onCompositionEnd={event=>{
      composing.current=false;
      onCaret(index);onEdit(index,event.currentTarget.textContent||'');
    }}
    onInput={event=>{if(composing.current)return;onCaret(index);onEdit(index,event.currentTarget.textContent||'');}}
    onKeyDown={event=>{
      if(event.nativeEvent.isComposing||event.keyCode===229)return;
      if(event.key==='Enter'&&!event.shiftKey){
        event.preventDefault();onSplit(index,offset());
      }else if(event.key==='Backspace'&&index>0&&offset()===0){
        event.preventDefault();onMerge(index);
      }
    }}
    onPaste={event=>{
      event.preventDefault();
      const text=event.clipboardData.getData('text/plain');
      const selection=window.getSelection();
      if(!selection||!selection.rangeCount)return;
      const range=selection.getRangeAt(0);range.deleteContents();
      range.insertNode(document.createTextNode(text.replace(/\\r\\n?/g,'\\n')));
      range.collapse(false);selection.removeAllRanges();selection.addRange(range);
      onEdit(index,event.currentTarget.textContent||'');onCaret(index);
    }}
    className="whitespace-pre-wrap break-words outline-none min-h-[1.5em] rounded-sm focus:bg-amber-50 focus:ring-1 focus:ring-amber-300 leading-relaxed empty:before:content-['기사_내용을_입력하세요'] empty:before:text-slate-400"/>;
}
export type ArticleVisual={key:string;src:string;title:string};
export type ArticleVisualsProps={
  body:string;visuals:ArticleVisual[];inlineMarks?:ArticleInlineMark[];
  paragraphAlignments?:ParagraphAlignment[];
  onTextSelection?:(selection:ArticleTextSelection)=>void;
  positions?:ArticleImagePositionMap;
  widthStyles?:Record<string,MediaPlacement>;
  editable?:boolean;
  allowWidthEdit?:boolean;
  onPositionChange?:(item:ArticleImagePosition,update?:{body:string;allPositions:ArticleImagePosition[]})=>void;
  onWidthChange?:(key:string,width:number)=>void;
  /** Teacher/editor order changes are presentation-only. Reporter paragraph anchors stay untouched. */
  onStyleChange?:(key:string,patch:Partial<MediaPlacement>)=>void;
  /** Reporter-only in-place editor, reusing plain-text article storage. */
  onBodyChange?:(text:string)=>void;
  onCaretParagraph?:(index:number)=>void;
  simpleEditingControls?:boolean;
  compact?:boolean;
  printMode?:boolean;
  printMaxHeight?:string;
};

/** One renderer for journalist, student editor, teacher, and final print.
 * No automatic image rearrangement is performed when the article box resizes.
 */
export default function ArticleVisualBody({
  body,visuals,inlineMarks=[],paragraphAlignments=[],onTextSelection,positions={},widthStyles={},editable=false,allowWidthEdit=false,onPositionChange,onWidthChange,onStyleChange,onBodyChange,onCaretParagraph,simpleEditingControls=false,compact=false,printMode=false,printMaxHeight='18mm'
}:ArticleVisualsProps){
  const renderText=(from:number,to:number)=>articleTextRuns(body,inlineMarks,from,to).map(run=>
    run.style?<span key={run.start} style={{
      fontWeight:run.style.bold?'bold':undefined,
      fontStyle:run.style.italic?'italic':undefined,
      textDecoration:run.style.underline?'underline':undefined,
      fontFamily:run.style.fontFace||undefined,
      fontSize:run.style.sizePct?run.style.sizePct+'%':undefined,
      color:run.style.color||undefined
    }}>{run.text}</span>:<React.Fragment key={run.start}>{run.text}</React.Fragment>
  );
  const [dragged,setDragged]=React.useState<string|null>(null);
  const [cutKey,setCutKey]=React.useState<string|null>(null);
  // Plain-text articles should keep the original one-paragraph print model.
  // Wrapping every line in extra block elements can cause false clipping in
  // short newspaper slots despite the contents being unchanged.
  if(!visuals.length&&!editable&&!paragraphAlignments.length){
    return <p className={printMode?'wepress-print-copy':'whitespace-pre-wrap break-words'}>{renderText(0,body.length)}</p>;
  }
  const parts=paragraphs(body);
  const positioned=visuals.map((item,index)=>{
    const saved=positions[item.key]||defaultImagePosition(item.key,body);
    const at=Math.max(0,Math.min(parts.length,saved.afterParagraph));
    return {...item,position:{...saved,afterParagraph:at},order:widthStyles[item.key]?.order??index,origin:index,
      style:widthStyles[item.key]};
  });
  const move=(position:number,e:React.DragEvent)=>{
    e.preventDefault();e.stopPropagation();
    const key=e.dataTransfer.getData('application/x-wepress-article-image')||dragged;
    const image=positioned.find(item=>item.key===key);
    if(!editable||!image||!onPositionChange)return;
    // The nearest paragraph anchor is stable when the newspaper slot is resized.
    // Flow side is inferred from where the object was dropped; reporters do not
    // have to select left/right from an additional menu.
    const node=e.currentTarget as HTMLElement;
    const bounds=node.getBoundingClientRect();
    const side=e.clientX<bounds.left+bounds.width/2?'left':'right';
    const onText=node.hasAttribute('data-article-paragraph');
    onPositionChange({...image.position,afterParagraph:position,
      flow:onText?'WRAP':'ROW',side});
    setDragged(null);
  };
  const sortedAt=(at:number)=>positioned.filter(item=>item.position.afterParagraph===at)
    .sort((a,b)=>a.order-b.order||a.origin-b.origin);
  const shiftOrder=(key:string,direction:-1|1)=>{
    if(!onStyleChange||printMode)return;
    const selected=positioned.find(item=>item.key===key);
    if(!selected)return;
    const inPlace=sortedAt(selected.position.afterParagraph);
    const index=inPlace.findIndex(item=>item.key===key);
    const destination=index+direction;
    if(destination<0||destination>=inPlace.length)return;
    const revised=[...inPlace];
    [revised[index],revised[destination]]=[revised[destination],revised[index]];
    revised.forEach((entry,position)=>onStyleChange(entry.key,{order:position}));
  };
  const resizeRef=React.useRef<{key:string;startX:number;startWidth:number;containerWidth:number;position:ArticleImagePosition}|null>(null);
  const startResize=(event:React.PointerEvent<HTMLButtonElement>,item:typeof positioned[number])=>{
    if(!editable||!onPositionChange)return;
    event.stopPropagation();event.preventDefault();
    const figure=event.currentTarget.closest('figure');
    const width=figure?.parentElement?.getBoundingClientRect().width||figure?.getBoundingClientRect().width||1;
    resizeRef.current={key:item.key,startX:event.clientX,
      startWidth:item.position.width,containerWidth:width,position:item.position};
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const resizeMove=(event:React.PointerEvent<HTMLButtonElement>)=>{
    const current=resizeRef.current;
    if(!current)return;
    const target=Math.round((current.startWidth+(event.clientX-current.startX)/current.containerWidth*100)/5)*5;
    const nextWidth=Math.max(25,Math.min(100,target));
    event.currentTarget.setAttribute('aria-valuenow',String(nextWidth));
    event.currentTarget.dataset.previewWidth=String(nextWidth);
    const figure=event.currentTarget.closest('figure');
    const img=figure?.querySelector('img');
    if(img&&current.position.flow==='ROW')img.style.width=nextWidth+'%';
    else if(figure instanceof HTMLElement)figure.style.width=nextWidth+'%';
  };
  const finishResize=(event:React.PointerEvent<HTMLButtonElement>)=>{
    const current=resizeRef.current;if(!current)return;
    const width=Number(event.currentTarget.dataset.previewWidth||current.startWidth);
    resizeRef.current=null;
    onPositionChange?.({...current.position,width:Math.max(25,Math.min(100,width))});
  };
  const imageCard=(item:typeof positioned[number])=>{
    const style=item.style;
    const row=item.position.flow==='ROW';
    const width=style?.width??item.position.width??(row?75:48);
    const side=item.position.side;
    const gap=item.position.gap;
    return <figure key={item.key}
      draggable={editable}
      onDragStart={e=>{
        if(!editable)return;
        e.dataTransfer.setData('application/x-wepress-article-image',item.key);
        e.dataTransfer.effectAllowed='move';setDragged(item.key);
      }}
      onDragEnd={()=>setDragged(null)}
      className={(printMode?'border-0 bg-transparent my-0 ':'my-2 rounded border border-stone-300 bg-white/85 ')+ 'overflow-hidden '+(editable?'cursor-grab':'')}
      style={row?{clear:'both',width:'100%',margin:printMode?'0':undefined,padding:printMode?'0':gap+'px',boxSizing:'border-box'}:{
        float:side,width:Math.min(95,width)+'%',
        margin:printMode?'0':side==='left'?gap+'px '+gap+'px '+gap+'px 0':gap+'px 0 '+gap+'px '+gap+'px',
        boxSizing:'border-box'
      }}>
      <div className="relative">
      <img src={item.src} alt={item.title} draggable={false}
        className={printMode?'wepress-print-photo':''}
        style={{width:row?Math.min(100,width)+'%':'100%',maxHeight:printMode?printMaxHeight:compact?150:310,objectFit:'contain',
          margin:row?'0 auto':undefined}}/>
      {editable&&onPositionChange&&<button type="button" draggable={false}
        role="slider" aria-label={item.title+' 크기 조절 손잡이'} aria-valuemin={25} aria-valuemax={100}
        aria-valuenow={width} title="오른쪽 아래 손잡이를 드래그해 이미지 크기 조절"
        onDragStart={e=>e.preventDefault()} onPointerDown={e=>startResize(e,item)}
        onPointerMove={resizeMove} onPointerUp={finishResize}
        onPointerCancel={()=>{resizeRef.current=null;}}
        className="absolute right-0 bottom-0 h-8 w-8 rounded-tl-xl border-2 border-indigo-600 bg-white/95 text-indigo-800 shadow-lg touch-none cursor-nwse-resize"
      >↘</button>}
      </div>
      {(editable||(allowWidthEdit&&!!onWidthChange))&&<figcaption className="bg-white border-t p-2 space-y-1 text-[11px]">
        <strong className="block truncate">{item.title}{editable?(simpleEditingControls?' · 사진을 끌어 이동 · 모서리 ↘ 크기 조절':' · 위치를 끌거나 잘라내어 붙이기'):' · 기자 지정 위치 유지'}</strong>
        {editable&&simpleEditingControls&&<p className="text-[11px] text-slate-600">
          사진을 본문의 문단 위에 끌어 놓으면 해당 위치에 배치됩니다. 좌우 방향은 놓은 위치를 따릅니다.
        </p>}
                {editable&&!simpleEditingControls&&<div className="flex flex-wrap gap-1 text-[11px]">
          <button type="button" disabled={item.position.afterParagraph<=0}
            aria-label={item.title+' 이전 단락으로 이동'}
            onClick={()=>onPositionChange?.({...item.position,afterParagraph:item.position.afterParagraph-1})}
            className="rounded border border-indigo-200 px-2 py-1 disabled:opacity-40">↑ 이전 단락</button>
          <button type="button" disabled={item.position.afterParagraph>=parts.length}
            aria-label={item.title+' 다음 단락으로 이동'}
            onClick={()=>onPositionChange?.({...item.position,afterParagraph:item.position.afterParagraph+1})}
            className="rounded border border-indigo-200 px-2 py-1 disabled:opacity-40">↓ 다음 단락</button>
        </div>}
        {editable&&!simpleEditingControls&&<button type="button" onClick={()=>setCutKey(item.key)}
          className="rounded border border-indigo-200 px-2 py-1 font-bold">잘라내기</button>}
        {editable&&!simpleEditingControls&&<div className="flex flex-wrap gap-2">
          <label>글자 배치
            <select className="ml-1 border rounded bg-white" value={item.position.flow}
              aria-label={item.title+' 글자 배치'} onChange={e=>onPositionChange?.({
                ...item.position,flow:e.target.value as 'ROW'|'WRAP'
              })}>
              <option value="ROW">이미지가 있는 줄에는 글 배치 안 함</option>
              <option value="WRAP">이미지 주변으로 글 흐름</option>
            </select>
          </label>
          {item.position.flow==='WRAP'&&<label>방향
            <select value={side} className="ml-1 border rounded bg-white"
              aria-label={item.title+' 좌우 방향'} onChange={e=>onPositionChange?.({
                ...item.position,side:e.target.value as 'left'|'right'
              })}>
              <option value="left">왼쪽</option><option value="right">오른쪽</option>
            </select>
          </label>}
          <label>이미지와 글 사이
            <input type="number" min="0" max="32" className="ml-1 border rounded w-12 p-1"
              value={gap} onChange={e=>onPositionChange?.({
                ...item.position,gap:Math.max(0,Math.min(32,Number(e.target.value)||0))
              })}/>
            px
          </label>
        </div>}
        {!editable&&onStyleChange&&sortedAt(item.position.afterParagraph).length>1&&
          <div className="flex gap-1">
            <button type="button" aria-label={item.title+' 표시 순서 앞으로'}
              disabled={sortedAt(item.position.afterParagraph)[0]?.key===item.key}
              onClick={()=>shiftOrder(item.key,-1)}
              className="rounded border border-indigo-200 px-2 py-1 disabled:opacity-40">↑ 앞으로</button>
            <button type="button" aria-label={item.title+' 표시 순서 뒤로'}
              disabled={sortedAt(item.position.afterParagraph).at(-1)?.key===item.key}
              onClick={()=>shiftOrder(item.key,1)}
              className="rounded border border-indigo-200 px-2 py-1 disabled:opacity-40">↓ 뒤로</button>
          </div>}
        {!simpleEditingControls&&<label className="flex gap-2 items-center">
          이미지 크기
          <input type="range" min="25" max="100" step="5" value={width}
            aria-label={item.title+' 이미지 크기'} onChange={e=>onWidthChange?onWidthChange(item.key,Number(e.target.value)):
              onPositionChange?.({...item.position,width:Number(e.target.value)})}
            className="flex-1 min-w-0"/>
          {width}%
        </label>}
      </figcaption>}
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
      const node=document.querySelector<HTMLElement>('[data-article-paragraph="'+index+'"]');
      if(!node)return;
      node.focus();
      const selection=window.getSelection();
      const range=document.createRange();
      const first=node.firstChild;
      if(first&&first.nodeType===Node.TEXT_NODE)range.setStart(first,Math.min(at,first.textContent?.length||0));
      else range.selectNodeContents(node);
      range.collapse(true);selection?.removeAllRanges();selection?.addRange(range);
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
  const captureSelection=()=>{
    if(!editable||!onTextSelection)return;
    const selection=window.getSelection();
    if(!selection||!selection.anchorNode||!selection.focusNode)return;
    const find=(node:Node)=>node.nodeType===Node.ELEMENT_NODE?
      (node as HTMLElement).closest('[data-article-paragraph]'):
      node.parentElement?.closest('[data-article-paragraph]');
    const first=find(selection.anchorNode),second=find(selection.focusNode);
    if(!(first instanceof HTMLElement)||!(second instanceof HTMLElement))return;
    const locate=(el:HTMLElement,node:Node,offset:number)=>{
      const index=Number(el.dataset.articleParagraph);
      if(!Number.isInteger(index)||index<0||index>=parts.length)return null;
      const range=document.createRange();
      range.selectNodeContents(el);
      try{range.setEnd(node,offset);}catch{return null;}
      const prefix=parts.slice(0,index).reduce((sum,p)=>sum+p.length+1,0);
      return {offset:prefix+range.toString().length,index};
    };
    const anchor=locate(first,selection.anchorNode,selection.anchorOffset);
    const focus=locate(second,selection.focusNode,selection.focusOffset);
    if(!anchor||!focus)return;
    const start=Math.min(anchor.offset,focus.offset);
    const end=Math.max(anchor.offset,focus.offset);
    onTextSelection({start,end,paragraph:anchor.index});
  };
  const slot=(at:number)=>{
    const images=sortedAt(at);
    return <React.Fragment key={'inline-'+at}>
      {editable&&<div
        role="button" tabIndex={0}
        onDragOver={e=>{e.preventDefault();e.stopPropagation();}}
        onDrop={e=>move(at,e)}
        onClick={()=>{if(dragged){const image=positioned.find(item=>item.key===dragged);
          if(image)onPositionChange?.({...image.position,afterParagraph:at});}}}
        title="이 위치에 이미지를 내려놓으세요"
        className={'my-1 border border-dashed rounded text-[10px] text-center transition-colors '+
          (dragged||cutKey?'border-indigo-500 text-indigo-700 min-h-7 py-1':'border-transparent text-transparent h-1 hover:h-5 hover:text-slate-400 hover:border-indigo-300')}>
        {dragged?'여기에 이미지 배치':'이미지 이동 위치'}
        {cutKey&&<button type="button" className="ml-2 rounded bg-indigo-900 px-2 py-1 text-white"
          onClick={e=>{
            e.stopPropagation();
            const image=positioned.find(item=>item.key===cutKey);
            if(image)onPositionChange?.({...image.position,afterParagraph:at});
            setCutKey(null);
          }}>여기에 붙여넣기</button>}
      </div>}
      {images.map(imageCard)}
      {at<parts.length&&(editable&&onBodyChange
        ? <EditableArticleParagraph key={'edit-'+at} index={at} value={parts[at]||''}
            globalStart={parts.slice(0,at).reduce((sum,p)=>sum+p.length+1,0)}
            inlineMarks={inlineMarks} alignment={paragraphAlignments.find(x=>x.index===at)?.align}
            onEdit={editParagraph} onSplit={splitParagraph} onMerge={mergeParagraph}
            onCaret={index=>onCaretParagraph?.(index)}
            onDropImage={(index,offset,event)=>{
              const key=event.dataTransfer.getData('application/x-wepress-article-image')||dragged;
              const image=positioned.find(item=>item.key===key);
              if(!editable||!image||!onPositionChange)return;
              const current=parts[index]||'';
              const bounds=event.currentTarget.getBoundingClientRect();
              const side=event.clientX<bounds.left+bounds.width/2?'left':'right';
              event.preventDefault();event.stopPropagation();
              if(!onBodyChange||offset===0||offset>=current.length){
                onPositionChange({...image.position,afterParagraph:index+(offset>0?1:0),flow:'WRAP',side});
              }else{
                // Split at the actual caret point, rather than snapping to the
                // end of a paragraph. Existing image anchors are rebased.
                const updated=[...parts];
                updated.splice(index,1,current.slice(0,offset),current.slice(offset));
                const nextBody=updated.join('\n');
                const nextPositions=Object.values(positions).filter(item=>item.key!==image.key)
                  .map(item=>item.afterParagraph>index
                    ?{...item,afterParagraph:item.afterParagraph+1}:item);
                const placed={...image.position,afterParagraph:index+1,flow:'WRAP' as const,side};
                onBodyChange(nextBody);
                onPositionChange(placed,{body:nextBody,allPositions:[...nextPositions,placed]});
              }
              setDragged(null);
            }}/>
        : <p className="whitespace-pre-wrap break-words min-h-[1em]"
             style={{textAlign:paragraphAlignments.find(x=>x.index===at)?.align}}>{parts[at]?renderText(parts.slice(0,at).reduce((sum,p)=>sum+p.length+1,0),parts.slice(0,at).reduce((sum,p)=>sum+p.length+1,0)+parts[at].length):'\u00a0'}</p>)}
    </React.Fragment>;
  };
  return <div className="flow-root min-w-0" aria-label="본문 및 기자가 지정한 이미지 위치"
    onMouseUpCapture={captureSelection} onKeyUpCapture={captureSelection}>
    {Array.from({length:parts.length+1},(_,at)=>slot(at))}
  </div>;
}

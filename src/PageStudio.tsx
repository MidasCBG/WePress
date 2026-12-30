import FloatingTools from './FloatingTools';
import React,{useRef,useState} from 'react';
import PersonalPageCanvas from './PersonalPageCanvas';
import NewspaperObjectInspector from './NewspaperObjectInspector';
import NewspaperEditToolbar from './NewspaperEditToolbar';
import {StoryFormatting,startSelection} from './StoryFormatting';
import {MediaOptions,type MediaFocus} from './MediaFrame';
import {rebaseText,normalizeArticleAppearance,type ArticleAppearance,type Part} from './lib/articleAppearance';
import {storyForPage,withEdit} from './lib/storyEdit';
import {defaultImagePosition,type ArticleImagePosition} from './lib/articleImagePositions';
import type {NewspaperDesign} from './lib/personalDesign';
import type {EditorialArticle} from './lib/personalEditorial';
import {fontSizeForArticle} from './lib/personalMagneticLayout';

export type PageEditing={
  selected:string|null;part:Part;media:string|null;
  select:(id:string,range:typeof startSelection)=>void;
  text:(id:string,part:Part,value:string)=>void;
  image:(id:string,item:MediaFocus)=>void;
  resize:(id:string,item:MediaFocus,width:number)=>void;
  move:(id:string,items:ArticleImagePosition[])=>void;
};
type Props=Omit<React.ComponentProps<typeof PersonalPageCanvas>,'editing'> &
 React.ComponentProps<typeof NewspaperEditToolbar> & {
    changeDesign:(d:NewspaperDesign)=>void; label:string;
 };
export default function PageStudio(props:Props){
 const {articles,selected,onSelect,slots,design,disabled,changeDesign,page=1,zoom,photos,charts={},imagePositions={}}=props;
 const host=useRef<HTMLDivElement>(null);
 const [range,setRange]=useState(startSelection);
 const [image,pick]=useState<{id:string;key:string}|null>(null);
 const [warning,warn]=useState('');
 const placed=(id:string)=>slots.some(s=>s.articleId===id&&(s.page||1)===page);
 const source=(id:string)=>placed(id)?articles.find(a=>a.id===id&&a.submitted):undefined;
 const original=selected?source(selected):undefined;
 const story=original&&storyForPage(original,design);
 const id=story?.id;
 const appearance=normalizeArticleAppearance(story?.appearance);
 const visuals=(sid:string)=>[
   ...(photos[sid]?[{key:'photo',title:'사진 1'}]:[]),
   ...(charts[sid]||[]).map(c=>({key:c.id,title:c.id==='photo-2'?'사진 2':c.title}))
 ];
 const locate=(sid:string,key:string)=>{
   const body=storyForPage(source(sid)!,design).content;
   const anchor=imagePositions[sid]?.find(p=>p.key===key)??defaultImagePosition(key,body);
   const style=design.media?.[sid]?.[key];
   return {...anchor,...style,afterParagraph:Math.min(style?.afterParagraph??anchor.afterParagraph,body.split('\n').length),
     width:style?.width??anchor.width,side:style?.flow?style.align:anchor.side,flow:style?.flow??anchor.flow};
 };
 const focused=id&&image?.id===id?visuals(id).find(i=>i.key===image.key):undefined;
 const choose=(sid:string|null)=>{
   onSelect(sid);pick(null);setRange(startSelection);warn('');
 };
 const saveStory=(a:EditorialArticle,next:ArticleAppearance,part?:Part,value='')=>{
   if(disabled)return;
   const copy=storyForPage(a,design);
   const edit={title:copy.title,subtitle:copy.subtitle,content:copy.content,source:a.updatedAtToken,appearance:next};
   if(part)edit[part]=value;
   let updated=withEdit(design,a.id,edit);
   // New body formatting takes precedence over the older whole-article inspector.
   if(!part&&range.part==='content'){
     const before=copy.appearance?.sections?.content,after=next.sections?.content;
     const faces={...design.faces},ink={...design.ink},articleStyles={...design.articleStyles};
     if(after?.fontFamily!==before?.fontFamily)delete faces[a.id];
     if(after?.color!==before?.color)delete ink[a.id];
     if(articleStyles[a.id]){
       const style={...articleStyles[a.id]};
       for(const k of ['bold','italic','underline'] as const)if(before?.[k]!==after?.[k])delete style[k];
       if(before?.textAlign!==after?.textAlign)delete style.align;
       articleStyles[a.id]=style;
     }
     updated={...updated,faces,ink,articleStyles};
   }
   changeDesign(updated);
 };
 const place=(sid:string,p:ArticleImagePosition,order?:number)=>{
   if(disabled||!source(sid))return;
   props.onMediaChange?.(sid,p.key,{width:p.width,align:p.side,flow:p.flow,
     afterParagraph:p.afterParagraph,...(p.line!=null?{line:p.line}:{}),...(p.offsetPct!=null?{offsetPct:p.offsetPct}:{}),
     order:order??p.order??design.media?.[sid]?.[p.key]?.order??Math.max(0,visuals(sid).findIndex(v=>v.key===p.key))});
 };
 const editing:PageEditing={
   selected:id??null,part:range.part,media:focused?.key??null,
   select:(sid,r)=>{onSelect(sid);pick(null);setRange(r);},
   text:(sid,part,value)=>{
     const a=source(sid);if(!a||disabled)return;
     const copy=storyForPage(a,design);
     const max=part==='content'?100000:part==='title'?200:250;
     const v=(part==='content'?value:value.replace(/[\r\n]+/g,' ')).slice(0,max);
     warn(v.length!==value.length?'입력 길이와 줄바꿈을 확인하세요.':part==='title'&&!v.trim()?'기사 제목을 입력한 뒤 저장하세요.':'');
     if(v!==copy[part])saveStory(a,rebaseText(normalizeArticleAppearance(copy.appearance),part,copy[part],v),part,v);
   },
   image:(sid,item)=>{onSelect(sid);setRange(startSelection);pick({id:sid,key:item.key});},
   move:(sid,items)=>items.forEach(item=>place(sid,item)),
   resize:(sid,item,width)=>place(sid,{...item.position,width})
 };
 const focusPart=(r:typeof startSelection)=>{
   setRange(r);pick(null);
   requestAnimationFrame(()=>{
     const tile=Array.from<HTMLElement>(host.current?.querySelectorAll<HTMLElement>('.wp-proof-page.is-edit [data-print-article-id]')||[])
       .find(el=>el.dataset.printArticleId===id);
     tile?.querySelector<HTMLElement>(r.part==='content'?'[data-article-paragraph]':'[data-story-part="'+r.part+'"]')?.focus();
   });
 };
 const stack=id&&focused?visuals(id).map((v,index)=>({...v,p:locate(id,v.key),order:locate(id,v.key).order??index}))
   .filter(v=>v.p.afterParagraph===locate(id,focused.key).afterParagraph).sort((a,b)=>a.order-b.order):[];
 const rank=stack.findIndex(v=>v.key===focused?.key);
 const shift=(step:number)=>{
   if(!id||rank<0||rank+step<0||rank+step>=stack.length)return;
   stack.splice(rank+step,0,stack.splice(rank,1)[0]);
   stack.forEach((v,n)=>place(id,v.p,n));
 };
 const format=design.articleStyles?.[id||''];
 return <div className="wp-page-studio" ref={host}>
   <FloatingTools enabled={!disabled}>
     <div className="wp-command-row">
       <NewspaperEditToolbar {...props}/>
       {id&&!focused&&<><label>인쇄 크기 <select aria-label="기사 인쇄 글자 크기" disabled={disabled}
         value={fontSizeForArticle(design.fonts,id)} onChange={e=>changeDesign({...design,fonts:{...design.fonts,[id]:Number(e.target.value)}})}>
         {Array.from({length:11},(_,i)=><option key={i} value={i+8}>{i+8}pt</option>)}
       </select></label>
       <label>줄 간격 <select aria-label="선택 기사 줄 간격" disabled={disabled} value={format?.lineHeight??1.32}
         onChange={e=>changeDesign({...design,articleStyles:{...design.articleStyles,[id]:{...format,lineHeight:Number(e.target.value)}}})}>
         {[1,1.15,1.32,1.35,1.5,1.75,2].map(v=><option key={v}>{v}</option>)}
       </select></label>
       {design.edits?.[id]&&<button type="button" disabled={disabled} onClick={()=>{
         if(window.confirm('이 기사에 적용한 교정을 지우고 기자의 원문으로 되돌릴까요?')){
           changeDesign(withEdit(design,id,null));choose(id);
         }
       }}>기자 원문으로 복원</button>}</>}
     {id&&focused&&<MediaOptions paragraphCount={story!.content.split('\n').length} item={{...focused,position:locate(id,focused.key)}} disabled={disabled} change={p=>place(id,p)}>
       {stack.length>1&&<><button type="button" disabled={rank<=0} onClick={()=>shift(-1)}>앞으로</button>
       <button type="button" disabled={rank===stack.length-1} onClick={()=>shift(1)}>뒤로</button></>}
       <button type="button" onClick={()=>focusPart(startSelection)}>글 서식</button>
     </MediaOptions>}
     </div>
     <StoryFormatting style={appearance} selection={range} setSelection={focusPart}
       disabled={disabled||!original} onChange={style=>{if(original){pick(null);saveStory(original,style);}}}/>
     {warning&&<p role="alert">{warning}</p>}
   </FloatingTools>
   <div className="wp-sheet-scroll overflow-auto rounded-lg border border-slate-200 bg-slate-100 p-2" aria-label={props.label}>
     <div style={{zoom:zoom/100}}>
       <PersonalPageCanvas {...props} onSelect={choose} editing={disabled?undefined:editing}/>
     </div>
   </div>
   {!id&&<div className="wp-choose-story">지면에서 기사를 선택하면 칸 위치와 여백을 조절할 수 있어요.</div>}
   <NewspaperObjectInspector story={story} appearance={appearance} selected={id??null} selectedTitle={story?.title}
     slots={slots} design={design} disabled={disabled} onSlotsChange={props.onChange} onDesignChange={changeDesign}/>
 </div>;
}

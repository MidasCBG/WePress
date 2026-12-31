import type {PageEditing} from './PageStudio';
import {bodySelection,startSelection} from './StoryFormatting';
import {EditableArticleParagraph} from './ArticleVisualBody';
import type {PrintStory} from './lib/personalPrint';
import {DEFAULT_HEAD_HEIGHT,headText} from './lib/personalDesign';
import React from 'react';
import type {EditorialSnapshot} from './lib/personalEditorial';
import type {ArticleChart} from './lib/personalArticleCharts';
import {mapPositions,type ArticleImagePosition} from './lib/articleImagePositions';
import ArticleVisualBody from './ArticleVisualBody';
import {sectionStyle} from './lib/articleAppearance';
import {styledText} from './StoryFormatting';
import {preparePrintableNewspaper} from './lib/personalPrint';

export type NewspaperPaperSize='A4'|'A3';
export const PAPER_DIMENSIONS={A4:{widthMm:210,heightMm:297},A3:{widthMm:297,heightMm:420}} as const;
export const PAPER_EXPORT_DPI=300;

export default function PersonalPrintablePage({editing,data,photos,visiblePage,charts={},imagePositions={},reporterNames={},paperSize='A4'}:{
  editing?:PageEditing;visiblePage?:number;data:EditorialSnapshot;photos:Record<string,string>;charts?:Record<string,ArticleChart[]>;imagePositions?:Record<string,ArticleImagePosition[]>;reporterNames?:Record<string,string>;paperSize?:NewspaperPaperSize;
}){
  const model=preparePrintableNewspaper(data,photos);
  const header=data.design.masthead;
  const newsprint=header.background==='#f8f3e8';
  const paperColor=newsprint?'#eee6d2':header.background||'#ffffff';
  const headerHeightPct=header.headerHeightPct??DEFAULT_HEAD_HEIGHT;
  const message=headText(header.rightImage);
  const textSize=message?Math.max(5,Math.min(13,Math.floor(Math.sqrt((header.rightPct??20)*1.96*(2.97*headerHeightPct-17)/Math.max(1,message.length)) * 1.98))):12;
  // A3 uses a scaled A4 layout, so calculate dimensions in base A4 mm.
  const maxPage=Math.max(1,...model.slots.map(slot=>slot.page||1));
  return <>{Array.from({length:maxPage},(_,index)=>index+1).filter(p=>!visiblePage||visiblePage===p).map(page=>
  <div key={page} data-sheet-page={page} className={'wepress-print-sheet wepress-print-'+paperSize.toLowerCase()+(newsprint?' wepress-newsprint-sheet':'')}
    style={{backgroundColor:paperColor}}
    role="document" aria-label={model.title+' '+paperSize+' 저장된 신문 지면'}>
    <div className="wepress-print-content">
    <header className="wepress-print-masthead"
      style={{height:(297*headerHeightPct/100-7)+'mm',color:header.accent,borderColor:header.accent,textAlign:header.align}}>
      <div className="wp-head-main" style={{display:'grid',height:'calc(100% - 8mm)',gridTemplateColumns:(header.leftPct??20)+'% minmax(0,1fr) '+(header.rightPct??20)+'%'}}>
        <div>{header.logoDataUrl&&<img src={header.logoDataUrl} alt="신문 마크"/>}</div>
        <div className="wp-head-title">
          {header.kicker&&<div className="wepress-print-kicker">{header.kicker}</div>}
          <h1 style={{fontSize:header.titleSize+'pt'}}>{header.paperTitle}</h1>
          {header.tagline&&<p className="wepress-print-tagline">{header.tagline}</p>}
        </div>
        <div className="wp-head-right">{message!==null?<div style={{fontSize:textSize+'pt'}}>{message}</div>:
          header.rightImage&&<img src={header.rightImage} alt="신문 오른쪽 이미지"/>}</div>
      </div>
      <div className="wp-head-date"><span>{header.date&&'발간일 '+header.date}</span><span>{header.publishers&&'발간 '+header.publishers}</span></div>
    </header>
    <div className="wepress-print-area" style={{top:(297*(headerHeightPct+1)/100)+'mm',
      height:(286-297*(headerHeightPct+1)/100)+'mm'}}>
      {model.stories.filter(story=>(story.page||1)===page).map(story=><article key={story.slotId+'-'+story.id+(editing?'-'+data.articles.find(a=>a.id===story.id)?.updatedAtToken:'')}
        data-print-article-id={story.id}
        className={'wepress-print-tile'+(editing?' wp-live-tile':'')}
        onPointerDown={editing?e=>{if(!(e.target as HTMLElement).closest('[contenteditable],figure'))editing.select(story.id,startSelection);}:undefined}
        style={{left:story.x+'%',top:story.y+'%',
          width:story.width+'%',height:story.height+'%',
          fontSize:story.fontSize+'pt',padding:(data.design.articleStyles?.[story.id]?.paddingMm??2)+'mm',
          lineHeight:data.design.articleStyles?.[story.id]?.lineHeight||1.32}}>
        <h2 style={sectionStyle(story.appearance,'title')}>{editing?<Heading story={story} part="title" editor={editing}/>:styledText(story.title,story.appearance?.sections?.title?.ranges)}</h2>
        {(story.subtitle||editing?.selected===story.id&&editing.part==='subtitle')&&<p className="wepress-print-subtitle" style={sectionStyle(story.appearance,'subtitle')}>{editing?<Heading story={story} part="subtitle" editor={editing}/>:styledText(story.subtitle,story.appearance?.sections?.subtitle?.ranges)}</p>}
        <div onPointerUp={editing?e=>{if((e.target as HTMLElement).closest('[data-article-paragraph]'))editing.select(story.id,bodySelection(story.content)??startSelection);}:undefined}
          onKeyUp={editing?e=>{if((e.target as HTMLElement).closest('[data-article-paragraph]'))editing.select(story.id,bodySelection(story.content)??startSelection);}:undefined}
          style={{...sectionStyle(story.appearance,'content'),
          ...(data.design.ink?.[story.id]?{color:data.design.ink[story.id]}:{}),
          ...(data.design.faces?.[story.id]?{fontFamily:data.design.faces[story.id]}:{}),
          ...(data.design.articleStyles?.[story.id]?.bold?{fontWeight:'bold'}:{}),
          ...(data.design.articleStyles?.[story.id]?.italic?{fontStyle:'italic'}:{}),
          ...(data.design.articleStyles?.[story.id]?.underline?{textDecoration:'underline'}:{}),
          ...(data.design.articleStyles?.[story.id]?.align?{textAlign:data.design.articleStyles[story.id].align}:{})}}>
        <ArticleVisualBody body={story.content} spans={story.appearance?.sections?.content?.ranges}
          inlineMarks={data.design.inlineMarks?.[story.id]}
          onBodyChange={editing?v=>editing.text(story.id,'content',v):undefined}
          onCaretParagraph={editing?()=>editing.select(story.id,bodySelection(story.content)??startSelection):undefined}
          mediaKey={editing?.selected===story.id?editing.media:null}
          onMediaFocus={editing?item=>editing.image(story.id,item):undefined}
          onMediaMove={editing?items=>editing.move(story.id,items):undefined}
          onMediaResize={editing?(item,width)=>editing.resize(story.id,item,width):undefined}
          printMode printMaxHeight={Math.max(8,(286-297*(headerHeightPct+1)/100)*story.height/100*.76).toFixed(1)+'mm'}
          visuals={[
            ...(story.photo?[{key:'photo',src:story.photo,title:story.title+' 사진'}]:[]),
            ...(charts[story.id]||[]).map(chart=>({key:chart.id,src:chart.imageData,title:chart.title}))
          ]}
          positions={mapPositions(imagePositions[story.id]||[])}
          widthStyles={data.design.media?.[story.id]||{}}/></div>
        {reporterNames[story.authorUid]&&<p className="wepress-print-reporter">
          {reporterNames[story.authorUid]} 기자
        </p>}
      </article>)}
      {model.slots.filter(slot=>(slot.page||1)===page&&!model.stories.some(story=>story.slotId===slot.slotId))
        .map(slot=><div key={slot.slotId}
          className="wepress-print-empty"
          style={{left:slot.x+'%',top:slot.y+'%',width:slot.width+'%',height:slot.height+'%'}}/>)}
    </div>
    <div className="wepress-print-footer">WePress · {model.title} · {page}면 / {maxPage}면</div>
    </div>
  </div>)}</>;
}

function Heading({part,story,editor}:{part:'title'|'subtitle';story:PrintStory;editor:PageEditing}){
  const track=()=>{
    const sel=window.getSelection();
    if(!sel?.rangeCount)return;
    const r=sel.getRangeAt(0);
    const el=(r.startContainer instanceof Element?r.startContainer:r.startContainer.parentElement)?.closest('[data-story-part]');
    if(!el||!el.contains(r.endContainer))return;
    const head=r.cloneRange();head.selectNodeContents(el);head.setEnd(r.startContainer,r.startOffset);
    const start=head.toString().length;
    editor.select(story.id,{part,start,end:start+r.toString().length});
  };
  return <EditableArticleParagraph heading={part} printMode index={0} offsetStart={0} value={story[part]}
    spans={story.appearance?.sections?.[part]?.ranges??[]} onEdit={(_,v)=>editor.text(story.id,part,v)}
    onCaret={()=>{editor.select(story.id,{...startSelection,part});track();}} onSplit={()=>{}} onMerge={()=>{}}/>;
}

export const personalPrintableCss=`
  @page { size: A4 portrait; margin: 0; }
  #wepress-personal-print { color: #111; }
  .wepress-print-sheet {
    width: 210mm; height: 297mm; box-sizing: border-box; color:#111; font:normal 16px/1.4 serif;
    position: relative; overflow: hidden;
    print-color-adjust: exact; -webkit-print-color-adjust: exact;
    break-inside: avoid; page-break-inside: avoid; page-break-after:always;
  }
  /* The sheet owns the background, including under articles and margins. */
  .wepress-newsprint-sheet {
    background-image:
      radial-gradient(ellipse 85% 65% at 20% 4%, rgba(255,255,255,.24), transparent 75%),
      radial-gradient(ellipse 70% 80% at 91% 95%, rgba(117,91,49,.075), transparent 78%),
      repeating-linear-gradient(2deg, rgba(72,58,40,.020) 0px, rgba(72,58,40,.020) .4px, transparent .8px, transparent 4px),
      repeating-linear-gradient(93deg, rgba(255,255,255,.12) 0px, rgba(255,255,255,.12) .7px, transparent 1px, transparent 7px),
      radial-gradient(circle at 25% 41%, rgba(88,67,38,.090) 0 .55px, transparent .85px),
      radial-gradient(circle at 70% 76%, rgba(78,59,33,.070) 0 .5px, transparent .9px);
    background-size: 100% 100%, 100% 100%, 100% 100%, 100% 100%, 17px 19px, 29px 23px;
  }
  .wepress-print-sheet:last-child { page-break-after: auto; }
  .wepress-print-content {
    width:210mm; height:297mm; position:relative; background:transparent;
    transform-origin:top left; box-sizing:border-box;
  }
  .wepress-print-a3 { width:297mm; height:420mm; }
  .wepress-print-a3 > .wepress-print-content { transform:scale(1.4142857142857144); }
  .wepress-print-masthead {
    position: absolute; left: 7mm; right: 7mm; top: 7mm; height: 64mm;
    box-sizing: border-box; padding: 1mm 0 0;
    border-bottom: 1mm solid; overflow: hidden;
  }
  .wepress-print-kicker { font-size: 9pt; letter-spacing: 0.09em; font-weight: 700; }
  .wp-head-main {grid-template-rows:minmax(0,1fr);overflow:hidden}
  .wp-head-main>div {min-width:0;min-height:0}
  .wp-head-main img {width:100%;height:100%;object-fit:contain;display:block}
  .wp-head-right {display:grid;place-items:center;white-space:pre-wrap;overflow-wrap:anywhere;text-align:center;overflow:hidden;line-height:1.25;font-weight:600}
  .wp-head-right>* {min-width:0;max-width:100%}
  .wp-head-title {display:flex;flex-direction:column;justify-content:safe center;padding:0 1mm;overflow:hidden}
  .wp-head-title h1 {font-family:Georgia,serif;font-weight:900;line-height:1.08;margin:0;overflow-wrap:anywhere;letter-spacing:-.055em}
  .wepress-print-tagline {font-size:10pt}
  .wp-head-date {height:7mm;display:flex;justify-content:space-between;align-items:center;text-align:left;font:9pt sans-serif;border-top:.25mm solid currentColor;white-space:nowrap;gap:2mm}
  .wepress-print-area { position: absolute; top: 75mm; left: 7mm;
    width: 196mm; height: 211mm; overflow: hidden; }
  .wepress-print-tile { position: absolute; box-sizing: border-box;
    overflow: hidden; padding: 2.5mm 2mm; border: 0.25mm solid #a8a29e;
    background: transparent; line-height: 1.32; overflow-wrap: anywhere; }
  .wepress-print-tile h2 { font-family: Georgia, serif; font-size: 1.22em;
    font-weight: 900; line-height: 1.2; margin: 0 0 1.5mm;
    padding-bottom: 1mm; border-bottom: 0.2mm solid #ddd; }
  .wepress-print-subtitle { font-size: 0.9em; font-style: italic; font-weight: 600;
    margin-bottom: 1mm; }
  .wepress-print-photo { max-width: 100%; max-height: 38%; display: block;
    margin: 1mm auto 2mm; object-fit: contain; }
  .wepress-print-copy { white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; }
  .wepress-print-reporter {font-size:9pt;font-weight:700;text-align:right;margin:2mm 0 0;}
  .wepress-print-empty { position: absolute; box-sizing: border-box;
    border: 0.25mm dashed #ddd; }
  .wepress-print-footer { position: absolute; bottom: 3mm;
    left: 7mm; right: 7mm; text-align: center; font-size: 8pt; color: #555; }
`;

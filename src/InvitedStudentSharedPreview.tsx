import React from 'react';
import type {SharedPreview} from './lib/personalSharedPreview';
import type {ArticleChart} from './lib/personalArticleCharts';
import ArticleVisualBody from './ArticleVisualBody';
import {normalizeArticleAppearance} from './lib/articleAppearance';
import {displayTypoPatches} from './lib/editorProofs';
import {mapPositions,type ArticleImagePosition} from './lib/articleImagePositions';

export default function InvitedStudentSharedPreview({preview,charts={},photos={},imagePositions={},published=false}:{preview:SharedPreview|null;charts?:Record<string,ArticleChart[]>;photos?:Record<string,string>;imagePositions?:Record<string,ArticleImagePosition[]>;published?:boolean}){
  const [currentPage,setCurrentPage]=React.useState(1);
  if(!preview)return null;
  const h=preview.masthead;
  const pageItems=preview.slots?.length?preview.slots:preview.items;
  const maxPage=Math.max(1,...pageItems.map(item=>item.page||1));
  return <section className="mt-5 border-t border-slate-200 pt-5 space-y-2">
    <h2 className="font-extrabold text-sm text-indigo-950">함께 보는 신문 편집 화면</h2>
    <p className="text-xs text-slate-600">편집장이 [저장 및 공유]를 누른 최종 배치를 보여줍니다. 편집 중에는 이전에 저장한 신문을 유지하고, 저장이 끝나면 자동으로 갱신됩니다.</p>
    <div className="flex flex-wrap justify-center gap-2">
      {Array.from({length:maxPage},(_,index)=>index+1).map(page=>
        <button type="button" key={page} onClick={()=>setCurrentPage(page)}
          className={'rounded-lg px-3 py-1.5 text-xs border font-bold '+(currentPage===page?'bg-indigo-900 text-white':'bg-white')}>
          {page}면
        </button>)}
    </div>
    <div className={"relative mx-auto w-full max-w-lg aspect-[1/1.414] border border-stone-400 shadow-sm overflow-hidden "+(h.background==="#f8f3e8"?"wepress-newsprint-sheet":"")}
      style={{background:h.background}}>
      <div className="absolute inset-x-0 top-0 px-[5%] pt-[4%] border-b-2"
        style={{height:'24%',textAlign:h.align,color:h.accent,borderColor:h.accent}}>
        {h.kicker&&<div className="tracking-widest text-[9px]">{h.kicker}</div>}
        <div className="flex gap-2 items-center" style={{justifyContent:h.align==='center'?'center':h.align==='right'?'flex-end':'flex-start'}}>
          {h.logoDataUrl&&<img src={h.logoDataUrl} alt="신문 마크" className="w-10 h-10 shrink-0 object-contain"/>}
          <h3 className="font-black leading-tight" style={{fontSize:Math.min(h.titleSize,32)+'px'}}>{h.paperTitle}</h3>
        </div>
        {h.tagline&&<p className="text-[10px]">{h.tagline}</p>}
        <p className="text-[9px] mt-2">{h.date&&'발간일 '+h.date}{h.publishers&&' · 발간 '+h.publishers}</p>
      </div>
      <div className="absolute left-[3%] right-[3%] top-[25%] bottom-[2%]">
        {pageItems.filter(item=>(item.page||1)===currentPage).map(item=>{
          const article=preview.articles.find(a=>a.id===item.articleId);
          return <div key={'slotId' in item?item.slotId:item.articleId} className="absolute overflow-hidden border border-stone-300 bg-white/90"
            style={{left:item.x+'%',top:item.y+'%',width:item.width+'%',height:item.height+'%'}}>
            <h4 className="font-bold border-b border-stone-200 bg-stone-100 p-1 text-[10px]">{article?.title||'빈 기사 영역'}</h4>
            <div className="p-1 whitespace-pre-wrap break-words overflow-hidden"
              style={{fontSize:Math.max(8,Math.min(18,preview.fonts[item.articleId||'']||11))*(article?.appearance?normalizeArticleAppearance(article.appearance).fontSizePct/100:1)+'px',
                padding:(preview.articleStyles?.[item.articleId||'']?.paddingMm??2)+'mm',
                lineHeight:preview.articleStyles?.[item.articleId||'']?.lineHeight||1.35,
                fontWeight:preview.articleStyles?.[item.articleId||'']?.bold?'bold':undefined,
                fontStyle:preview.articleStyles?.[item.articleId||'']?.italic?'italic':undefined,
                textDecoration:preview.articleStyles?.[item.articleId||'']?.underline?'underline':undefined,
                textAlign:article?.appearance?normalizeArticleAppearance(article.appearance).textAlign:(preview.articleStyles?.[item.articleId||'']?.align||'left'),
                fontFamily:article?.appearance?normalizeArticleAppearance(article.appearance).fontFamily:(preview.faces?.[item.articleId||'']||'serif'),
                color:article?.appearance?normalizeArticleAppearance(article.appearance).color:(preview.ink?.[item.articleId||'']||'#111827')}}>
              {article?.subtitle&&<p className="italic font-bold">{article.subtitle}</p>}
              <ArticleVisualBody body={article?displayTypoPatches(article.content,preview.proofs?.[article.id]):''}
                inlineMarks={article?.inlineMarks?.length?article.inlineMarks:preview.inlineMarks?.[item.articleId||'']}
                paragraphAlignments={article?.paragraphAlignments} compact
                visuals={[
                  ...(photos[item.articleId||'']?[{key:'photo',src:photos[item.articleId||''],title:'기사 사진'}]:[]),
                  ...(charts[item.articleId||'']||[]).map(chart=>({key:chart.id,src:chart.imageData,title:chart.title}))
                ]}
                positions={mapPositions(imagePositions[item.articleId||'']||[])}
                widthStyles={preview.media?.[item.articleId||'']||{}}/>
              {article?.authorName&&<p className="text-[9px] text-right font-bold mt-1">
                {article.authorName} 기자
              </p>}
            </div>
          </div>;
        })}
      </div>
      {published&&<div aria-label="발간 확정 도장" className="pointer-events-none absolute inset-0 flex justify-center items-center z-20">
        <strong className="-rotate-12 text-3xl sm:text-5xl text-red-800/75 border-[5px] border-red-800/75 rounded-xl p-4 sm:p-6 tracking-widest">
          발간 확정
        </strong>
      </div>}
    </div>
  </section>;
}

import React from 'react';
import type {SharedPreview} from './lib/personalSharedPreview';
import type {ArticleChart} from './lib/personalArticleCharts';
import {PaperProof} from './PaperProof';
import type {ArticleImagePosition} from './lib/articleImagePositions';

export default function InvitedStudentSharedPreview({preview,charts={},photos={},imagePositions={},published=false,final=false,awaiting=false}:{awaiting?:boolean;preview:SharedPreview|null;charts?:Record<string,ArticleChart[]>;photos?:Record<string,string>;imagePositions?:Record<string,ArticleImagePosition[]>;final?:boolean;published?:boolean}){
  const [currentPage,setCurrentPage]=React.useState(1);
  if(!preview)return null;
  const articles=preview.articles.map(a=>({...a,submitted:true,authorUid:a.id,updatedAtToken:a.updatedAtToken??null}));
  const reporterNames=Object.fromEntries(articles.map(a=>[a.id,a.authorName||'']));
  const data={paperId:'view',title:preview.masthead.paperTitle,status:'REVIEW' as const,version:preview.baseVersion||1,
    slots:(preview.slots||[]).map(s=>({...s,reservedArticleId:null})),items:preview.items,articles,design:preview};
  const pageItems=preview.slots?.length?preview.slots:preview.items;
  const maxPage=Math.max(1,...pageItems.map(item=>item.page||1));
  return <section className="mt-5 border-t border-slate-200 pt-5 space-y-2">
    <h2 className="font-extrabold text-sm text-indigo-950">{published?'발간 확정':final?'발간 전 확인 · 읽기 전용':'함께 보는 신문 편집 화면'}</h2>
    {!final&&!published&&<p className="text-xs text-slate-600"><strong>읽기 전용</strong> · {awaiting?'발간 요청이 끝나 선생님이 지면을 검토하고 있습니다.':'편집장이 [지면 편집]에서 저장 및 공유한 신문입니다. 글과 사진은 여기에서 수정할 수 없습니다.'}</p>}
    <div className="flex flex-wrap justify-center gap-2">
      {Array.from({length:maxPage},(_,index)=>index+1).map(page=>
        <button type="button" key={page} onClick={()=>setCurrentPage(page)}
          className={'rounded-lg px-3 py-1.5 text-xs border font-bold '+(currentPage===page?'bg-indigo-900 text-white':'bg-white')}>
          {page}면
        </button>)}
    </div>
    <PaperProof input={{data,photos,charts,imagePositions,reporterNames}} page={Math.min(currentPage,maxPage)} stamp={published}/>
  </section>;
}

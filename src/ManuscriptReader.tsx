import React,{useEffect,useRef} from 'react';
import ArticleVisualBody from './ArticleVisualBody';
import type {ArticleChart} from './lib/personalArticleCharts';
import {mapPositions,type ArticleImagePosition} from './lib/articleImagePositions';

type Props={
  article:{title:string;subtitle:string;content:string};photo?:string;extras:ArticleChart[];
  positions:ArticleImagePosition[];onClose:()=>void;
};

export default function ManuscriptReader({article,photo,extras,positions,onClose}:Props){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return <dialog ref={ref} aria-labelledby="wp-original-title" onCancel={onClose}
    className="m-auto rounded-2xl shadow-2xl w-[94vw] max-w-3xl max-h-[88vh] overflow-auto backdrop:bg-slate-950/50">
    <div className="sticky top-0 z-10 flex justify-between items-center p-4 bg-white border-b">
      <strong className="text-indigo-900 text-sm">원문 전체 보기 · {article.content.length.toLocaleString()}자</strong>
      <button type="button" onClick={onClose} className="rounded-lg bg-indigo-900 text-white px-4 py-2">닫기</button>
    </div>
    <article className="bg-white p-5 sm:p-8 leading-loose text-base break-words flow-root">
      <h2 id="wp-original-title" className="text-2xl font-bold">{article.title}</h2>
      {article.subtitle&&<p className="text-slate-600">{article.subtitle}</p>}
      <ArticleVisualBody body={article.content} positions={mapPositions(positions)}
        visuals={[...(photo?[{key:'photo',src:photo,title:'사진 1'}]:[]),
          ...extras.map(v=>({key:v.id,src:v.imageData,title:v.title}))]}/>
    </article>
  </dialog>;
}

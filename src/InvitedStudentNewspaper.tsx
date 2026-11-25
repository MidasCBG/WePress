import React,{useEffect,useState} from 'react';
import { BookOpen, CheckCircle2, LogIn, Save } from 'lucide-react';
import {doc,onSnapshot} from 'firebase/firestore';
import {
  claimPersonalInvitation,getMyPersonalArticle,saveMyPersonalArticle,
  type StudentPersonalContext
} from './lib/personalStudent';

export default function InvitedStudentNewspaper({encoded}:{encoded:string}){
  const [ctx,setCtx]=useState<StudentPersonalContext|null>(null);
  const [title,setTitle]=useState('');
  const [subtitle,setSubtitle]=useState('');
  const [content,setContent]=useState('');
  const [submitted,setSubmitted]=useState(false);
  const [teacherFeedback,setTeacherFeedback]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [published,setPublished]=useState(false);
  const [revoked,setRevoked]=useState(false);
  useEffect(()=>{
    let disposed=false;
    (async()=>{
      try{
        const result=await claimPersonalInvitation(encoded);
        const article=await getMyPersonalArticle(result);
        if(disposed)return;
        setCtx(result);
        setTitle(article?.title||'');
        setSubtitle(article?.subtitle||'');
        setContent(article?.content||'');
        setSubmitted(article?.submitted||false);
        setTeacherFeedback(article?.teacherFeedback||'');
      }catch(e:any){if(!disposed)setError(e?.message||'학생 접속에 실패했습니다.');}
      finally{if(!disposed)setLoading(false);}
    })();
    return ()=>{disposed=true;};
  },[encoded]);
  useEffect(()=>{
    if(!ctx)return;
    const paperRef=doc(ctx.db,'teachers',ctx.link.teacherUid,'publicPapers',ctx.paperId);
    const accessRef=doc(ctx.db,'teachers',ctx.link.teacherUid,'studentAccess',ctx.uid);
    const articleRef=doc(ctx.db,'teachers',ctx.link.teacherUid,'newspapers',ctx.paperId,'articles',ctx.uid);
    const unsubscribePaper=onSnapshot(paperRef,snapshot=>{
      if(!snapshot.exists()){setRevoked(true);return;}
      setPublished(snapshot.data().status==='PUBLISHED');
    },()=>setRevoked(true));
    const unsubscribeAccess=onSnapshot(accessRef,snapshot=>{
      if(!snapshot.exists() || snapshot.data()?.active!==true ||
        snapshot.data().expiresAt?.toMillis?.()<=Date.now())setRevoked(true);
    },()=>setRevoked(true));
    const unsubscribeArticle=onSnapshot(articleRef,snapshot=>{
      if(snapshot.exists()){
        setTeacherFeedback(typeof snapshot.data().teacherFeedback==='string'?snapshot.data().teacherFeedback:'');
        setSubmitted(snapshot.data().submitted===true);
      }
    });
    return ()=>{unsubscribePaper();unsubscribeAccess();unsubscribeArticle();};
  },[ctx]);
  const save=async(final:boolean)=>{
    if(!ctx||busy||published||revoked)return;
    setBusy(true);setError('');
    try{
      await saveMyPersonalArticle(ctx,{title,subtitle,content,submitted:final});
      setSubmitted(final);
    }catch(e:any){setError(e?.message||'저장에 실패했습니다.');}
    finally{setBusy(false);}
  };
  return <main className="min-h-screen bg-stone-100 p-4 sm:p-8">
    <div className="mx-auto max-w-3xl rounded-3xl bg-white shadow-lg border border-stone-200 overflow-hidden">
      <header className="bg-stone-900 text-white p-6 flex items-center gap-3">
        <BookOpen className="w-7 h-7 text-amber-400"/>
        <div>
          <h1 className="text-xl font-extrabold">WePress · 초대받은 기자</h1>
          <p className="text-xs text-stone-300 mt-1">교사가 발급한 개인 신문사 초대 링크로 접속합니다.</p>
        </div>
      </header>
      <div className="p-6 space-y-4">
        {loading && <p role="status" className="text-slate-600">초대 확인 및 자료 불러오는 중…</p>}
        {error && <p role="alert" className="rounded-lg bg-rose-50 text-rose-800 p-3 text-sm">{error}</p>}
        {ctx && <>
          <p className="text-xs flex items-center gap-2 text-emerald-700 font-bold">
            <CheckCircle2 className="w-4 h-4"/> 교사가 승인한 신문사 접속 완료
          </p>
          {(published||revoked)&&<p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 font-bold">
            {revoked?'교사가 이 계정의 접속 권한을 종료했거나 이용 기한이 만료되었습니다.':'신문이 최종 발간되어 기사 수정이 종료되었습니다.'}
          </p>}
          {teacherFeedback&&<div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-1">
            <p className="font-extrabold text-sm text-amber-950">선생님의 원고 피드백</p>
            <p className="text-sm text-amber-900 whitespace-pre-wrap break-words">{teacherFeedback}</p>
            {!submitted&&!published&&!revoked&&<p className="text-xs text-amber-800">원고를 수정한 뒤 다시 [기사 제출]을 누르세요.</p>}
          </div>}
          <label className="block text-sm font-bold text-slate-800">기사 제목
            <input value={title} disabled={published||revoked} onChange={e=>setTitle(e.target.value)} maxLength={200}
              className="mt-1 block w-full rounded-xl border border-slate-300 p-3 text-base" placeholder="기사 제목을 입력하세요"/>
          </label>
          <label className="block text-sm font-bold text-slate-800">부제목 (선택)
            <input value={subtitle} disabled={published||revoked} onChange={e=>setSubtitle(e.target.value)}
              maxLength={250} className="mt-1 block w-full rounded-xl border border-slate-300 p-3 text-sm"
              placeholder="기사를 짧게 소개하는 부제목"/>
          </label>
          <label className="block text-sm font-bold text-slate-800">기사 본문
            <textarea value={content} disabled={published||revoked} onChange={e=>setContent(e.target.value)} rows={13}
              className="mt-1 block w-full rounded-xl border border-slate-300 p-3 text-sm leading-relaxed"
              placeholder="자신의 기사를 작성하세요"/>
          </label>
          <div className="flex flex-wrap gap-2 items-center">
            <button type="button" disabled={busy||!title.trim()||published||revoked}
              onClick={()=>save(false)}
              className="inline-flex items-center gap-2 rounded-xl border border-indigo-300 bg-white text-indigo-900 px-5 py-2.5 text-sm font-bold disabled:opacity-40">
              <Save className="w-4 h-4"/> 임시 저장
            </button>
            <button type="button" disabled={busy||!title.trim()||published||revoked}
              onClick={()=>save(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-900 text-white px-5 py-2.5 text-sm font-bold disabled:opacity-40">
              <LogIn className="w-4 h-4"/> 기사 제출
            </button>
            {submitted&&<span className="text-xs font-bold text-emerald-700">기사 제출 기록 있음</span>}
          </div>
          <p className="text-xs text-slate-500">이 기자 화면은 개인 Firestore에 글을 저장합니다. 초대 링크를 사용한 브라우저의 익명 인증 계정에 연결되며, 다른 브라우저에서는 이어쓰기를 보장하지 않습니다. 사진·지면 공동 편집은 아직 연결되지 않았습니다.</p>
        </>}
      </div>
    </div>
  </main>;
}

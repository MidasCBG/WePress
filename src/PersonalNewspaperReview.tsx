import React,{useCallback,useEffect,useState} from 'react';
import {collection,doc,getDoc,getDocs,onSnapshot,updateDoc} from 'firebase/firestore';
import {ArrowDown,ArrowUp,CheckCircle2,Printer,RefreshCcw,RotateCcw} from 'lucide-react';
import {connectTeacherFirestore,type PersonalNewspaper} from './lib/personalFirestore';
import {getFirebaseConnection} from './lib/firebaseProvisioning';
import {listStudentInvitations,revokeStudentInvitation,type TeacherInvitationRecord} from './lib/personalInvitations';
import PersonalSurveysPanel from './PersonalSurveysPanel';
import {listTeacherArticlePhotos} from './lib/personalPhotos';
import {
  loadEditorialSnapshot,saveEditorialLayout,publishEditorial,initialLayout,correctEditorialArticle,requestArticleRevision,
  type EditorialSnapshot,type PaperLayoutItem,
} from './lib/personalEditorial';

export default function PersonalNewspaperReview({session,paper,showToast,onClose}:{
  session:{userId:string;googleCredential?:string;googleEmail?:string};
  paper:PersonalNewspaper;
  showToast:(message:string,kind:string)=>void;
  onClose:()=>void;
}){
  const [data,setData]=useState<EditorialSnapshot|null>(null);
  const [photos,setPhotos]=useState<Record<string,string>>({});
  const [items,setItems]=useState<PaperLayoutItem[]>([]);
  const [busy,setBusy]=useState(false);
  const [sessions,setSessions]=useState<Array<{uid:string;active:boolean}>>([]);
  const [invitations,setInvitations]=useState<TeacherInvitationRecord[]>([]);
  const [error,setError]=useState('');
  const [remoteUpdate,setRemoteUpdate]=useState(false);
  const [editingId,setEditingId]=useState<string|null>(null);
  const [editTitle,setEditTitle]=useState('');
  const [editBody,setEditBody]=useState('');
  const [feedbackId,setFeedbackId]=useState<string|null>(null);
  const [feedbackText,setFeedbackText]=useState('');
  const connect=useCallback(async()=>{
    const connection=getFirebaseConnection(session.userId);
    if(!connection||connection.status!=='READY'||!session.googleCredential)
      throw Error('개인 저장 공간의 보안 설정을 완료해야 합니다.');
    return connectTeacherFirestore(connection,session.googleCredential,session.googleEmail);
  },[session.userId,session.googleCredential,session.googleEmail]);
  const refresh=useCallback(async()=>{
    setBusy(true);setError('');
    try{
      const ctx=await connect();
      const [snapshot,access,invitationList,photoList]=await Promise.all([
        loadEditorialSnapshot(ctx,paper.id),
        getDocs(collection(ctx.db,'teachers',ctx.uid,'studentAccess')),
        listStudentInvitations(ctx,paper.id),
        listTeacherArticlePhotos(ctx,paper.id),
      ]);
      setData(snapshot);setItems(snapshot.items);setRemoteUpdate(false);
      setInvitations(invitationList);
      setPhotos(Object.fromEntries(photoList.map(photo=>[photo.articleId,photo.dataUrl])));
      setEditingId(null);setFeedbackId(null);
      setSessions(access.docs.filter(d=>d.data().newspaperId===paper.id)
        .map(d=>({uid:d.id,active:d.data().active===true})));
    }catch(e:any){setError(e.message||'자료를 불러오지 못했습니다.');}
    finally{setBusy(false);}
  },[paper.id,connect]);
  useEffect(()=>{void refresh();},[refresh]);
  useEffect(()=>{
    let stopped=false;
    const unsubscribe:Array<()=>void>=[];
    (async()=>{
      try{
        const ctx=await connect();
        if(stopped)return;
        const sources=[
          doc(ctx.db,'teachers',ctx.uid,'newspapers',paper.id),
          collection(ctx.db,'teachers',ctx.uid,'newspapers',paper.id,'articles'),
          collection(ctx.db,'teachers',ctx.uid,'newspapers',paper.id,'articleImages')
        ];
        sources.forEach(source=>{
          let initial=true;
          unsubscribe.push(onSnapshot(source,()=>{
            if(initial){initial=false;return;}
            if(!stopped)setRemoteUpdate(true);
          },()=>{if(!stopped)setRemoteUpdate(true);}));
        });
      }catch{
        // Initial connection errors are presented by refresh().
      }
    })();
    return ()=>{stopped=true;unsubscribe.forEach(stop=>stop());};
  },[connect,paper.id]);

  const updateOrder=(id:string,direction:-1|1)=>{
    setItems(previous=>{
      const order=previous.map(item=>item.articleId);
      const index=order.indexOf(id);
      if(index<0)return previous;
      const next=index+direction;if(next<0||next>=order.length)return previous;
      [order[index],order[next]]=[order[next],order[index]];
      return generateOrder(order);
    });
  };
  const generateOrder=(ids:string[]):PaperLayoutItem[]=>{
    const rows=Math.max(1,Math.ceil(ids.length/2));
    return ids.map((articleId,index)=>({
      articleId,x:(index%2)*50,y:Math.floor(index/2)*(100/rows),
      width:50,height:100/rows,
    }));
  };
  const toggle=(id:string)=>{
    setItems(previous=>{
      const existing=previous.map(x=>x.articleId);
      return generateOrder(existing.includes(id)?existing.filter(x=>x!==id):[...existing,id]);
    });
  };
  const saveLayout=async()=>{
    if(!data)return;
    setBusy(true);setError('');
    try{
      const ctx=await connect();
      const version=await saveEditorialLayout(ctx,paper.id,items,data.version);
      setData({...data,items,status:'EDITING',version});
      showToast('신문 지면 배치가 개인 Firestore에 저장되었습니다.','success');
    }catch(e:any){setError(e.message||'저장하지 못했습니다.');}
    finally{setBusy(false);}
  };
  const publish=async()=>{
    if(!data)return;
    if(!window.confirm('배치된 기사를 최종 발간하시겠습니까? 발간 후 학생 원고 수정이 차단됩니다.'))return;
    setBusy(true);setError('');
    try{
      const ctx=await connect();
      await publishEditorial(ctx,paper.id,data.version);
      setData({...data,status:'PUBLISHED',version:data.version+1});
      showToast('신문 발간이 완료되었으며 학생 원고 수정이 차단됩니다.','success');
    }catch(e:any){setError(e.message||'발간에 실패했습니다.');}
    finally{setBusy(false);}
  };
  const correct=async()=>{
    if(!data||!editingId||busy)return;
    setBusy(true);setError('');
    try{
      const ctx=await connect();
      await correctEditorialArticle(ctx,paper.id,editingId,editTitle,editBody,data.version,
        data.articles.find(article=>article.id===editingId)?.updatedAtToken??null);
      const refreshed=await loadEditorialSnapshot(ctx,paper.id);
      setData(refreshed);setItems(refreshed.items);
      setEditingId(null);
      showToast('교사가 수정한 기사 내용이 개인 저장 공간에 반영되었습니다.','success');
    }catch(e:any){setError(e.message||'수정에 실패했습니다.');}
    finally{setBusy(false);}
  };
  const requestRevision=async()=>{
    if(!data||!feedbackId||busy)return;
    setBusy(true);setError('');
    try{
      const ctx=await connect();
      await requestArticleRevision(ctx,paper.id,feedbackId,feedbackText,data.version,
        data.articles.find(article=>article.id===feedbackId)?.updatedAtToken??null);
      const refreshed=await loadEditorialSnapshot(ctx,paper.id);
      setData(refreshed);setItems(refreshed.items);
      setFeedbackId(null);setFeedbackText('');
      showToast('학생 기사에 수정 요청을 전달했습니다.','success');
    }catch(e:any){setError(e.message||'수정 요청에 실패했습니다.');}
    finally{setBusy(false);}
  };
  const revokeInvite=async(invitation:TeacherInvitationRecord)=>{
    if(!window.confirm('이 학생 초대 링크를 무효화하시겠습니까? 이미 입장한 학생이면 접속 권한도 해제됩니다.'))return;
    setBusy(true);setError('');
    try{
      const ctx=await connect();
      await revokeStudentInvitation(ctx,paper.id,invitation.id);
      setInvitations(await listStudentInvitations(ctx,paper.id));
      if(invitation.studentUid)setSessions(previous=>previous.map(item=>
        item.uid===invitation.studentUid?{...item,active:false}:item));
      showToast('학생 초대 링크와 연결된 접속 권한을 해제했습니다.','success');
    }catch(e:any){setError(e?.message||'초대 취소에 실패했습니다.');}
    finally{setBusy(false);}
  };
  const revoke=async(uid:string)=>{
    if(!window.confirm('이 학생의 신문사 접근을 종료하시겠습니까? 작성한 원고는 보존됩니다.'))return;
    setBusy(true);setError('');
    try{
      const ctx=await connect();
      const ref=doc(ctx.db,'teachers',ctx.uid,'studentAccess',uid);
      const record=await getDoc(ref);
      if(!record.exists()||record.data().newspaperId!==paper.id)
        throw Error('이 신문사에 속한 학생이 아닙니다.');
      await updateDoc(ref,{active:false});
      setSessions(previous=>previous.map(v=>v.uid===uid?{...v,active:false}:v));
      showToast('학생의 접근 권한을 해제했습니다.','success');
    }catch(e:any){setError(e.message||'권한을 해제할 수 없습니다.');}
    finally{setBusy(false);}
  };
  const submitted=data?.articles.filter(a=>a.submitted)||[];
  const changed=!!data&&JSON.stringify(items)!==JSON.stringify(data.items);
  const printArticles=data?.status==='PUBLISHED' && data.items.length>0
    ? data.items.map(item=>data.articles.find(article=>article.id===item.articleId)).filter((article):article is NonNullable<typeof article>=>!!article&&article.submitted)
    : data?.articles.filter(article=>article.submitted)||[];
  return <section className="rounded-xl bg-white border border-indigo-200 p-4 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h4 className="text-sm font-extrabold text-indigo-950">{paper.title} · 원고·지면 편집</h4>
        <p className="text-xs text-slate-500">
          상태 {data?.status==='PUBLISHED'?'발간 완료':data?.status||'조회 중'} · 원고 {data?.articles.length||0}개 · 제출 {submitted.length}개
        </p>
      </div>
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={()=>void refresh()} className="rounded-lg border px-3 py-2 text-xs font-bold flex items-center gap-1">
          <RefreshCcw className="w-4 h-4"/> 새로고침
        </button>
        <button type="button" disabled={!data||busy||changed||remoteUpdate} onClick={()=>window.print()}
          className="rounded-lg border border-indigo-200 px-3 py-2 text-xs font-bold flex items-center gap-1 disabled:opacity-40">
          <Printer className="w-4 h-4"/> 원고 모음 인쇄·PDF
        </button>
        <button type="button" onClick={onClose} className="rounded-lg border px-3 py-2 text-xs">닫기</button>
      </div>
    </div>
    {error&&<p role="alert" className="p-3 text-xs rounded-lg bg-red-50 text-red-800">{error} 필요하면 새로고침 후 다시 확인해 주세요.</p>}
    {remoteUpdate&&<div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 border border-amber-200 p-3">
      <p className="text-xs font-semibold text-amber-900">신문사 또는 학생 원고가 다른 화면에서 변경되었습니다. 작업을 저장하기 전 최신 자료를 확인하세요.</p>
      <button type="button" disabled={busy} onClick={()=>{
        if((JSON.stringify(items)!==JSON.stringify(data?.items)||editingId||feedbackId) &&
          !window.confirm('현재 저장되지 않은 교사 편집 내용을 버리고 최신 자료를 불러오시겠습니까?'))return;
        void refresh();
      }} className="rounded-lg bg-amber-900 text-white px-3 py-2 text-xs font-bold disabled:opacity-40">최신 내용 불러오기</button>
    </div>}

    {data&&<>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-2">
          <h5 className="text-xs font-extrabold">제출된 기사 · 배치 선택</h5>
          {submitted.length===0&&<p className="text-xs text-slate-500">제출된 기사가 없습니다.</p>}
          {submitted.map(article=><div key={article.id} className="border border-slate-200 rounded-lg p-3 space-y-2">
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2 flex-1 text-xs font-bold">
                <input type="checkbox" disabled={busy||data.status==='PUBLISHED'}
                  checked={items.some(x=>x.articleId===article.id)} onChange={()=>toggle(article.id)}/>
                {article.title||'제목 없음'}
              </label>
              {items.some(x=>x.articleId===article.id)&&data.status!=='PUBLISHED'&&
                <div className="flex gap-1">
                  <button type="button" aria-label="위로" onClick={()=>updateOrder(article.id,-1)} className="border rounded p-1"><ArrowUp className="w-3.5 h-3.5"/></button>
                  <button type="button" aria-label="아래로" onClick={()=>updateOrder(article.id,1)} className="border rounded p-1"><ArrowDown className="w-3.5 h-3.5"/></button>
                </div>}
            </div>
            <p className="text-[11px] text-slate-600 whitespace-pre-wrap break-words max-h-20 overflow-y-auto">{article.content}</p>
            {photos[article.id]&&<img src={photos[article.id]} alt={article.title+' 기사 사진'} className="max-w-full max-h-40 object-contain rounded-lg border border-slate-100"/>}
            {article.teacherFeedback&&<p className="rounded bg-amber-50 p-2 text-[11px] text-amber-900 whitespace-pre-wrap">{article.teacherFeedback}</p>}
            {data.status!=='PUBLISHED'&&<div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy||changed}
                onClick={()=>{setEditingId(article.id);setFeedbackId(null);setEditTitle(article.title);setEditBody(article.content);}}
                className="border rounded-lg px-2 py-1 text-[11px] font-bold disabled:opacity-40">
                기사 내용 교정
              </button>
              <button type="button" disabled={busy||changed}
                onClick={()=>{setFeedbackId(article.id);setEditingId(null);setFeedbackText(article.teacherFeedback||'');}}
                className="border rounded-lg px-2 py-1 text-[11px] font-bold disabled:opacity-40">
                학생에게 수정 요청
              </button>
            </div>}
          
          </div>)}
          {feedbackId&&<div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2">
            <h6 className="text-xs font-extrabold text-amber-900">기사 수정 요청 · 학생 본인에게만 표시</h6>
            <textarea value={feedbackText} maxLength={2000} onChange={e=>setFeedbackText(e.target.value)}
              rows={4} className="w-full rounded-lg border p-2 text-xs" aria-label="학생에게 전할 수정 요청"/>
            <div className="flex gap-2">
              <button type="button" disabled={busy||!feedbackText.trim()} onClick={requestRevision}
                className="rounded-lg bg-amber-800 text-white px-3 py-2 text-xs font-bold disabled:opacity-40">수정 요청 보내기</button>
              <button type="button" disabled={busy} onClick={()=>setFeedbackId(null)}
                className="rounded-lg border border-amber-200 px-3 py-2 text-xs">취소</button>
            </div>
          </div>}
          {editingId&&<div className="rounded-xl border border-indigo-300 bg-indigo-50 p-3 space-y-2">
            <h6 className="text-xs font-extrabold text-indigo-900">기사 교정</h6>
            <input value={editTitle} maxLength={200} onChange={e=>setEditTitle(e.target.value)}
              className="w-full rounded-lg border p-2 text-sm" aria-label="교정 기사 제목"/>
            <textarea value={editBody} onChange={e=>setEditBody(e.target.value)} rows={6}
              className="w-full rounded-lg border p-2 text-xs leading-relaxed" aria-label="교정 기사 본문"/>
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={correct}
                className="rounded-lg bg-indigo-900 px-3 py-2 text-white text-xs font-bold disabled:opacity-40">교정 저장</button>
              <button type="button" disabled={busy} onClick={()=>setEditingId(null)}
                className="rounded-lg border border-indigo-200 px-3 py-2 text-xs">취소</button>
            </div>
          </div>}
          <button type="button" disabled={busy||data.status==='PUBLISHED'}
            onClick={()=>setItems(initialLayout(data.articles))}
            className="text-xs border border-indigo-200 px-3 py-2 rounded-lg flex items-center gap-1">
            <RotateCcw className="w-4 h-4"/> 제출 기사 자동 배치
          </button>
        </div>
        <div className="space-y-2">
          <h5 className="text-xs font-extrabold">지면 미리보기 · 2단 구성</h5>
          <div className="relative w-full aspect-[1/1.414] border-2 border-slate-300 bg-[#f8f3e8] overflow-hidden">
            <div className="absolute inset-x-0 top-0 text-center text-sm font-serif font-black py-3 border-b border-stone-500">{data.title}</div>
            <div className="absolute inset-x-3 top-14 bottom-3">
              {items.map(item=>{
                const article=data.articles.find(a=>a.id===item.articleId);
                return <div key={item.articleId} style={{
                  left:item.x+'%',top:item.y+'%',width:item.width+'%',height:item.height+'%'
                }} className="absolute border border-stone-400 bg-white/60 overflow-hidden p-2">
                  <div className="font-bold text-[11px] break-words">{article?.title||'원고 없음'}</div>
                  {article?.subtitle&&<div className="text-[9px] italic break-words">{article.subtitle}</div>}
                  {photos[item.articleId]&&<img src={photos[item.articleId]} alt="" className="w-full max-h-[38%] object-contain mt-1"/>}
                  <p className="text-[9px] whitespace-pre-wrap break-words mt-1">{article?.content||''}</p>
                </div>;
              })}
            </div>
          </div>
          <p className="text-[11px] text-slate-500">현재는 텍스트 기사 자동 배치 미리보기입니다. 기존 고급 지면 편집기의 드래그·이미지 기능은 별도로 통합해야 합니다.</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 items-center border-t pt-3">
        <button type="button" onClick={saveLayout}
          disabled={busy||!changed||data.status==='PUBLISHED'}
          className="rounded-lg bg-indigo-800 text-white px-4 py-2 text-xs font-bold disabled:opacity-40">
          배치 저장
        </button>
        <button type="button" onClick={publish}
          disabled={busy||changed||data.status==='PUBLISHED'||items.length===0}
          className="rounded-lg bg-stone-900 text-amber-300 px-4 py-2 text-xs font-bold disabled:opacity-40 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4"/> 교사 최종 발간
        </button>
        {changed&&<p className="text-xs text-amber-800">배치 변경 사항을 저장해야 발간할 수 있습니다.</p>}
      </div>
      <PersonalSurveysPanel session={session} paperId={paper.id} showToast={showToast}/>
      <div className="rounded-lg bg-indigo-50 border border-indigo-100 p-3 space-y-2">
        <h5 className="text-xs font-bold text-indigo-950">학생 초대 관리 · {invitations.length}개</h5>
        {invitations.length===0&&<p className="text-xs text-slate-500">발급한 초대 링크가 없습니다.</p>}
        {invitations.map(invitation=><div key={invitation.id}
          className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-lg border border-indigo-100 p-2 text-xs">
          <div className="space-y-1">
            <div className="font-semibold">{invitation.status==='revoked'?'취소됨':invitation.status==='claimed'?'학생 입장 완료':'발급됨'}</div>
            <p className="text-slate-500">
              {invitation.status==='open'?'링크 만료': '최초 링크 만료'}:
              {' '}{invitation.expiresAt?.toDate?.().toLocaleString('ko-KR')||'확인 필요'}
            </p>
          </div>
          {invitation.status!=='revoked'&&
            <button type="button" disabled={busy} onClick={()=>void revokeInvite(invitation)}
              className="rounded border border-rose-300 text-rose-900 px-2 py-1 disabled:opacity-40">
              초대·접속 취소
            </button>}
        </div>)}
      </div>
      <div className="rounded-lg bg-slate-50 border p-3 space-y-2">
        <h5 className="text-xs font-bold">학생 접속 {sessions.length}개</h5>
        {sessions.map(student=><div key={student.uid} className="flex gap-2 items-center text-xs">
          <span className="font-mono">{student.uid.slice(0,10)}…</span>
          <span>{student.active?'허용 중':'해제됨'}</span>
          {student.active&&<button type="button" disabled={busy} onClick={()=>revoke(student.uid)}
            className="rounded border border-rose-300 bg-white text-rose-800 px-2 py-1 disabled:opacity-40">접속 해제</button>}
        </div>)}
      </div>
    </>}
    <style>{`@media screen {
      #wepress-personal-print { display: none !important; }
    }
    @media print {
      @page { size: A4; margin: 16mm; }
      body * { visibility: hidden !important; }
      #wepress-personal-print, #wepress-personal-print * {
        visibility: visible !important;
      }
      #wepress-personal-print {
        display: block !important; position: absolute; top: 0; left: 0;
        width: 100%; color: #111; background: white;
      }
      #wepress-personal-print .paper-articles {
        display: block; column-count: 2; column-gap: 10mm;
        column-rule: 1px solid #ccc;
      }
      #wepress-personal-print .paper-story {
        break-inside: avoid-column; page-break-inside: avoid;
        margin: 0 0 7mm;
      }
    }`}</style>
    {data&&<div id="wepress-personal-print" aria-hidden="true" className="text-stone-950">
      <header className="border-b-4 border-stone-800 pb-3 mb-5">
        <h1 className="font-serif font-black text-3xl text-center">{data.title}</h1>
        <p className="text-center text-xs mt-2">WePress · 원고 모음 인쇄본 · {new Date().toLocaleDateString('ko-KR')}</p>
      </header>
      <div className="paper-articles">
        {printArticles.map(a=><article key={a.id} className="paper-story">
          <h2 className="font-serif font-black text-lg mb-2">{a.title}</h2>
          {a.subtitle&&<p className="text-sm font-semibold italic mb-2">{a.subtitle}</p>}
          {photos[a.id]&&<img src={photos[a.id]} alt={a.title+' 사진'} style={{maxWidth:'100%',maxHeight:'70mm',objectFit:'contain',marginBottom:'3mm'}}/>}
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{a.content}</p>
        </article>)}
      </div>
      {printArticles.length===0&&<p>인쇄할 제출 원고가 없습니다.</p>}
    </div>}
  </section>;
}

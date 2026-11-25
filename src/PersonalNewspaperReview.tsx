import React,{useEffect,useState} from 'react';
import {collection,doc,getDoc,getDocs,updateDoc} from 'firebase/firestore';
import {CheckCircle2, RefreshCcw} from 'lucide-react';
import {
 connectTeacherFirestore,listPersonalArticles,listPersonalNewspapers,savePersonalLayout,
 type PersonalArticle,type PersonalNewspaper
} from './lib/personalFirestore';
import {getFirebaseConnection} from './lib/firebaseProvisioning';

export default function PersonalNewspaperReview({session,paper,showToast,onClose}:{
  session:{userId:string;googleCredential?:string;googleEmail?:string};
  paper:PersonalNewspaper;
  showToast:(message:string,kind:string)=>void;
  onClose:()=>void;
}){
  const [articles,setArticles]=useState<PersonalArticle[]>([]);
  const [status,setStatus]=useState(paper.status as string);
  const [busy,setBusy]=useState(false);
  const [studentSessions,setStudentSessions]=useState<Array<{uid:string;active:boolean}>>([]);
  const connect=async()=>{
    const connection=getFirebaseConnection(session.userId);
    if(!connection||connection.status!=='READY'||!session.googleCredential)
      throw Error('개인 저장 공간 보안 설정을 완료해야 합니다.');
    return connectTeacherFirestore(connection,session.googleCredential,session.googleEmail);
  };
  const refresh=async()=>{
    setBusy(true);
    try{
      const ctx=await connect();
      const paperDoc=await getDoc(doc(ctx.db,'teachers',ctx.uid,'newspapers',paper.id));
      if(!paperDoc.exists())throw Error('신문사 자료가 없습니다.');
      setStatus(paperDoc.data().status||'WRITING');
      setArticles(await listPersonalArticles(ctx,paper.id));
      const access=await getDocs(collection(ctx.db,'teachers',ctx.uid,'studentAccess'));
      setStudentSessions(access.docs.filter(d=>d.data().newspaperId===paper.id)
        .map(d=>({uid:d.id,active:d.data().active===true})));
    }catch(e:any){showToast('기사 목록 확인 실패: '+e.message,'error');}
    finally{setBusy(false);}
  };
  useEffect(()=>{refresh();},[paper.id]);
  const revoke=async(uid:string)=>{
    if(!window.confirm('이 학생의 개인 신문사 접근 권한을 종료하시겠습니까? 저장된 원고는 보존됩니다.'))return;
    setBusy(true);
    try{
      const ctx=await connect();
      const ref=doc(ctx.db,'teachers',ctx.uid,'studentAccess',uid);
      const record=await getDoc(ref);
      if(!record.exists()||record.data().newspaperId!==paper.id)
        throw Error('이 신문사에 속한 학생 세션이 아닙니다.');
      await updateDoc(ref,{active:false});
      setStudentSessions(prev=>prev.map(x=>x.uid===uid?{...x,active:false}:x));
      showToast('학생의 개인 신문사 접속 권한을 종료했습니다.','success');
    }catch(e:any){showToast('학생 접속 해제 실패: '+e.message,'error');}
    finally{setBusy(false);}
  };
  const publish=async()=>{
    if(!window.confirm('기사를 검토했습니까? 최종 발간하면 학생이 원고를 수정할 수 없습니다. 계속할까요?'))return;
    setBusy(true);
    try{
      const ctx=await connect();
      const ref=doc(ctx.db,'teachers',ctx.uid,'newspapers',paper.id);
      const current=await getDoc(ref);
      if(!current.exists())throw Error('신문사 자료가 없습니다.');
      const values=current.data();
      if(values.status==='PUBLISHED')throw Error('이미 발간되었습니다.');
      await savePersonalLayout(ctx,paper.id,values.layoutItems||[],values.memos||[],'PUBLISHED');
      setStatus('PUBLISHED');
      showToast('개인 저장 공간의 신문사 발간을 완료했습니다.','success');
    }catch(e:any){showToast('최종 발간 실패: '+e.message,'error');}
    finally{setBusy(false);}
  };
  return <section className="rounded-xl bg-white border border-indigo-200 p-4 space-y-3">
    <div className="flex items-center justify-between gap-3">
      <div>
        <h4 className="font-extrabold text-sm text-indigo-900">{paper.title} · 기사 검토</h4>
        <p className="text-xs text-slate-500">개인 저장 공간의 학생 원고와 발간 상태</p>
      </div>
      <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs">닫기</button>
    </div>
    <p className="text-xs font-bold">신문 상태: {status==='PUBLISHED'?'발간 완료':status} · 기사 {articles.length}건</p>
    <button type="button" onClick={refresh} disabled={busy}
      className="inline-flex items-center gap-2 border border-slate-300 px-3 py-2 rounded-lg text-xs font-bold disabled:opacity-50">
      <RefreshCcw className="w-4 h-4"/> 기사 새로고침
    </button>
    <div className="space-y-2 max-h-72 overflow-y-auto">
      {articles.map(a=><article key={a.id} className="rounded-lg border border-slate-200 p-3">
        <div className="text-xs font-bold text-stone-900">{a.title||'제목 없음'}</div>
        <p className="whitespace-pre-wrap break-words text-xs text-slate-700 mt-2">{a.content||''}</p>
        <p className="text-[11px] text-slate-500 mt-2">{a.submitted?'제출됨':'작성 중'}</p>
      </article>)}
      {!articles.length&&<p className="text-xs text-slate-500">등록된 기사가 없습니다.</p>}
    </div>
    <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-2">
      <div className="text-xs font-bold text-slate-800">초대받은 학생 세션 {studentSessions.length}개</div>
      {studentSessions.map(st=><div key={st.uid} className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
        <span className="font-mono">{st.uid.slice(0,10)}…</span>
        <span>{st.active?'접속 허용':'접속 해제'}</span>
        {st.active&&<button type="button" disabled={busy} onClick={()=>revoke(st.uid)}
          className="rounded-lg border border-rose-300 bg-white text-rose-800 px-2 py-1 disabled:opacity-40">접속 해제</button>}
      </div>)}
    </div>
    <button type="button" onClick={publish} disabled={busy||status==='PUBLISHED'}
      className="flex items-center gap-2 bg-indigo-900 text-white text-xs font-bold rounded-lg px-4 py-2.5 disabled:opacity-40">
      <CheckCircle2 className="w-4 h-4"/> 교사 최종 발간
    </button>
    <p className="text-[11px] text-slate-500">이 검토 화면은 개인 Firestore의 기사 텍스트와 발간 잠금을 처리합니다. 기존 신문 지면 편집기와의 자동 동기화는 아직 연결되지 않았습니다.</p>
  </section>;
}

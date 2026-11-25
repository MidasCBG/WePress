import React,{useCallback,useEffect,useState} from 'react';
import {BarChart3,Plus,RefreshCcw,Lock,Unlock} from 'lucide-react';
import {connectTeacherFirestore} from './lib/personalFirestore';
import {getFirebaseConnection} from './lib/firebaseProvisioning';
import {
  createPersonalSurvey,listTeacherSurveyResults,setSurveyActive,type SurveyResult
} from './lib/personalSurveys';

export default function PersonalSurveysPanel({session,paperId,showToast}:{
  session:{userId:string;googleCredential?:string;googleEmail?:string};
  paperId:string;
  showToast:(message:string,kind:string)=>void;
}){
  const [surveys,setSurveys]=useState<SurveyResult[]>([]);
  const [question,setQuestion]=useState('');
  const [options,setOptions]=useState(['','']);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const connect=useCallback(async()=>{
    const connection=getFirebaseConnection(session.userId);
    if(!connection||connection.status!=='READY'||!session.googleCredential)
      throw Error('개인 저장 공간 연결을 먼저 확인해 주세요.');
    return connectTeacherFirestore(connection,session.googleCredential,session.googleEmail);
  },[session.userId,session.googleCredential,session.googleEmail]);
  const refresh=useCallback(async()=>{
    setBusy(true);setError('');
    try{
      const ctx=await connect();
      setSurveys(await listTeacherSurveyResults(ctx,paperId));
    }catch(e:any){setError(e?.message||'설문을 불러오지 못했습니다.');}
    finally{setBusy(false);}
  },[connect,paperId]);
  useEffect(()=>{void refresh();},[refresh]);
  const add=async()=>{
    if(busy)return;setBusy(true);setError('');
    try{
      const ctx=await connect();
      await createPersonalSurvey(ctx,paperId,question,options);
      setQuestion('');setOptions(['','']);
      setSurveys(await listTeacherSurveyResults(ctx,paperId));
      showToast('개인 신문사에 설문을 추가했습니다.','success');
    }catch(e:any){setError(e?.message||'설문을 만들지 못했습니다.');}
    finally{setBusy(false);}
  };
  const toggle=async(survey:SurveyResult)=>{
    setBusy(true);setError('');
    try{
      const ctx=await connect();
      await setSurveyActive(ctx,paperId,survey.id,!survey.active);
      setSurveys(await listTeacherSurveyResults(ctx,paperId));
      showToast(survey.active?'설문을 종료했습니다.':'설문을 다시 열었습니다.','success');
    }catch(e:any){setError(e?.message||'설문 상태를 변경하지 못했습니다.');}
    finally{setBusy(false);}
  };
  return <section className="rounded-xl border border-indigo-200 bg-white p-4 space-y-4" aria-label="개인 신문사 설문 조사">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="flex gap-2 items-center text-sm font-extrabold text-indigo-950"><BarChart3 className="w-5 h-5"/> 신문사 설문 조사</h4>
      <button type="button" disabled={busy} onClick={()=>void refresh()}
        className="flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs disabled:opacity-50">
        <RefreshCcw className="w-4 h-4"/> 응답 집계 새로고침
      </button>
    </header>
    <p className="text-xs text-slate-600">초대된 학생만 1회 응답할 수 있습니다. 학생별 응답 내용은 다른 학생에게 보이지 않으며 교사는 선택지별 합계만 확인합니다.</p>
    {error&&<p role="alert" className="rounded-lg bg-rose-50 text-rose-800 p-3 text-xs">{error}</p>}
    <div className="rounded-lg bg-indigo-50/60 border border-indigo-100 p-3 space-y-2">
      <label className="block text-xs font-bold">설문 질문
        <input value={question} onChange={e=>setQuestion(e.target.value)} maxLength={200}
          className="mt-1 w-full rounded-lg border border-indigo-200 p-2 text-sm" placeholder="어떤 주제를 조사하고 싶나요?"/>
      </label>
      <div className="grid sm:grid-cols-2 gap-2">
        {options.map((value,index)=><label key={index} className="block text-xs font-bold">선택지 {index+1}
          <input value={value} maxLength={100}
            onChange={e=>setOptions(prev=>prev.map((text,i)=>i===index?e.target.value:text))}
            className="mt-1 w-full rounded-lg border border-indigo-200 p-2 text-xs"
            placeholder={'응답 '+(index+1)}/>
        </label>)}
      </div>
      <div className="flex flex-wrap gap-2">
        {options.length<6&&<button type="button" onClick={()=>setOptions(prev=>[...prev,''])}
          className="rounded-lg border px-3 py-2 text-xs">선택지 추가</button>}
        {options.length>2&&<button type="button" onClick={()=>setOptions(prev=>prev.slice(0,-1))}
          className="rounded-lg border px-3 py-2 text-xs">마지막 선택지 삭제</button>}
        <button type="button" disabled={busy||!question.trim()||options.some(option=>!option.trim())} onClick={add}
          className="rounded-lg bg-indigo-900 px-3 py-2 text-white text-xs font-bold flex items-center gap-1 disabled:opacity-40">
          <Plus className="w-4 h-4"/> 설문 만들기
        </button>
      </div>
    </div>
    <div className="space-y-3">
      {surveys.length===0&&<p className="text-xs text-slate-500">등록된 설문이 없습니다.</p>}
      {surveys.map(survey=><div key={survey.id} className="rounded-lg border border-slate-200 p-3 space-y-2">
        <div className="flex flex-wrap justify-between gap-2 items-start">
          <div>
            <p className="text-xs font-extrabold text-slate-900">{survey.question}</p>
            <p className="text-[11px] text-slate-500">{survey.active?'진행 중':'종료됨'} · 유효 응답 {survey.total}건</p>
          </div>
          <button type="button" disabled={busy} onClick={()=>void toggle(survey)}
            className="rounded-lg border px-3 py-1.5 text-xs flex items-center gap-1 disabled:opacity-40">
            {survey.active?<Lock className="w-3.5 h-3.5"/>:<Unlock className="w-3.5 h-3.5"/>}
            {survey.active?'종료':'재개'}
          </button>
        </div>
        {survey.options.map((choice,index)=><div key={index} className="space-y-1">
          <div className="flex justify-between text-xs text-slate-700">
            <span>{choice}</span><span>{survey.counts[index]||0}명</span>
          </div>
          <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
            <div className="h-full bg-indigo-600" style={{width:(survey.total?100*(survey.counts[index]||0)/survey.total:0)+'%'}}/>
          </div>
        </div>)}
      </div>)}
    </div>
  </section>;
}

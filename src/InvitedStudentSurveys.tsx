import React,{useCallback,useEffect,useState} from 'react';
import {BarChart3,CheckCircle2,RefreshCcw} from 'lucide-react';
import type {StudentPersonalContext} from './lib/personalStudent';
import {
  listPersonalSurveys,getMySurveyAnswer,submitMySurveyAnswer,type PersonalSurvey
} from './lib/personalSurveys';

export default function InvitedStudentSurveys({ctx,disabled}:{
  ctx:StudentPersonalContext;disabled:boolean;
}){
  const [surveys,setSurveys]=useState<PersonalSurvey[]>([]);
  const [answers,setAnswers]=useState<Record<string,number>>({});
  const [selected,setSelected]=useState<Record<string,number>>({});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const refresh=useCallback(async()=>{
    setBusy(true);setError('');
    try{
      const list=await listPersonalSurveys(ctx);
      setSurveys(list);
      const entries=await Promise.all(list.map(async survey=>{
        const choice=await getMySurveyAnswer(ctx,survey.id);
        return [survey.id,choice] as const;
      }));
      const results:Record<string,number>={};
      for(const [id,choice] of entries)if(choice!==null)results[id]=choice;
      setAnswers(results);
    }catch(e:any){setError(e?.message||'설문을 불러오지 못했습니다.');}
    finally{setBusy(false);}
  },[ctx]);
  useEffect(()=>{void refresh();},[refresh]);
  const answer=async(survey:PersonalSurvey)=>{
    const choice=selected[survey.id];
    if(choice===undefined||disabled||busy)return;
    setBusy(true);setError('');setNotice('');
    try{
      await submitMySurveyAnswer(ctx,survey.id,choice);
      setAnswers(prev=>({...prev,[survey.id]:choice}));
      setNotice('설문 응답이 저장되었습니다. 응답은 한 번만 제출할 수 있습니다.');
    }catch(e:any){setError(e?.message||'응답을 저장하지 못했습니다.');}
    finally{setBusy(false);}
  };
  return <section className="mt-5 border-t border-slate-200 pt-5 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-sm font-extrabold text-indigo-900">
        <BarChart3 className="w-5 h-5"/> 신문사 설문 조사
      </h2>
      <button type="button" disabled={busy} onClick={()=>void refresh()}
        className="flex items-center gap-1 rounded-lg border px-2 py-1 text-xs disabled:opacity-40">
        <RefreshCcw className="w-4 h-4"/> 설문 새로고침
      </button>
    </div>
    <p className="text-xs text-slate-600">선생님이 만든 설문에 학생별로 한 번만 응답할 수 있습니다. 다른 친구의 응답은 공개되지 않습니다.</p>
    {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-xs text-red-800">{error}</p>}
    {notice&&<p role="status" className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</p>}
    {surveys.length===0&&<p className="text-xs text-slate-500">현재 진행 중인 설문이 없습니다.</p>}
    {surveys.map(survey=><div key={survey.id} className="border border-indigo-100 rounded-xl p-4 space-y-3">
      <h3 className="text-sm font-bold">{survey.question}</h3>
      {answers[survey.id]!==undefined?
        <p className="inline-flex items-center gap-2 text-xs text-emerald-800">
          <CheckCircle2 className="w-4 h-4"/> 응답 완료: {survey.options[answers[survey.id]]}
        </p>
      :!survey.active?
        <p className="text-xs text-slate-500">종료된 설문입니다.</p>
      :<div className="space-y-2">
        <fieldset disabled={disabled||busy} className="space-y-2">
          <legend className="sr-only">{survey.question} 선택지</legend>
          {survey.options.map((option,index)=><label key={index}
            className="flex gap-2 items-center rounded-lg border border-slate-200 p-2 text-sm">
            <input type="radio" name={'survey-'+survey.id}
              checked={selected[survey.id]===index}
              onChange={()=>setSelected(prev=>({...prev,[survey.id]:index}))}/>
            {option}
          </label>)}
        </fieldset>
        <button type="button" disabled={disabled||busy||selected[survey.id]===undefined}
          onClick={()=>void answer(survey)}
          className="rounded-lg bg-indigo-900 px-4 py-2 text-white text-xs font-bold disabled:opacity-40">
          설문 응답 제출
        </button>
      </div>}
    </div>)}
  </section>;
}

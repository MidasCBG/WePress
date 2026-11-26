import React,{useEffect,useState} from 'react';
import {collection,onSnapshot} from 'firebase/firestore';
import {BarChart3,Plus,RefreshCcw,X,CheckCircle2,Download} from 'lucide-react';
import type {StudentPersonalContext} from './lib/personalStudent';
import {
  watchClassSurveys,watchOwnSurveyReply,watchClassSurveyReplies,classSurveyFolder,
  createClassSurvey,submitClassSurvey,closeClassSurvey,aggregateClassSurvey,
  type ClassSurvey,type ClassSurveyQuestion,type ClassSurveyAnswer,type ClassSurveyResponse,type SurveyAudience
} from './lib/studentClassSurveys';
import {renderSurveyChartPng,type SurveyChartKind} from './lib/surveyCharts';

const newQuestion=():ClassSurveyQuestion=>({
  id:'q'+crypto.randomUUID().replace(/-/g,'').slice(0,20),
  type:'SINGLE',text:'',required:true,options:['',''],maxSelect:2,allowOther:false
});
export default function StudentClassSurveys({ctx,disabled,onChartReady}:{
  ctx:StudentPersonalContext;disabled:boolean;
  onChartReady?:(survey:ClassSurvey,question:ClassSurveyQuestion,image:string)=>Promise<void>;
}){
  const [surveys,setSurveys]=useState<ClassSurvey[]>([]);
  const [ownReplies,setOwnReplies]=useState<Record<string,boolean>>({});
  const [replies,setReplies]=useState<Record<string,ClassSurveyResponse[]>>({});
  const [classRoster,setClassRoster]=useState<Array<{id:string;name:string;status:string}>>([]);
  const [active,setActive]=useState<ClassSurvey|null>(null);
  const [answers,setAnswers]=useState<Record<string,ClassSurveyAnswer>>({});
  const [compose,setCompose]=useState(false);
  const [title,setTitle]=useState('');
  const [audience,setAudience]=useState<SurveyAudience>('CLASS');
  const [questions,setQuestions]=useState<ClassSurveyQuestion[]>([newQuestion()]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [graphTypes,setGraphTypes]=useState<Record<string,SurveyChartKind>>({});
  const [graphQuestions,setGraphQuestions]=useState<Record<string,string>>({});
  useEffect(()=>{
    if(!ctx.classroom)return;
    return watchClassSurveys(ctx,setSurveys,e=>setError('설문 목록 동기화 실패: '+e.message));
  },[ctx.db,ctx.uid,ctx.paperId,ctx.classroom?.year,ctx.classroom?.classNum]);
  useEffect(()=>{
    if(!ctx.classroom)return;
    const folderId=classSurveyFolder(ctx);
    return onSnapshot(collection(ctx.db,'teachers',ctx.link.teacherUid,'classLobbies',folderId,'students'),
      snapshot=>setClassRoster(snapshot.docs.map(d=>({
        id:d.id,name:String(d.data().name||''),status:String(d.data().status||'')
      }))),error=>setError('응답 대상 명단 동기화 실패: '+error.message));
  },[ctx.db,ctx.uid,ctx.link.teacherUid,ctx.classroom?.year,ctx.classroom?.grade,ctx.classroom?.classNum]);
  useEffect(()=>{
    const stops=surveys.map(survey=>survey.creatorUid===ctx.uid
      ? watchClassSurveyReplies(ctx,survey.id,list=>setReplies(old=>({...old,[survey.id]:list})),
          e=>setError('응답 집계 실패: '+e.message))
      : watchOwnSurveyReply(ctx,survey.id,response=>setOwnReplies(old=>({...old,[survey.id]:!!response})),
          e=>setError('응답 확인 실패: '+e.message)));
    return ()=>stops.forEach(stop=>stop());
  },[ctx.db,ctx.uid,ctx.paperId,surveys.map(s=>s.id+':'+s.creatorUid).join('|')]);
  const received=surveys.filter(s=>s.creatorUid!==ctx.uid&&s.active&&!ownReplies[s.id]
    &&(s.audience!=='NEWSPAPER'||s.newspaperId===ctx.paperId));
  const created=surveys.filter(s=>s.creatorUid===ctx.uid);
  const updateQuestion=(id:string,patch:Partial<ClassSurveyQuestion>)=>
    setQuestions(old=>old.map(q=>q.id===id?{...q,...patch}:q));
  const create=async(e:React.FormEvent)=>{
    e.preventDefault();if(busy||disabled)return;
    setBusy(true);setError('');setNotice('');
    try{
      await createClassSurvey(ctx,title,questions,audience);
      setCompose(false);setTitle('');setQuestions([newQuestion()]);
      setNotice((audience==='NEWSPAPER'?'신문사 직원':'같은 학급 학생')+'에게 설문 요청이 전달되었습니다.');
    }catch(e:any){setError(e?.message||'설문 생성 실패');}
    finally{setBusy(false);}
  };
  const submit=async(e:React.FormEvent)=>{
    e.preventDefault();if(!active||busy||disabled)return;
    setBusy(true);setError('');setNotice('');
    try{
      await submitClassSurvey(ctx,active.id,Object.values(answers));
      setActive(null);setAnswers({});
      setNotice('설문을 제출했습니다. 이미 제출한 설문에는 다시 응답할 수 없습니다.');
    }catch(e:any){setError(e?.message||'설문 응답 실패');}
    finally{setBusy(false);}
  };
  const close=async(survey:ClassSurvey)=>{
    if(busy||disabled||!window.confirm('응답하지 않은 학생이 있어도 설문을 마감하고 결과를 확정하시겠습니까?'))return;
    setBusy(true);setError('');
    try{await closeClassSurvey(ctx,survey.id);setNotice('설문 결과를 확정했습니다.');}
    catch(e:any){setError(e?.message||'마감 실패');}
    finally{setBusy(false);}
  };
  const exportChart=async(survey:ClassSurvey)=>{
    const q=survey.questions.find(x=>x.id===(graphQuestions[survey.id]||survey.questions.find(y=>y.type!=='TEXT')?.id));
    if(!q||q.type==='TEXT'){setError('서술형 응답은 이미지 그래프 대신 응답 목록에서 확인하세요.');return;}
    const results=aggregateClassSurvey(survey,replies[survey.id]||[]);
    const result=results.find(x=>x.question.id===q.id)!;
    try{
      const png=await renderSurveyChartPng({
        title:survey.title,question:q.text,labels:q.options,counts:result.counts,respondents:result.total
      },graphTypes[survey.id]||'bar');
      if(onChartReady){await onChartReady(survey,q,png);setNotice('설문 결과 이미지를 기사에 추가했습니다.');}
      else{
        const link=document.createElement('a');link.download='설문결과-'+survey.title.slice(0,35)+'.png';link.href=png;link.click();
        setNotice('확정한 설문 결과 이미지를 PNG 파일로 저장했습니다.');
      }
    }catch(e:any){setError('그래프 이미지 생성 실패: '+e.message);}
  };
  const setAnswer=(q:ClassSurveyQuestion,patch:Partial<ClassSurveyAnswer>)=>
    setAnswers(prev=>({...prev,[q.id]:{id:q.id,...prev[q.id],...patch}}));
  if(!ctx.classroom)return null;
  return <section className="mt-5 rounded-xl border border-indigo-200 bg-white p-4 space-y-4" aria-label="학생 설문 조사">
    <div className="flex justify-between items-center gap-2">
      <h2 className="text-sm font-extrabold text-indigo-950 flex gap-2 items-center">
        <BarChart3 className="w-5 h-5"/> 기사 자료 조사 · 우리 반 설문
      </h2>
      <button type="button" disabled={disabled} onClick={()=>setCompose(value=>!value)}
        className="rounded-lg bg-indigo-900 text-white px-3 py-2 text-xs font-bold flex gap-1 items-center disabled:opacity-40">
        <Plus className="w-3.5 h-3.5"/> 설문 만들기
      </button>
    </div>
    <p className="text-xs text-slate-600">
      설문은 기자가 만들고 선택한 범주에 전달합니다. 기타 답변의 상세 내용은 설문 기자에게만 보이며,
      차트에는 ‘기타’ 총 응답 수만 표시됩니다.
    </p>
    {error&&<p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs text-rose-800">{error}</p>}
    {notice&&<p role="status" className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-900">{notice}</p>}
    {compose&&<form onSubmit={e=>void create(e)} className="bg-indigo-50 rounded-xl border p-3 space-y-3">
      <label className="block text-xs font-bold">설문 제목
        <input required value={title} maxLength={100} onChange={e=>setTitle(e.target.value)}
          className="block mt-1 w-full rounded border p-2" placeholder="예: 우리 반의 가장 좋아하는 급식"/>
      </label>
      <label className="block text-xs font-bold">설문 대상 범주
        <select className="block mt-1 w-full p-2 rounded border bg-white" value={audience}
          onChange={e=>setAudience(e.target.value as SurveyAudience)}>
          <option value="NEWSPAPER">우리 신문사 직원</option>
          <option value="CLASS">우리 반 전체</option>
          <option value="GRADE" disabled>우리 학년 전체 · 학교 공동 연결 준비 중</option>
          <option value="SCHOOL" disabled>우리 학교 전체 · 학교 공동 연결 준비 중</option>
        </select>
      </label>
      <p className="text-xs text-indigo-800">학년도 {ctx.classroom.year} · {ctx.classroom.grade}학년 {ctx.classroom.classNum}반
        {audience==='NEWSPAPER'?' · 같은 신문사 학생만 응답':' · 이 교사 대기실의 승인된 학생만 응답'}
      </p>
      {questions.map((q,index)=><fieldset key={q.id} className="bg-white rounded-lg border p-3 space-y-2">
        <div className="flex justify-between">
          <legend className="text-xs font-bold">질문 {index+1}</legend>
          <button type="button" disabled={questions.length===1}
            onClick={()=>setQuestions(old=>old.filter(x=>x.id!==q.id))}
            className="text-xs text-rose-700 disabled:opacity-30">삭제</button>
        </div>
        <input required value={q.text} maxLength={250}
          onChange={e=>updateQuestion(q.id,{text:e.target.value})}
          placeholder="질문 내용을 입력하세요" className="w-full rounded border p-2 text-xs"/>
        <div className="flex flex-wrap gap-2 items-center">
          <select value={q.type} aria-label="문항 종류" onChange={e=>updateQuestion(q.id,{type:e.target.value as ClassSurveyQuestion['type']})}
            className="rounded border p-2 text-xs">
            <option value="SINGLE">객관식 단일 선택</option>
            <option value="MULTIPLE">객관식 복수 선택</option>
            <option value="TEXT" disabled>서술형 단독 문항 · 차트 전용 설문에서는 제외</option>
          </select>
          <label className="text-xs flex items-center gap-1">
            <input type="checkbox" checked={q.required} onChange={e=>updateQuestion(q.id,{required:e.target.checked})}/> 필수
          </label>
          {q.type==='MULTIPLE'&&<label className="text-xs">최대
            <input type="number" min={1} max={q.options.length} value={q.maxSelect}
              onChange={e=>updateQuestion(q.id,{maxSelect:Number(e.target.value)})}
              className="border rounded w-12 ml-1 p-1"/>
          </label>}
        </div>
        {q.type!=='TEXT'&&<div className="space-y-1">
          {q.options.map((opt,i)=><div className="flex gap-1" key={i}>
            <input value={opt} maxLength={100} placeholder={'보기 '+(i+1)}
              disabled={q.allowOther&&i===q.options.length-1}
              onChange={e=>updateQuestion(q.id,{options:q.options.map((x,j)=>i===j?e.target.value:x)})}
              className="flex-1 min-w-0 rounded border p-2 text-xs"/>
            <button type="button" disabled={q.options.length<=2||(q.allowOther&&i===q.options.length-1)}
              onClick={()=>updateQuestion(q.id,{options:q.options.filter((_,j)=>j!==i)})}
              className="text-rose-700 px-1 disabled:opacity-30">×</button>
          </div>)}
          {q.options.length<30&&<button type="button" onClick={()=>updateQuestion(q.id,{options:q.allowOther?
            [...q.options.slice(0,-1),'','기타 (직접 입력)']:[...q.options,'']})}
            className="text-xs font-bold text-indigo-700">+ 보기 추가</button>}
          <label className="block text-xs text-slate-700"><input type="checkbox" checked={q.allowOther===true}
            onChange={e=>updateQuestion(q.id,{
              allowOther:e.target.checked,
              options:e.target.checked?[...q.options,'기타 (직접 입력)']:q.options.slice(0,-1)
            })}/> 마지막 보기에 기타(직접 입력) 추가
          </label>}
        </div>}
      </fieldset>)}
      {questions.length<10&&<button type="button" onClick={()=>setQuestions(old=>[...old,newQuestion()])}
        className="w-full border border-dashed rounded-lg p-2 text-xs font-bold">+ 질문 추가</button>}
      <button type="submit" disabled={busy||disabled}
        className="w-full rounded-lg bg-stone-900 text-amber-300 p-3 text-xs font-bold disabled:opacity-40">배포</button>
    </form>}
    <div className="grid sm:grid-cols-2 gap-3">
      <div className="space-y-2">
        <h3 className="text-xs font-bold">받은 설문 요청 ({received.length})</h3>
        {!received.length&&<p className="text-xs text-slate-500">응답할 설문이 없습니다.</p>}
        {received.map(survey=><button type="button" key={survey.id} onClick={()=>{setActive(survey);setAnswers({});setError('');}}
          className="w-full border border-amber-200 bg-amber-50 rounded-lg p-3 text-left">
          <span className="text-xs font-bold text-indigo-900">{survey.creatorName} 기자님의 설문</span>
          <span className="block mt-1 text-sm">{survey.title}</span>
          <span className="text-[11px] text-amber-900">눌러서 팝업으로 응답하기</span>
        </button>)}
      </div>
      <div className="space-y-2">
        <h3 className="text-xs font-bold">내가 배포한 설문 ({created.length})</h3>
        {!created.length&&<p className="text-xs text-slate-500">아직 만든 설문이 없습니다.</p>}
        {created.map(survey=>{
          const results=aggregateClassSurvey(survey,replies[survey.id]||[]);
          return <div key={survey.id} className="rounded-lg border p-3 space-y-2">
            <strong className="block text-xs">{survey.title}</strong>
            <p className="text-xs text-slate-600">{survey.active?'진행 중':'결과 확정'} · 응답 {(replies[survey.id]||[]).length}명</p>
            <div className="rounded-lg bg-slate-50 border p-2 space-y-1 text-[11px] text-slate-700">
              <strong>{survey.audience==='NEWSPAPER'?'신문사 직원':'우리 반'} · 응답 {(replies[survey.id]||[]).length}명</strong>
              <p className="text-slate-500">대상은 개별 학생을 지정하지 않고 범주로 선택합니다.</p>
            </div>
            {results.map(result=><div className="text-[11px] border-t pt-2" key={result.question.id}>
              <strong>{result.question.text}</strong>
              {result.otherDetails.length>0&&<p className="text-[11px] rounded bg-amber-50 p-2">기타 상세 응답(설문 작성자만 확인): {result.otherDetails.join(' / ')}</p>}
              {result.question.type==='TEXT'
                ?<p className="mt-1 whitespace-pre-wrap">{result.texts.join(' / ')||'서술형 답변 없음'}</p>
                :result.question.options.map((name,i)=><p className="flex justify-between" key={i}><span>{name}</span><span>{result.counts[i]}표</span></p>)}
            </div>)}
            {survey.active?<button type="button" disabled={busy||disabled} onClick={()=>void close(survey)}
              className="text-xs rounded-lg bg-slate-200 p-2 font-bold disabled:opacity-40">설문 완료·결과 확정</button>:
              <div className="space-y-2">
                <div className="flex gap-1">
                  <select aria-label="그래프로 만들 질문" value={graphQuestions[survey.id]||survey.questions.find(q=>q.type!=='TEXT')?.id||''}
                    onChange={e=>setGraphQuestions(old=>({...old,[survey.id]:e.target.value}))}
                    className="min-w-0 flex-1 text-xs rounded border p-2">
                    {survey.questions.filter(q=>q.type!=='TEXT').map(q=><option key={q.id} value={q.id}>{q.text}</option>)}
                  </select>
                  <select aria-label="결과 표시 방식" value={graphTypes[survey.id]||'bar'}
                    onChange={e=>setGraphTypes(old=>({...old,[survey.id]:e.target.value as SurveyChartKind}))}
                    className="text-xs border rounded p-2">
                    <option value="table">표</option><option value="bar">막대</option>
                    <option value="pie">원</option><option value="band">띠</option>
                  </select>
                </div>
                <button type="button" onClick={()=>void exportChart(survey)}
                  disabled={!survey.questions.some(q=>q.type!=='TEXT')}
                  className="rounded-lg bg-indigo-900 text-white text-xs font-bold p-2 flex gap-1 items-center disabled:opacity-40">
                  <Download className="w-3.5 h-3.5"/> {onChartReady?'결과 이미지를 기사에 넣기':'PNG 결과 저장'}
                </button>
              </div>}
          </div>;
        })}
      </div>
    </div>
    {active&&<div className="fixed inset-0 z-[100] bg-black/55 flex items-center justify-center p-4" role="presentation">
      <form onSubmit={e=>void submit(e)} role="dialog" aria-modal="true" aria-label={active.title}
        className="bg-white rounded-2xl p-5 max-w-lg w-full space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between gap-2">
          <div><p className="text-xs text-indigo-700">{active.creatorName} 기자님의 설문</p>
            <h3 className="font-extrabold">{active.title}</h3></div>
          <button type="button" aria-label="닫기" onClick={()=>setActive(null)}><X className="w-5 h-5"/></button>
        </div>
        {active.questions.map((q,index)=><fieldset key={q.id} className="p-3 rounded-lg bg-slate-50 border space-y-2">
          <legend className="text-sm font-bold">{index+1}. {q.text}{q.required?' *':''}</legend>
          {q.type==='SINGLE'&&q.options.map((option,i)=><label key={i} className="flex items-center gap-2 text-xs">
            <input type="radio" name={q.id} checked={answers[q.id]?.choice===i}
              onChange={()=>setAnswer(q,{choice:i,otherText:''})}/>{option}
          </label>)}
          {q.type==='SINGLE'&&q.allowOther&&answers[q.id]?.choice===q.options.length-1&&
            <input required value={answers[q.id]?.otherText||''} maxLength={200}
              onChange={e=>setAnswer(q,{otherText:e.target.value})}
              placeholder="기타 내용을 입력하세요" className="block w-full border rounded p-2 text-xs"/>}
          {q.type==='MULTIPLE'&&q.options.map((option,i)=>{
            const selected=answers[q.id]?.choices||[];
            return <label key={i} className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={selected.includes(i)} onChange={e=>{
                const next=e.target.checked?[...selected,i]:selected.filter(x=>x!==i);
                if(next.length<=q.maxSelect)setAnswer(q,{choices:next});
              }}/>{option}
            </label>;
          })}
          {q.type==='MULTIPLE'&&q.allowOther&&answers[q.id]?.choices?.includes(q.options.length-1)&&
            <input required value={answers[q.id]?.otherText||''} maxLength={200}
              onChange={e=>setAnswer(q,{otherText:e.target.value})}
              placeholder="기타 내용을 입력하세요" className="block w-full border rounded p-2 text-xs"/>}
          {q.type==='TEXT'&&<textarea rows={3} maxLength={500}
            value={answers[q.id]?.text||''} onChange={e=>setAnswer(q,{text:e.target.value})}
            placeholder="답변을 입력하세요" className="w-full border rounded p-2 text-xs"/>}
        </fieldset>)}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={()=>setActive(null)} className="p-2 rounded-lg border text-xs">나중에</button>
          <button type="submit" disabled={busy||disabled}
            className="p-2 rounded-lg bg-indigo-900 text-white text-xs font-bold disabled:opacity-40">
            <CheckCircle2 className="w-3.5 h-3.5 inline mr-1"/> 응답 제출
          </button>
        </div>
      </form>
    </div>}
  </section>;
}

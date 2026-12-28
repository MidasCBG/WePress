import React,{useEffect,useRef,useState} from 'react';
import type {ClassFolder,TeacherFirestore} from './lib/personalFirestore';
import {yearEndRoomRefs} from './lib/teacherRoomDirectory';
import {previewYearEnd,finishYearEnd,issued,type YearEndOptions,type YearEndPlan} from './lib/yearEnd';

type Props={
  folder:ClassFolder;schoolName:string;token:string;
  connect:()=>Promise<TeacherFirestore>;refresh:()=>Promise<void>;onClose:()=>void;
};
const choices=[
  ['surveys','학급 설문과 응답'],
  ['drafts','발간하지 않은 신문과 원고 · 보관 및 삭제 처리한 신문 포함'],
  ['published','발간한 신문과 원고 · 발간 후 보관한 신문 포함']
] as const;
export default function YearEndCleanup({folder,schoolName,token,connect,refresh,onClose}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  const [options,setOptions]=useState<YearEndOptions>({drafts:false,published:false,surveys:false});
  const [plan,setPlan]=useState<YearEndPlan|null>(null);
  const [busy,setBusy]=useState('');
  const [project,setProject]=useState('');
  const [done,setDone]=useState('');
  const [error,setError]=useState('');
  const [word,setWord]=useState('');
  const locked=useRef(false);
  const title=folder.year+'학년도 · '+folder.grade+'학년 '+folder.classNum+'반';
  const confirm=folder.year+'학년도 '+folder.grade+'학년 '+folder.classNum+'반 정리';
  useEffect(()=>{
    const node=dialog.current!;
    node.showModal();
    return ()=>node.close();
  },[]);
  const run=async(apply:boolean)=>{
    if(locked.current||(apply&&(!plan||word.trim()!==confirm)))return;
    locked.current=true;
    setError('');setBusy('학급 자료를 확인하고 있어요.');setWord('');
    let started=false;
    try{
      const ctx=await connect();
      if(!apply){
        const refs=await yearEndRoomRefs(token,{...folder,schoolId:folder.schoolId!});
        setPlan(await previewYearEnd(ctx,folder,refs,options));
      }else if(plan){
        if(plan.ctx.uid!==ctx.uid||plan.ctx.projectId!==ctx.projectId)throw Error('교사 계정이 바뀌었습니다.');
        started=true;
        await finishYearEnd(plan,setBusy);
        setProject(ctx.projectId);
        setDone('학생 입장을 종료했습니다. 학급 설문 '+plan.surveys.length+'개와 신문 '+plan.targets.length+'개를 삭제하고 신문 '+plan.keep.length+'개를 남겼습니다.');
        setPlan(null);
      }
    }catch(e){
      setPlan(null);
      setError((started?'정리가 중단되어 일부만 반영됐을 수 있습니다. 남은 항목을 다시 확인하세요. ':'자료 확인에 실패했습니다. ')+
        (e instanceof Error&&!('code' in e)?e.message:'인터넷 연결과 교사 로그인, Firebase 권한을 확인하세요.'));
    }finally{
      if(started)await refresh();
      locked.current=false;setBusy('');
    }
  };
  const secondary='rounded-lg border border-slate-300 bg-white px-4 py-2 font-bold text-slate-800 disabled:opacity-50';
  return <dialog ref={dialog} aria-labelledby="year-end-title" onCancel={e=>{e.preventDefault();if(!locked.current)onClose();}}
    className="m-auto w-[min(94vw,40rem)] max-h-[90dvh] rounded-2xl bg-white p-0 text-sm text-slate-800 shadow-xl backdrop:bg-slate-950/50">
    <header className="bg-slate-900 px-5 py-4 text-white">
      <h2 id="year-end-title" className="text-lg font-extrabold">학년말 자료 정리</h2>
      <p className="mt-1">{schoolName} · {title}</p>
    </header>
    <div className="space-y-4 p-5 leading-relaxed">
      {done?<p role="status" className="rounded-xl bg-emerald-50 p-4 font-bold text-emerald-900">{done}</p>:<>
        <div className="rounded-xl bg-indigo-50 p-4 text-indigo-950">
          <h3 className="font-bold">1. 수업을 마치고 필요한 신문을 먼저 저장하세요.</h3>
          <p className="mt-1">다른 수업 창을 닫아 주세요. 정리하면 이 학급은 다시 열 수 없습니다. 학생 입장·승인 기록, 기기 변경 기록, 초대와 접근 권한을 삭제합니다.</p>
          <p className="mt-1 text-xs">학급 보관함, Google Drive 백업, Firebase 익명 계정과 공용 학생 등록 기록은 남습니다. 보관한 신문에도 학생 정보가 남을 수 있습니다.</p>
        </div>
        {!plan?<fieldset disabled={!!busy}>
          <legend className="mb-2 font-bold">2. 추가로 삭제할 자료를 선택하세요.</legend>
          <p className="mb-2 text-xs text-slate-600">선택하지 않으면 학생 입장과 권한만 정리하고 아래 자료는 보관합니다. 신문 삭제 시 기사, 사진, 그래프, 신문사별 설문과 편집본도 함께 삭제됩니다.</p>
          {choices.map(([id,label])=><label key={id} className="mt-2 flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 p-3">
            <input type="checkbox" className="h-4 w-4 shrink-0" checked={options[id]} onChange={e=>setOptions({...options,[id]:e.target.checked})}/>
            {label}
          </label>)}
        </fieldset>:<div className="space-y-3">
          <h3 className="font-bold">3. 정리할 자료를 확인하세요.</h3>
          {plan.rooms.some(r=>r.room.get('scope')==='GRADE')&&<p className="rounded-lg bg-amber-100 p-3 font-bold text-amber-950">학년 전체 대기실이 연결되어 있습니다. 이 대기실을 이용하는 {folder.grade}학년 모든 반의 입장도 종료됩니다.</p>}
          <div className="space-y-1 rounded-xl bg-slate-50 p-3 text-xs">
            <p>대기실 명단 {plan.rooms.reduce((n,r)=>n+r.students.length,0)}건 · 학급 명단 {plan.students.length}건 · 기기 변경 {plan.devices.length}건</p>
            <p>접근 권한 {plan.access.grants.length}건 · 초대 {plan.access.invites.length}건 · 입장 코드 {plan.access.codes.length}건</p>
            <p>학급 설문 {options.surveys?plan.surveys.length+'개와 응답 삭제':'보관'}</p>
          </div>
          {([['삭제',plan.targets],['보관',plan.keep]] as const).map(([label,rows])=><div key={label}>
            <p className={label==='삭제'?'font-bold text-red-800':'font-bold text-emerald-800'}>{label}할 신문 {rows.length}개</p>
            {rows.map(row=><p key={row.id} className="break-words text-xs">{issued(row)?'발간 · ':''}{row.get('title')||'제목 없는 신문'}</p>)}
          </div>)}
          <label className="block font-semibold text-red-900">삭제한 자료는 복구할 수 없습니다. 확인하려면 ‘{confirm}’를 입력하세요.
            <input className="mt-2 w-full rounded-lg border border-slate-300 p-2 text-slate-900" autoComplete="off" value={word} disabled={!!busy} onChange={e=>setWord(e.target.value)}/>
          </label>
        </div>}
      </>}
      {done&&project&&<div className="rounded-xl bg-slate-50 p-4 text-xs">
        <h3 className="font-bold text-slate-900">Firebase 익명 계정 확인 (선택)</h3>
        <p className="my-2">로그인 계정은 학급별로 나뉘지 않습니다. 다른 수업에서 사용하는 계정을 지우지 않도록 해당 학생의 계정인지 확실한 경우에만 Firebase에서 직접 정리하세요.</p>
        <a className="font-bold text-indigo-900 underline" href={'https://console.firebase.google.com/project/'+encodeURIComponent(project)+'/authentication/users'} target="_blank" rel="noopener noreferrer">내 Firebase 사용자 목록 열기 ↗</a>
      </div>}
      {error&&<p role="alert" className="text-red-800">{error}</p>}
      {busy&&<p role="status">{busy}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" disabled={!!busy} onClick={onClose} className={secondary}>{done?'닫기':'취소'}</button>
        {plan&&<button type="button" disabled={!!busy} className={secondary} onClick={()=>{setPlan(null);setWord('');}}>선택 변경</button>}
        {!done&&<button type="button" disabled={!!busy||!!plan&&word.trim()!==confirm} onClick={()=>void run(!!plan)}
          className={'rounded-lg px-4 py-2 font-bold text-white disabled:opacity-40 '+(plan?'bg-red-800':'bg-indigo-800')}>
          {plan?'학급 종료 및 선택 자료 삭제':'정리 대상 미리 보기'}
        </button>}
      </div>
    </div>
  </dialog>;
}

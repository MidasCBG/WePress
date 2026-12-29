import React from 'react';
import {AlertTriangle, CheckCircle2, Database, FolderDown, RefreshCw} from 'lucide-react';
import {type StorageHealth,storageText} from './lib/teacherStorage';

export type RecoveryMode='existing'|'create'|'forget';

export function StorageRoles(){
  return <div className="grid gap-2 sm:grid-cols-2 text-sm leading-relaxed break-keep">
    <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3">
      <h4 className="flex items-center gap-2 font-extrabold text-indigo-950">
        <Database size={17} aria-hidden/>수업용 Firebase
        <span className="rounded-md bg-indigo-800 text-white px-2 py-0.5 text-xs">필수</span>
      </h4>
      <p className="mt-1 text-slate-700">학생과 기사를 주고받는 곳입니다. 기사·사진·설문과 편집 중인 지면이 선생님 계정에 저장됩니다.</p>
    </div>
    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
      <h4 className="flex items-center gap-2 font-extrabold text-emerald-950">
        <FolderDown size={17} aria-hidden/>Google Drive 백업
        <span className="rounded-md border border-emerald-300 bg-white px-2 py-0.5 text-xs">선택</span>
      </h4>
      <p className="mt-1 text-slate-700">완성한 신문 이미지(PNG)와 다시 편집할 파일(JSON)을 따로 보관합니다. 수업을 시작할 때는 건너뛰어도 됩니다.</p>
    </div>
  </div>;
}

export const primaryAction='inline-flex items-center justify-center rounded-lg bg-indigo-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-800 disabled:opacity-50';
const secondary='rounded-lg bg-white border border-slate-300 font-bold text-sm px-3 py-2 text-slate-800 hover:bg-slate-50 disabled:opacity-50';

export default function TeacherStorageStatus({project,health,busy,retry,change,inspect,version,checked,openSetup}:{
  project:string;health:StorageHealth|'setup';busy:boolean;retry:()=>void;
  change:(mode:RecoveryMode)=>void;inspect:()=>void;version:number;checked:boolean;
  openSetup?:()=>void;
}){
  const ok=health==='connected',pending=health==='checking',setup=health==='setup';
  const failed=!ok&&!pending&&!setup;
  const invalid=health==='invalid';
  const Icon=ok?CheckCircle2:pending?RefreshCw:failed?AlertTriangle:Database;
  const choices=<div className="mt-3 grid gap-3 sm:grid-cols-2">
    <div className="rounded-lg border border-slate-200 p-3">
      <h5 className="font-bold">기존 신문을 이어서 만들려면</h5>
      <p className="mt-1 mb-3 text-xs leading-relaxed text-slate-600">기존 신문과 학생 연결을 유지하려면 같은 Firebase 프로젝트를 선택하세요.</p>
      <button type="button" disabled={busy} onClick={()=>change('existing')} className={secondary}>기존 Firebase 다시 연결</button>
    </div>
    <div className="rounded-lg border border-slate-200 p-3">
      <h5 className="font-bold">기존 자료 없이 새로 시작하려면</h5>
      <p className="mt-1 mb-3 text-xs leading-relaxed text-slate-600">기존 신문이나 학생 연결은 옮겨지지 않습니다. 학생들은 다시 입장해야 합니다.</p>
      <button type="button" disabled={busy} onClick={()=>change('create')} className={secondary}>새 Firebase 만들기</button>
    </div>
  </div>;
  return <div className="space-y-3 text-sm text-slate-900 break-keep">
    <div role="status" aria-live="polite" className={'flex items-start gap-2 rounded-xl p-3 '+(failed?'bg-amber-50 text-amber-950':ok?'bg-emerald-50 text-emerald-950':'bg-slate-50')}>
      <Icon aria-hidden className={'w-5 h-5 shrink-0 '+(pending?'animate-spin':'')}/>
      <div className="min-w-0">
        <strong>{setup?'Firebase 등록을 마쳤습니다. 로그인과 보안 규칙 설정을 완료하세요.':storageText[health]}</strong>
        <p className="mt-1 text-xs break-all">Firebase 프로젝트 ID · {project}</p>
        {ok&&<p className="mt-1 text-xs">{checked?'이 브라우저에서 확인한 보안 규칙 V'+version:'아래 [보안 규칙 확인·업데이트]에서 현재 규칙을 확인하세요.'}</p>}
      </div>
    </div>
    {failed&&<div className="space-y-2">
      {invalid&&<h4 className="font-bold">1. 먼저 연결을 다시 확인하세요</h4>}
      <button type="button" className={primaryAction} disabled={busy} onClick={retry}>연결 다시 확인</button>
    </div>}
    {invalid&&<div className="border-t border-slate-200 pt-3">
      <h4 className="font-bold">2. 계속 열리지 않으면 한 가지 방법을 선택하세요</h4>
      {choices}
    </div>}
    {!pending&&!invalid&&<div className="flex flex-wrap gap-2">
      {openSetup&&<button type="button" className={setup?primaryAction:secondary} disabled={busy} onClick={openSetup}>
        {setup?'Firebase 설정 이어하기':'Firebase 설정 열기'}
      </button>}
      {(ok||health==='denied')&&<button type="button" className={secondary} disabled={busy} onClick={inspect}>보안 규칙 확인·업데이트</button>}
    </div>}
    {ok&&openSetup&&<p className="text-sm font-semibold">아래 ‘우리 반 신문사(모둠)’에서 학급을 선택하고 신문사를 만드세요.</p>}
    {!pending&&<details className="border-t border-slate-200 pt-3">
      <summary className="text-xs cursor-pointer font-semibold text-slate-600">{invalid?'이 브라우저의 연결 해제 안내':'Firebase 변경·연결 해제'}</summary>
      {!invalid&&choices}
      <p className="mt-3 text-xs leading-relaxed">이 브라우저에 저장한 연결 정보만 지웁니다. Firebase 자료와 Drive 백업은 유지됩니다.</p>
      <button type="button" disabled={busy} onClick={()=>change('forget')} className="py-2 underline text-xs disabled:opacity-50">이 브라우저에서 연결 해제</button>
    </details>}
  </div>;
}

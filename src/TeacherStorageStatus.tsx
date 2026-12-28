import React from 'react';
import {CheckCircle2, AlertTriangle, RefreshCw, Database} from 'lucide-react';
import {type StorageHealth,storageText} from './lib/teacherStorage';

export type RecoveryMode='existing'|'create'|'forget';
export default function TeacherStorageStatus({project,health,busy,retry,change,inspect,version,checked}:{
  project:string;health:StorageHealth|'setup';busy:boolean;retry:()=>void;
  change:(mode:RecoveryMode)=>void;inspect:()=>void;version:number;checked:boolean;
}){
  const ok=health==='connected';
  const pending=health==='checking';
  const failed=!ok&&!pending&&health!=='setup';
  const Icon=ok?CheckCircle2:pending?RefreshCw:failed?AlertTriangle:Database;
  const action='rounded-lg bg-white border border-slate-300 font-bold text-xs px-3 py-2.5 text-slate-800 disabled:opacity-50';
  const options=<div className="space-y-2">
    <p className="text-xs leading-relaxed">기존 자료가 필요하면 같은 프로젝트에 다시 연결하세요. 새로 만들면 빈 공간에서 시작하며 기존 신문이나 학생 연결은 옮겨지지 않습니다.</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={busy} onClick={()=>change('existing')} className={action}>저장 공간 다시 연결하기</button>
      <button type="button" disabled={busy} onClick={()=>change('create')} className={action}>새 저장 공간 만들기</button>
      <button type="button" disabled={busy} onClick={()=>change('forget')} className="px-2 py-2 underline text-xs disabled:opacity-50">이 브라우저에서 연결 해제</button>
    </div>
    <p className="text-xs leading-relaxed">연결 해제는 이 브라우저에 저장한 연결 정보만 지웁니다. Firebase 자료와 Drive 백업은 유지됩니다.</p>
  </div>;
  return <div className={'rounded-xl border p-4 space-y-3 '+(failed?'bg-amber-50 border-amber-300 text-amber-950':ok?'bg-emerald-50 border-emerald-200 text-emerald-950':'bg-white text-slate-800')}>
    <div className="flex flex-wrap gap-3 items-start justify-between">
      <div role="status" aria-live="polite" className="flex items-start gap-2 flex-1 min-w-[180px]">
        <Icon aria-hidden className={'w-5 h-5 shrink-0 '+(pending?'animate-spin':'')}/>
        <div className="space-y-1 text-sm break-keep">
          <strong>{health==='setup'?'로그인 설정과 저장 확인을 마쳐 주세요.':storageText[health]}</strong>
          <p className="text-xs break-all">프로젝트 ID · {project}</p>
          {ok&&<p className="text-xs">{checked?'이 브라우저에서 확인한 보안 규칙 V'+version:'보안 규칙 버전은 별도로 확인할 수 있습니다.'}</p>}
        </div>
      </div>
      {failed&&<button type="button" className={action} disabled={busy} onClick={retry}>연결 다시 확인</button>}
      {(ok||health==='denied')&&<button type="button" className={action} disabled={busy} onClick={inspect}>실제 규칙 확인</button>}
    </div>
    {!pending&&(health==='invalid'?options:<details><summary className="text-xs cursor-pointer font-bold">저장 공간 변경·연결 해제</summary><div className="pt-3">{options}</div></details>)}
  </div>;
}

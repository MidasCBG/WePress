import {FolderNotice} from './ProductionFlow';
import React, { useState } from 'react';
import ClassNumberSelect,{isValidClassNumber} from './ClassNumberSelect';
import {currentSchoolYear} from './lib/teacherRecentClasses';
import { HelpCircle, FolderPlus, Folder, Loader2 } from 'lucide-react';
import { connectTeacherFirestore, listClassFolders, addClassFolder, type ClassFolder } from './lib/personalFirestore';
import type { FirebaseConnection } from './lib/firebaseProvisioning';

const tips: Record<string,string> = {
  project:'선생님 계정으로 만든 학급 신문 저장 공간을 Firebase 프로젝트라고 부릅니다. 학년마다 새로 만들 필요가 없습니다.',
  firestore:'Firestore는 학생이 보낸 기사와 편집장이 꾸민 지면을 기록해 두는 곳입니다.',
  folders:'학급 보관함은 학년도·학급 기준으로 하나만 만들면 됩니다. 같은 보관함에서 여러 회차의 신문사를 별도로 발간할 수 있으며, 기존 발간본은 유지됩니다.',
  drive:'구글 드라이브는 연결 설정을 다른 기기에서 복원하고 완성본·백업 파일을 보관하는 용도입니다.',
};

export function StorageTip({topic}:{topic:keyof typeof tips}) {
  return (
    <span tabIndex={0} title={tips[topic]} aria-label={tips[topic]}
      className="inline-flex align-middle ml-1 cursor-help text-indigo-600 focus:outline-2 focus:outline-offset-2 focus:outline-indigo-500 rounded-full">
      <HelpCircle className="w-4 h-4" aria-hidden="true"/>
    </span>
  );
}

export default function PersonalClassFolders({
  connection, session, showToast, onFolderAdded,
}:{
  connection:FirebaseConnection;
  session:{googleCredential?:string;googleEmail?:string;schoolId?:string;year?:number;grade?:number|null;classNum?:number|null};
  showToast:(message:string,kind:string)=>void;
  onFolderAdded?:()=>void;
}) {
  const nowYear = session.year||currentSchoolYear();
  const [year,setYear]=useState(String(nowYear));
  const [grade,setGrade]=useState(String(session.grade||6));
  const [classNum,setClassNum]=useState(String(session.classNum||1));
  const [folders,setFolders]=useState<ClassFolder[]>([]);
  const [loaded,setLoaded]=useState(false);
  const [busy,setBusy]=useState(false);
  const connect=()=>connectTeacherFirestore(connection,session.googleCredential||'',session.googleEmail);
  const load=async()=>{
    setBusy(true);
    try {
      const ctx=await connect();
      setFolders(await listClassFolders(ctx));
      setLoaded(true);
    }catch(e:any){showToast('학급 목록 불러오기 실패: '+e.message,'error');}
    finally{setBusy(false);}
  };
  const add=async()=>{
    if(!isValidClassNumber(classNum)){
      showToast('반 번호는 1~99 사이의 정수로 입력해 주세요.','error');return;
    }
    setBusy(true);
    try {
      const ctx=await connect();
      const entry=await addClassFolder(ctx,year,grade,classNum,session.schoolId);
      setFolders(await listClassFolders(ctx));
      setLoaded(true);
      onFolderAdded?.();
      showToast(entry.label+' 저장 공간이 준비되었습니다.','success');
    }catch(e:any){showToast('학급 추가 실패: '+e.message,'error');}
    finally{setBusy(false);}
  };
  return (
    <section className="border-t border-slate-200 pt-4 space-y-3" aria-label="학년도 및 학급 보관함">
      <FolderNotice/>
      <p className="text-sm text-slate-700">먼저 [보관함 목록 불러오기]로 학급을 확인하세요. 담임으로 입장한 학급은 자동으로 준비됩니다.</p>
      <div className="grid grid-cols-3 gap-2">
        <label className="text-xs font-bold text-slate-700">학년도
          <input type="number" min="2020" max="2100" value={year} onChange={e=>setYear(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2" />
        </label>
        <label className="text-xs font-bold text-slate-700">학년
          <select value={grade} onChange={e=>setGrade(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2">
            {[1,2,3,4,5,6].map(n=><option key={n} value={n}>{n}학년</option>)}
          </select>
        </label>
        <label className="text-xs font-bold text-slate-700">반
          <div className="mt-1">
            <ClassNumberSelect value={classNum} onChange={setClassNum}
              selectClassName="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm"/>
          </div>
        </label>
      </div>
      <div className="flex gap-2 flex-wrap">
        <button type="button" disabled={busy||!session.googleCredential||!isValidClassNumber(classNum)} onClick={add}
          className="rounded-lg bg-indigo-800 text-white px-3 py-2 text-xs font-bold disabled:opacity-40 inline-flex items-center gap-2">
          <FolderPlus className="w-4 h-4"/> 학급 보관함 추가
        </button>
        <button type="button" disabled={busy||!session.googleCredential} onClick={load}
          className="rounded-lg bg-white border border-slate-300 px-3 py-2 text-xs font-bold disabled:opacity-40">
          {busy?<Loader2 className="w-4 h-4 animate-spin"/>:'보관함 목록 불러오기'}
        </button>
      </div>
      {loaded && (
        <div className="space-y-1.5 max-h-48 overflow-y-auto" aria-live="polite">
          {folders.length === 0 && <p className="text-xs text-slate-500">등록된 학급 보관함이 없습니다.</p>}
          {folders.map(folder=><div key={folder.id}
            className="flex items-center gap-2 border border-indigo-100 bg-indigo-50/60 px-3 py-2 rounded-lg text-xs text-indigo-900">
            <Folder className="w-4 h-4"/>{folder.label}
          </div>)}
        </div>
      )}
      <p className="text-xs text-slate-600">추가한 학급은 [수업 준비]의 [학년도·학급] 목록에서 선택할 수 있습니다.</p>
    </section>
  );
}

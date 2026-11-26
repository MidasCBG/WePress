import React, { useState } from 'react';
import { HelpCircle, FolderPlus, Folder, Loader2, Trash2, AlertTriangle } from 'lucide-react';
import { connectTeacherFirestore, listClassFolders, addClassFolder, inspectClassFolder, deleteClassFolder, type ClassFolder, type ClassFolderContents } from './lib/personalFirestore';
import type { FirebaseConnection } from './lib/firebaseProvisioning';

const tips: Record<string,string> = {
  project:'Firebase 프로젝트는 교사 개인 데이터 저장 공간의 최상위 단위입니다. 학년마다 새로 만들 필요가 없습니다.',
  firestore:'Firestore는 신문사 설정, 기사, 편집 상태 같은 정보를 저장하는 데이터베이스입니다.',
  folders:'폴더는 Firestore의 학년도·학급 구분 정보입니다. 실제 컴퓨터 폴더가 아니며 프로젝트를 새로 만들지 않습니다.',
  drive:'Google Drive는 연결 설정을 다른 기기에서 복원하고 완성본·백업 파일을 보관하는 용도입니다.',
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
  connection, session, showToast,
}:{
  connection:FirebaseConnection;
  session:{googleCredential?:string;googleEmail?:string};
  showToast:(message:string,kind:string)=>void;
}) {
  const nowYear = new Date().getFullYear();
  const [year,setYear]=useState(String(nowYear));
  const [grade,setGrade]=useState('6');
  const [classNum,setClassNum]=useState('1');
  const [folders,setFolders]=useState<ClassFolder[]>([]);
  const [loaded,setLoaded]=useState(false);
  const [busy,setBusy]=useState(false);
  const [removal,setRemoval]=useState<{folder:ClassFolder;contents:ClassFolderContents}|null>(null);
  const [deleteInput,setDeleteInput]=useState('');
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
    setBusy(true);
    try {
      const ctx=await connect();
      const entry=await addClassFolder(ctx,year,grade,classNum);
      setFolders(await listClassFolders(ctx));
      setLoaded(true);
      showToast(entry.label+' 저장 공간이 준비되었습니다.','success');
    }catch(e:any){showToast('학급 추가 실패: '+e.message,'error');}
    finally{setBusy(false);}
  };
  const prepareRemove=async(folder:ClassFolder)=>{
    setBusy(true);
    try{
      const ctx=await connect();
      const contents=await inspectClassFolder(ctx,folder.id);
      setDeleteInput('');
      setRemoval({folder,contents});
    }catch(e:any){showToast('삭제 전 자료 확인 실패: '+e.message,'error');}
    finally{setBusy(false);}
  };
  const remove=async()=>{
    if(!removal || deleteInput!=='삭제')return;
    setBusy(true);
    try{
      const ctx=await connect();
      const latest=await inspectClassFolder(ctx,removal.folder.id);
      if(JSON.stringify(latest)!==JSON.stringify(removal.contents)){
        setRemoval({folder:removal.folder,contents:latest});
        setDeleteInput('');
        showToast('보관함 자료가 변경되어 삭제 내용을 다시 확인해야 합니다.','error');
        return;
      }
      await deleteClassFolder(ctx,removal.folder.id);
      setFolders(await listClassFolders(ctx));
      setRemoval(null);
      setDeleteInput('');
      showToast('학급 보관함과 연결된 자료를 삭제했습니다.','success');
    }catch(e:any){showToast('보관함 삭제 실패: '+e.message,'error');}
    finally{setBusy(false);}
  };
  return (
    <section className="border-t border-slate-200 pt-4 space-y-3" aria-label="학년도 및 학급 보관함">
      <h3 className="font-extrabold text-sm text-slate-900">4 · 학년도·학급 보관함 <StorageTip topic="folders"/></h3>
      <p className="text-xs text-slate-600 leading-relaxed">
        프로젝트는 하나만 사용합니다. 그 안에 학년도와 학급 구분을 추가해 자료를 체계적으로 관리합니다.
        생성한 보관함은 개인 Firestore에 저장되며 다른 기기에서도 다시 불러올 수 있습니다.
      </p>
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
          <input type="number" min="1" max="99" value={classNum} onChange={e=>setClassNum(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2" />
        </label>
      </div>
      <div className="flex gap-2 flex-wrap">
        <button type="button" disabled={busy||!session.googleCredential} onClick={add}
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
            <Folder className="w-4 h-4 shrink-0"/><span className="flex-1">{folder.label}</span>
            <button type="button" disabled={busy} onClick={()=>prepareRemove(folder)}
              aria-label={folder.label+' 삭제'}
              className="rounded-md border border-red-200 bg-white text-red-700 px-2 py-1 inline-flex gap-1 items-center disabled:opacity-40">
              <Trash2 className="w-3.5 h-3.5"/> 삭제
            </button>
          </div>)}
        </div>
      )}
      {removal && (
        <div className="fixed inset-0 z-[100] bg-slate-950/60 flex items-center justify-center p-4" role="presentation">
          <div role="alertdialog" aria-modal="true" aria-labelledby="folder-delete-heading"
            className="bg-white rounded-2xl shadow-2xl p-5 max-w-md w-full space-y-3">
            <h4 id="folder-delete-heading" className="flex items-center gap-2 font-extrabold text-red-800">
              <AlertTriangle className="w-5 h-5"/> 학급 보관함 삭제
            </h4>
            <p className="font-bold text-slate-800">{removal.folder.label}</p>
            <p className="text-sm text-slate-700">현재 연결된 자료를 확인했습니다.</p>
            <ul className="rounded-lg bg-red-50 border border-red-100 p-3 text-sm text-red-900 space-y-1">
              <li>신문사 {removal.contents.newspaperCount}개</li>
              <li>기사 {removal.contents.articleCount}개</li>
              <li>설문 {removal.contents.surveyCount}개 · 이미지 {removal.contents.imageCount}개</li>
              <li>학생 접속 권한 {removal.contents.studentAccessCount}건 · 초대 {removal.contents.invitationCount}건</li>
            </ul>
            <p className="text-xs leading-relaxed text-red-700">
              삭제하면 보관함과 연결된 자료 및 학생 접근 권한이 영구 삭제되며 복구할 수 없습니다.
              다른 보관함에 속한 신문사는 삭제되지 않습니다.
            </p>
            <label className="block text-sm font-semibold text-slate-800">
              계속하려면 아래에 ‘삭제’를 입력하세요.
              <input value={deleteInput} onChange={e=>setDeleteInput(e.target.value)}
                autoFocus placeholder="삭제" className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2"/>
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={busy} onClick={()=>setRemoval(null)}
                className="border border-slate-300 rounded-lg px-4 py-2 text-sm font-bold">취소</button>
              <button type="button" disabled={busy||deleteInput!=='삭제'} onClick={remove}
                className="bg-red-700 text-white rounded-lg px-4 py-2 text-sm font-bold disabled:opacity-40">
                {busy?'삭제 중…':'영구 삭제'}
              </button>
            </div>
          </div>
        </div>
      )}
      <p className="text-[11px] text-slate-500">
        현재는 학년도·학급 분류 정보를 만들고 불러오는 기능입니다. 실제 신문·기사의 보관함별 자동 배정은 전체 Firestore 저장 전환 후 적용됩니다.
      </p>
    </section>
  );
}

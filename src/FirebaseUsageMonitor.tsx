import React,{useEffect,useState} from 'react';
import {BarChart3,Database,ExternalLink,X} from 'lucide-react';
import {getFirebaseConnection} from './lib/firebaseProvisioning';

/** Link to the teacher's own Firebase project quota overview, without paid APIs. */
export default function FirebaseUsageMonitor({ownerSub}:{ownerSub:string;clientId:string}){
  const [open,setOpen]=useState(false);
  const [projectId,setProjectId]=useState('');
  const show=()=>{
    const connection=getFirebaseConnection(ownerSub);
    setProjectId(connection?.ownerSub===ownerSub?connection.projectId:'');
    setOpen(true);
  };
  useEffect(()=>{
    if(!open)return;
    const onKey=(event:KeyboardEvent)=>{if(event.key==='Escape')setOpen(false);};
    window.addEventListener('keydown',onKey);
    return()=>window.removeEventListener('keydown',onKey);
  },[open]);
  const usageUrl=projectId?'https://console.firebase.google.com/project/'+encodeURIComponent(projectId)+'/usage':'';
  return <>
    <button type="button" onClick={show} aria-label="Firebase 사용량 및 잔여 한도"
      className="fixed print:hidden z-[130] bottom-4 right-4 rounded-full bg-indigo-900 hover:bg-indigo-800 text-white shadow-xl px-4 py-3 flex items-center gap-2 text-xs sm:text-sm font-bold border border-indigo-700">
      <BarChart3 className="w-4 h-4"/> Firebase 사용량 및 잔여 한도
    </button>
    {open&&<div role="dialog" aria-modal="true" aria-labelledby="firebase-usage-title"
      className="fixed print:hidden inset-0 z-[140] bg-slate-950/60 flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex items-start justify-between gap-4">
          <div>
            <h2 id="firebase-usage-title" className="font-extrabold text-lg text-stone-900 flex items-center gap-2">
              <Database className="w-5 h-5 text-indigo-800"/> Firebase 사용량 및 잔여 한도
            </h2>
            <p className="text-xs text-slate-600 mt-1 break-all">
              {projectId?'연결된 교사 프로젝트: '+projectId:'연결된 개인 Firebase 프로젝트가 없습니다.'}
            </p>
          </div>
          <button type="button" onClick={()=>setOpen(false)}
            className="p-2 rounded-lg hover:bg-slate-100" aria-label="닫기"><X className="w-5 h-5"/></button>
        </div>
        <div className="p-4 sm:p-5 space-y-3">
          {projectId?<>
            <p className="text-sm text-slate-700 leading-relaxed">
              Firebase의 <strong>사용량 및 결제 → 프로젝트 할당량</strong>에서 읽기·쓰기·삭제 사용량과 잔여 한도를 확인합니다.
            </p>
            <a href={usageUrl} target="_blank" rel="noopener noreferrer"
              className="w-full rounded-lg bg-indigo-900 hover:bg-indigo-800 text-white py-3 px-4 font-bold text-sm flex items-center justify-center gap-2">
              <ExternalLink className="w-4 h-4"/> Firebase 사용량 및 잔여 한도 확인
            </a>
            <p className="text-xs text-slate-500">현재 프로젝트의 요금제는 변경하지 않으며, 별도의 결제 설정도 요청하지 않습니다.</p>
          </>:<p role="alert" className="rounded-lg bg-amber-50 border border-amber-300 p-3 text-sm text-amber-950">
            개인 Firebase 설정을 완료한 후 사용할 수 있습니다. 교사 설정에서 프로젝트 연결 상태를 확인해 주세요.
          </p>}
        </div>
      </div>
    </div>}
  </>;
}

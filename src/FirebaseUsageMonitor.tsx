import React,{useEffect,useState} from 'react';
import {BarChart3,Database,ExternalLink,X,Info} from 'lucide-react';
import {getFirebaseConnection} from './lib/firebaseProvisioning';

/**
 * Firestore usage is displayed by the official Firebase console.
 * Cloud Monitoring timeSeries requires billing on some free Spark projects;
 * never request billing activation, OAuth monitoring.read, or an upgrade here.
 * The Firebase console provides the authoritative usage and quotas for the
 * teacher's own project without changing their Spark subscription.
 */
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
  const id=encodeURIComponent(projectId);
  const usageUrl=projectId?'https://console.firebase.google.com/project/'+id+'/firestore/usage':'';
  const firestoreUrl=projectId?'https://console.firebase.google.com/project/'+id+'/firestore':'';
  return <>
    <button type="button" onClick={show} aria-label="내 Firebase 사용량 확인"
      className="fixed print:hidden z-[130] bottom-4 right-4 rounded-full bg-indigo-900 hover:bg-indigo-800 text-white shadow-xl px-4 py-3 flex items-center gap-2 text-xs sm:text-sm font-bold border border-indigo-700">
      <BarChart3 className="w-4 h-4"/> Firebase 사용량
    </button>
    {open&&<div role="dialog" aria-modal="true" aria-labelledby="firebase-usage-title"
      className="fixed print:hidden inset-0 z-[140] bg-slate-950/60 flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-xl bg-slate-50 rounded-2xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-white flex items-start justify-between gap-4">
          <div>
            <h2 id="firebase-usage-title" className="font-extrabold text-lg text-stone-900 flex items-center gap-2">
              <Database className="w-5 h-5 text-indigo-800"/> 내 Firebase 사용량
            </h2>
            <p className="text-xs text-slate-600 mt-1 break-all">
              {projectId?'연결된 교사 개인 프로젝트: '+projectId:'연결된 교사 개인 Firebase 프로젝트가 없습니다.'}
            </p>
          </div>
          <button type="button" onClick={()=>setOpen(false)}
            className="p-2 rounded-lg hover:bg-slate-100" aria-label="닫기"><X className="w-5 h-5"/></button>
        </div>
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          <div className="rounded-xl bg-indigo-50 border border-indigo-100 p-4 text-sm text-indigo-950 leading-relaxed space-y-2">
            <p className="font-extrabold">무료 Spark 요금제를 그대로 유지합니다.</p>
            <p>실제 데이터 저장량과 읽기·쓰기·삭제 사용량은 Firebase 공식 콘솔에서 확인할 수 있습니다. 사용량 확인을 위해 결제 계정을 연결하거나 유료 요금제로 전환할 필요는 없습니다.</p>
            <p className="text-xs">WePress가 사용량을 추정하거나 0으로 표시하지 않습니다. 공식 콘솔의 측정값과 집계 지연 안내를 확인해 주세요.</p>
          </div>
          {!projectId&&<p role="alert" className="rounded-lg bg-amber-50 border border-amber-300 p-3 text-sm text-amber-950">
            먼저 교사 설정에서 본인의 Firebase 프로젝트를 연결해 주세요.
          </p>}
          {projectId&&<a href={usageUrl} target="_blank" rel="noopener noreferrer"
            className="w-full rounded-lg bg-indigo-900 hover:bg-indigo-800 text-white py-3 px-4 font-bold text-sm flex items-center justify-center gap-2">
            <ExternalLink className="w-4 h-4"/> 무료로 실제 사용량 확인하기
          </a>}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
              <Info className="w-4 h-4"/> Firestore 무료 제공 기준 (Standard)
            </h3>
            <div className="grid grid-cols-2 gap-2 text-xs text-slate-800">
              <div className="bg-slate-50 rounded-lg p-3"><div className="text-slate-500">저장량</div><strong>1 GiB</strong></div>
              <div className="bg-slate-50 rounded-lg p-3"><div className="text-slate-500">문서 읽기</div><strong>50,000회/일</strong></div>
              <div className="bg-slate-50 rounded-lg p-3"><div className="text-slate-500">문서 쓰기</div><strong>20,000회/일</strong></div>
              <div className="bg-slate-50 rounded-lg p-3"><div className="text-slate-500">문서 삭제</div><strong>20,000회/일</strong></div>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              위 숫자는 실제 남은 용량이 아닌 무료 제공 기준입니다. 일일 무료 제공량은 미국 태평양 시간 기준으로 재설정됩니다. 다른 Firebase 제품의 제공량은 별도로 확인해 주세요.
            </p>
          </div>
          <div className="border-t pt-4 space-y-2">
            <h3 className="font-extrabold text-sm text-slate-900">자료 확인 및 정리</h3>
            <p className="text-xs text-slate-700 leading-relaxed">
              WePress는 자료를 임의로 삭제하지 않습니다. 자료를 정리하기 전 중요한 신문과 편집본을 백업하고, 자신의 프로젝트에서만 작업해 주세요.
            </p>
            {projectId&&<a href={firestoreUrl} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white text-indigo-900 px-3 py-2 font-bold text-xs">
              Firebase 데이터 관리 화면 <ExternalLink className="w-3.5 h-3.5"/>
            </a>}
          </div>
        </div>
      </div>
    </div>}
  </>;
}

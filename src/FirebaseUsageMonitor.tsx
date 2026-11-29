import React,{useEffect,useState} from 'react';
import {BarChart3,Database,ExternalLink,X,Info,ChevronDown,ChevronUp,CheckCircle2,AlertCircle} from 'lucide-react';
import {getFirebaseConnection} from './lib/firebaseProvisioning';

/** Show the teacher's personal Firestore usage without Cloud Monitoring API/billing. */
export default function FirebaseUsageMonitor({ownerSub}:{ownerSub:string;clientId:string}){
  const [open,setOpen]=useState(false);
  const [projectId,setProjectId]=useState('');
  const [setupHelp,setSetupHelp]=useState(false);
  const [detailsOpen,setDetailsOpen]=useState(false);
  const show=()=>{
    const connection=getFirebaseConnection(ownerSub);
    setProjectId(connection?.ownerSub===ownerSub?connection.projectId:'');
    setSetupHelp(false);
    setDetailsOpen(false);
    setOpen(true);
  };
  useEffect(()=>{
    if(!open)return;
    const onKey=(event:KeyboardEvent)=>{if(event.key==='Escape')setOpen(false);};
    window.addEventListener('keydown',onKey);
    return()=>window.removeEventListener('keydown',onKey);
  },[open]);
  const usageUrl=projectId?'https://console.firebase.google.com/project/'+encodeURIComponent(projectId)+'/firestore/usage':'';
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
              {projectId?'교사 개인 프로젝트: '+projectId:'연결된 개인 Firebase 프로젝트가 없습니다.'}
            </p>
          </div>
          <button type="button" onClick={()=>setOpen(false)} className="p-2 rounded-lg hover:bg-slate-100"
            aria-label="닫기"><X className="w-5 h-5"/></button>
        </div>
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-sm">
          <div className="rounded-xl border border-indigo-100 bg-indigo-50 p-3 text-indigo-950 space-y-1">
            <strong className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4"/> Spark 무료 요금제 그대로</strong>
            <p className="text-xs leading-relaxed">별도 결제나 유료 요금제 전환 없이 Firebase 공식 화면에서 실제 사용량을 확인합니다. WePress 안에서는 수치를 임의로 계산하거나 0으로 표시하지 않습니다.</p>
          </div>
          {!projectId&&<p role="alert" className="rounded-lg bg-amber-50 border border-amber-300 p-3 text-sm text-amber-950">
            먼저 교사 설정에서 Firebase 프로젝트를 연결해 주세요.
          </p>}
          <section aria-label="실제 사용량 확인 안내" className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <h3 className="font-extrabold text-slate-900">실제 사용량 확인 방법</h3>
            <ol className="list-decimal pl-5 space-y-2 text-slate-700 leading-relaxed">
              <li>아래 <strong>Firebase 사용량 화면 열기</strong> 버튼을 누릅니다. 새 창에서 연결된 교사 계정으로 로그인하세요.</li>
              <li>화면 왼쪽 <strong>Firestore</strong>를 선택합니다. 메뉴가 접혀 있다면 <strong>데이터베이스 및 스토리지 → Firestore</strong>를 펼칩니다.</li>
              <li>데이터베이스 화면에서 <strong>사용량(Usage)</strong> 탭을 선택합니다. 사용량 그래프에서 읽기·쓰기·삭제 횟수와 기간을 확인할 수 있습니다.</li>
            </ol>
            {projectId&&<a href={usageUrl} target="_blank" rel="noopener noreferrer"
              className="w-full rounded-lg bg-indigo-900 hover:bg-indigo-800 text-white py-3 px-4 font-bold flex items-center justify-center gap-2">
              <ExternalLink className="w-4 h-4"/> Firebase 사용량 화면 열기
            </a>}
            <button type="button" aria-expanded={setupHelp} onClick={()=>setSetupHelp(value=>!value)}
              className="w-full flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 p-3 text-left text-amber-950 font-bold">
              <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4"/> ‘데이터베이스 만들기’ 화면이 나온다면?</span>
              {setupHelp?<ChevronUp className="w-4 h-4 shrink-0"/>:<ChevronDown className="w-4 h-4 shrink-0"/>}
            </button>
            {setupHelp&&<div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950 space-y-2 leading-relaxed">
              <p><strong>아직 Firestore 데이터베이스가 준비되지 않은 상태일 수 있습니다.</strong> 이 경우 사용량 탭이 보이지 않는 것이 정상입니다.</p>
              <p>① 화면 상단의 프로젝트 이름이 WePress에 연결된 프로젝트 ID와 일치하는지 먼저 확인하세요.</p>
              <p>② 프로젝트가 맞고 데이터베이스가 아직 없다면, WePress의 교사 Firebase 설정 안내를 따라 <strong>Cloud Firestore 데이터베이스 만들기</strong> 단계를 진행합니다. 데이터베이스 위치, Standard 에디션, 보안 규칙 등 앱 설정이 맞는지 확인하세요.</p>
              <p>③ 생성이 완료되면 Firestore 화면으로 다시 들어가 <strong>사용량</strong> 탭을 찾으세요. 처음에는 기록이 아직 없거나 집계가 지연될 수 있습니다.</p>
              <p className="font-bold">주의: 사용량을 확인하려는 목적으로 데이터베이스를 새로 만들지 마세요. 이미 데이터베이스가 있다면 중복 생성하지 말고 해당 데이터베이스를 선택하세요. ‘업그레이드’ 또는 결제 계정 등록은 필요하지 않습니다.</p>
            </div>}
          </section>
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
            <button type="button" onClick={()=>setDetailsOpen(value=>!value)} aria-expanded={detailsOpen}
              className="w-full flex items-center justify-between text-left font-extrabold text-slate-900">
              <span className="flex items-center gap-2"><Info className="w-4 h-4"/> Firestore 무료 제공 기준 (Standard)</span>
              {detailsOpen?<ChevronUp className="w-4 h-4"/>:<ChevronDown className="w-4 h-4"/>}
            </button>
            {detailsOpen&&<>
              <div className="grid grid-cols-2 gap-2 text-xs text-slate-800">
                <div className="bg-slate-50 rounded-lg p-3">저장량 <strong className="block">1 GiB</strong></div>
                <div className="bg-slate-50 rounded-lg p-3">읽기 <strong className="block">50,000회/일</strong></div>
                <div className="bg-slate-50 rounded-lg p-3">쓰기 <strong className="block">20,000회/일</strong></div>
                <div className="bg-slate-50 rounded-lg p-3">삭제 <strong className="block">20,000회/일</strong></div>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">위 수치는 사용량이나 잔여량이 아닌 무료 제공 기준입니다. 일일 한도는 미국 태평양 시간 기준으로 재설정되며 다른 Firebase 제품의 무료 제공량은 별도입니다.</p>
            </>}
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">Firebase 데이터 확인·관리는 같은 Firestore 화면의 <strong>데이터</strong> 탭에서 할 수 있으므로 별도의 중복 이동 버튼은 제공하지 않습니다. 중요한 자료를 백업하기 전에는 삭제하지 마세요.</p>
        </div>
      </div>
    </div>}
  </>;
}

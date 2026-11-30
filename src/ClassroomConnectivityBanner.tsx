import React,{useEffect,useState} from 'react';
import {RefreshCcw,WifiOff} from 'lucide-react';

/** Browser signal only. "Online" never means a Firebase transaction succeeded. */
export default function ClassroomConnectivityBanner({label,onRetry,issue='',busy=false}:{
  label:string;onRetry?:()=>void;issue?:string;busy?:boolean
}){
  const [online,setOnline]=useState(()=>typeof navigator==='undefined'||navigator.onLine);
  useEffect(()=>{
    const sync=()=>setOnline(navigator.onLine);
    window.addEventListener('online',sync);
    window.addEventListener('offline',sync);
    return()=>{window.removeEventListener('online',sync);window.removeEventListener('offline',sync);};
  },[]);
  if(online&&!issue)return null;
  return <div role="status" className={'rounded-xl border px-3 py-2 text-xs flex flex-wrap items-center gap-2 '+
    (!online?'border-amber-300 bg-amber-50 text-amber-950':'border-indigo-200 bg-indigo-50 text-indigo-950')}>
    <WifiOff size={16} aria-hidden="true"/>
    <div className="flex-1 min-w-[170px]">
      <strong>{!online?'기기 인터넷 연결 끊김':label+' · 자료 연결 점검 필요'}</strong>
      <p className="mt-1">{!online?
        '작성 중인 내용을 기기에 임시 보관하세요. 연결이 복원될 때까지 서버에 저장되거나 다른 학생에게 공유되지 않습니다.':
        issue+' 연결 표시만으로 Firebase 저장 성공이 보장되지는 않습니다.'}</p>
    </div>
    {online&&onRetry&&<button type="button" disabled={busy}
      onClick={onRetry} className="rounded-lg border border-indigo-300 bg-white px-2 py-1 font-bold disabled:opacity-40">
      <RefreshCcw size={14} className="inline mr-1"/>연결 다시 확인
    </button>}
  </div>;
}

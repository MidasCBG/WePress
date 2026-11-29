import React,{useEffect,useState} from 'react';
import {BarChart3,Database,ExternalLink,RefreshCw,X,AlertTriangle} from 'lucide-react';
import {getFirebaseConnection} from './lib/firebaseProvisioning';
import {FIRESTORE_SPARK_LIMITS,loadFirestoreUsage,pacificQuotaDayStart,type FirestoreUsage} from './lib/firestoreUsage';

type MetricName='storage'|'reads'|'writes'|'deletes';
const ITEMS:{key:MetricName;label:string;unit:string}[]=[
  {key:'storage',label:'데이터·인덱스 저장량',unit:'GiB'},
  {key:'reads',label:'문서 읽기',unit:'회'},
  {key:'writes',label:'문서 쓰기',unit:'회'},
  {key:'deletes',label:'문서 삭제',unit:'회'}
];
const number=(v:number)=>Math.round(v).toLocaleString('ko-KR');
const bytes=(v:number)=>v>=1073741824?(v/1073741824).toFixed(2)+' GiB':(v/1048576).toFixed(2)+' MiB';

function MetricCard({name,value}:{name:MetricName;value:number|null}){
  const info=ITEMS.find(i=>i.key===name)!;
  const limit=FIRESTORE_SPARK_LIMITS[name];
  const percentage=value===null?null:Math.max(0,100*value/limit);
  const warning=percentage!==null&&percentage>=80;
  return <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 min-w-0">
    <div className="flex items-start justify-between gap-1 text-xs font-bold text-slate-700">
      <span>{info.label}</span>
      {warning&&<AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" aria-label="사용량 주의"/>}
    </div>
    <div className="text-lg font-black text-stone-900 tabular-nums">
      {value===null?'조회된 값 없음':name==='storage'?bytes(value):number(value)+'회'}
    </div>
    <div className="h-2 rounded-full bg-slate-100 overflow-hidden" role="progressbar"
      aria-label={info.label+' 비교 사용률'} aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={percentage===null?undefined:Math.min(100,Math.round(percentage))}>
      <div className={'h-full rounded-full '+(warning?'bg-amber-500':'bg-indigo-600')}
        style={{width:percentage===null?'0%':Math.min(100,percentage)+'%'}}/>
    </div>
    <p className="text-[11px] text-slate-600">
      {percentage===null?'비율을 계산하지 않았습니다.':percentage.toFixed(1)+'%'}
      {' · 무료 기준 '}
      {name==='storage'?'1 GiB':number(limit)+'회/일'}
    </p>
  </div>;
}

/** Appears only for authenticated teacher accounts, on any teacher screen. */
export default function FirebaseUsageMonitor({ownerSub,clientId}:{ownerSub:string;clientId:string}){
  const [open,setOpen]=useState(false);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [usage,setUsage]=useState<FirestoreUsage|null>(null);
  const [projectId,setProjectId]=useState('');
  const [quotaDay,setQuotaDay]=useState(()=>pacificQuotaDayStart(new Date()).toISOString());
  const [hasRead,setHasRead]=useState(false);
  const [autoNotice,setAutoNotice]=useState('');
  const show=()=>{
    const current=getFirebaseConnection(ownerSub);
    const id=current?.ownerSub===ownerSub?current.projectId:'';
    if(id!==projectId){setUsage(null);setError('');setHasRead(false);}
    const day=pacificQuotaDayStart(new Date()).toISOString();
    if(day!==quotaDay){
      setQuotaDay(day);
      setUsage(old=>old?{...old,reads:null,writes:null,deletes:null,windowStart:day}:null);
      setAutoNotice('집계일이 바뀌어 일일 사용량을 다시 조회합니다.');
    }
    setProjectId(id);
    setOpen(true);
  };
  useEffect(()=>{
    if(!open)return;
    const onKey=(event:KeyboardEvent)=>{if(event.key==='Escape'&&!loading)setOpen(false);};
    window.addEventListener('keydown',onKey);
    return()=>window.removeEventListener('keydown',onKey);
  },[open,loading]);
  const read=async(automatic=false)=>{
    if(loading||!projectId)return;
    setLoading(true);
    if(!automatic)setError('');
    try{
      const latest=await loadFirestoreUsage({ownerSub,clientId,projectId,automatic});
      const currentDay=pacificQuotaDayStart(new Date()).toISOString();
      setQuotaDay(currentDay);
      setUsage(latest.windowStart===currentDay?latest:{
        ...latest,reads:null,writes:null,deletes:null,windowStart:currentDay
      });
      setHasRead(true);
      setAutoNotice('');setError('');
    }catch(e:any){
      if(automatic)setAutoNotice('자동 갱신 중단: '+(e?.message||'조회 권한을 다시 승인해 주세요.'));
      else{
        setUsage(null);
        setError(e?.message||'사용량을 불러올 수 없습니다. Firebase 콘솔에서 확인해 주세요.');
      }
    }finally{setLoading(false);}
  };
  useEffect(()=>{
    if(!open)return;
    const checkDay=()=>{
      const today=pacificQuotaDayStart(new Date()).toISOString();
      if(today===quotaDay)return;
      setQuotaDay(today);
      setUsage(old=>old?{...old,reads:null,writes:null,deletes:null,windowStart:today}:null);
      setAutoNotice('일일 사용량이 새 집계일로 전환되었습니다. 최신 수치를 조회합니다.');
      if(hasRead&&!loading)void read(true);
    };
    const timer=window.setInterval(checkDay,30_000);
    const onVisibility=()=>{if(document.visibilityState==='visible')checkDay();};
    document.addEventListener('visibilitychange',onVisibility);
    return()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',onVisibility);};
  },[open,quotaDay,hasRead,loading,projectId]);
  useEffect(()=>{
    if(!open||!hasRead)return;
    const timer=window.setInterval(()=>{if(!loading)void read(true);},5*60_000);
    return()=>window.clearInterval(timer);
  },[open,hasRead,loading,projectId]);
  const currentUsage=usage&&usage.windowStart!==quotaDay
    ? {...usage,reads:null,writes:null,deletes:null}:usage;
  const nextReset=pacificQuotaDayStart(new Date(new Date(quotaDay).getTime()+36*60*60_000));
  const resetLabel=nextReset.toLocaleString('ko-KR',{
    timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'
  });
  const cloudBase=projectId?'https://console.cloud.google.com/firestore/databases?project='+encodeURIComponent(projectId):'';
  const firebaseBase=projectId?'https://console.firebase.google.com/project/'+encodeURIComponent(projectId)+'/firestore':'';
  const monitoringSettings=projectId?'https://console.cloud.google.com/apis/library/monitoring.googleapis.com?project='+encodeURIComponent(projectId):'';
  const observed=usage?new Date(usage.observedAt).toLocaleString('ko-KR'):'';
  return <>
    <button type="button" onClick={show} aria-label="Firebase 저장량 및 사용량 보기"
      className="fixed print:hidden z-[130] bottom-4 right-4 rounded-full bg-indigo-900 hover:bg-indigo-800 text-white shadow-xl px-4 py-3 flex items-center gap-2 text-xs sm:text-sm font-bold border border-indigo-700">
      <BarChart3 className="w-4 h-4"/> Firebase 사용량
    </button>
    {open&&<div role="dialog" aria-modal="true" aria-labelledby="firebase-usage-title"
      className="fixed print:hidden inset-0 z-[140] bg-slate-950/60 flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-xl bg-slate-50 rounded-2xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-white flex items-start justify-between gap-4">
          <div>
            <h2 id="firebase-usage-title" className="font-extrabold text-lg text-stone-900 flex items-center gap-2">
              <Database className="w-5 h-5 text-indigo-800"/> Firebase 저장 공간·사용량
            </h2>
            <p className="text-xs text-slate-600 mt-1 break-all">
              {projectId?'내 프로젝트: '+projectId:'연결된 개인 Firebase 프로젝트가 없습니다.'}
            </p>
          </div>
          <button type="button" disabled={loading} onClick={()=>setOpen(false)}
            className="p-2 rounded-lg hover:bg-slate-100 disabled:opacity-40" aria-label="닫기"><X className="w-5 h-5"/></button>
        </div>
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          <div className="rounded-xl bg-indigo-50 border border-indigo-100 p-3 text-xs text-indigo-950 leading-relaxed">
            <strong>실제 Cloud Monitoring 관측값</strong>을 권한 승인 후 불러옵니다.
            저장량은 최신 측정값, 읽기·쓰기·삭제는 <strong>오늘(미국 태평양 시간의 자정 이후)</strong> 관측값 합계입니다.
            일일 사용량은 미국 태평양 시간 자정 기준으로 새로 집계합니다. 다음 초기화 예상: <strong>{resetLabel}</strong>.
            팝업을 열어두면 5분 간격으로 자동 조회하며 권한이 만료되면 직접 갱신해야 합니다.
            Cloud Monitoring의 집계가 지연될 수 있으므로 실제 Firebase 할당량과 차이가 날 수 있습니다.
          </div>
          {!projectId&&<p role="alert" className="rounded-lg bg-amber-50 border border-amber-300 p-3 text-sm text-amber-950">
            교사 설정에서 개인 Firebase 프로젝트를 연결한 뒤 사용할 수 있습니다.
          </p>}
          <button type="button" disabled={!projectId||loading} onClick={()=>void read(false)}
            className="w-full rounded-lg bg-indigo-900 text-white py-2.5 px-4 font-bold text-sm disabled:opacity-40 flex items-center justify-center gap-2">
            <RefreshCw className={'w-4 h-4 '+(loading?'animate-spin':'')}/>
            {loading?'Google Cloud 사용량 조회 중…':usage?'실제 사용량 새로고침':'Google 계정으로 실제 사용량 조회'}
          </button>
          {autoNotice&&<p role="status" className="rounded-lg bg-amber-50 border border-amber-200 p-2 text-xs text-amber-950">{autoNotice}</p>}
          {error&&<div role="alert" className="p-3 border border-rose-300 rounded-lg bg-rose-50 text-sm text-rose-900">
            <strong>사용량 조회 실패</strong><div className="mt-1 break-words">{error}</div>
            <p className="text-xs mt-2">Google Cloud Monitoring API 활성화 및 프로젝트 조회 권한을 확인해 주세요. 이 오류는 신문 작성 기능과 무관합니다.</p>
          </div>}
          {usage&&<p role="status" className="text-xs text-emerald-800 font-bold">조회 완료 · {observed} (일부 측정항목은 몇 분 늦게 반영될 수 있습니다)</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {ITEMS.map(item=><MetricCard key={item.key} name={item.key} value={currentUsage?.[item.key]??null}/>)}
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            수치가 비어 있다면 미조회·권한 제한·측정항목 미제공 등일 수 있습니다. <strong>0회 또는 0바이트를 의미하지 않습니다.</strong>
            저장량에는 색인 크기가 포함됩니다. 자세한 실제 사용량과 할당량은 Firebase 콘솔을 함께 확인해 주세요.
          </p>
          <div className="border-t pt-4 space-y-2">
            <h3 className="font-extrabold text-sm text-slate-900">저장 공간 확인 및 오래된 자료 정리</h3>
            <p className="text-xs text-slate-700 leading-relaxed">
              교사의 자료를 실수로 삭제하지 않도록 WePress 안에서 자동 삭제하지 않습니다.
              먼저 중요한 신문을 PDF·JSON으로 백업한 뒤 Firebase 콘솔에서 학년도와 신문사 컬렉션을 확인하세요.
              Firestore는 상위 문서를 삭제하더라도 하위 컬렉션이 남을 수 있으므로 관련 자료를 함께 확인해야 합니다.
            </p>
            <div className="flex flex-wrap gap-2">
              <a href={firebaseBase} target="_blank" rel="noopener noreferrer"
                aria-disabled={!projectId} className={'inline-flex items-center gap-1 rounded-lg bg-emerald-800 px-3 py-2 font-bold text-white text-xs '+(!projectId?'pointer-events-none opacity-40':'')}>
                Firebase 자료 확인·관리 <ExternalLink className="w-3.5 h-3.5"/>
              </a>
              <a href={monitoringSettings} target="_blank" rel="noopener noreferrer"
                aria-disabled={!projectId} className={'inline-flex items-center gap-1 border border-slate-200 bg-white text-indigo-900 rounded-lg px-3 py-2 text-xs font-bold '+(!projectId?'pointer-events-none opacity-40':'')}>
                Monitoring API 설정 <ExternalLink className="w-3.5 h-3.5"/>
              </a>
              <a href={cloudBase} target="_blank" rel="noopener noreferrer"
                aria-disabled={!projectId} className={'inline-flex items-center gap-1 border border-indigo-200 bg-white text-indigo-900 rounded-lg px-3 py-2 text-xs font-bold '+(!projectId?'pointer-events-none opacity-40':'')}>
                Google Cloud 저장량·사용량 상세 <ExternalLink className="w-3.5 h-3.5"/>
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>}
  </>;
}

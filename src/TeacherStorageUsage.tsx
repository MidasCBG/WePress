import React,{useState} from 'react';
import {HardDrive,RefreshCw,ExternalLink,Cloud,Info} from 'lucide-react';

/** Spark-safe teacher dashboard. Personal Firestore usage is entered from
 * the official Firebase console because Cloud Monitoring's timeSeries.list
 * can require billing; Google Drive quota comes from its read-only API.
 * No Firestore telemetry writes, no background polling, no billing upgrade. */
type Props={projectId:string;clientId:string;ownerSub:string};
type Meter={value:number|null;limit:number;label:string;unit:string;note?:string};
type DriveQuota={usage:number;limit:number|null;usageInDrive:number};
type SavedFirestoreUsage={
  reads:number|null;writes:number|null;storageMiB:number|null;
  recordedAt:string;pacificDay:string;
};
export const validEntry=(raw:string):number|null=>{
  const trimmed=raw.trim().replace(/,/g,'');
  if(trimmed==='')return null;
  const value=Number(trimmed);
  return /^\d+(?:\.\d+)?$/.test(trimmed)&&Number.isFinite(value)&&value>=0?value:NaN;
};
const pstDay=()=>new Intl.DateTimeFormat('en-CA',{
  timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'
}).format(new Date());
const personalUsageKey=(ownerSub:string,projectId:string)=>
  'wepress:firestore-usage-manual:v1:'+encodeURIComponent(ownerSub)+':'+encodeURIComponent(projectId);
function readSavedUsage(ownerSub:string,projectId:string):SavedFirestoreUsage|null{
  try{
    const value=JSON.parse(localStorage.getItem(personalUsageKey(ownerSub,projectId))||'null');
    if(!value||typeof value.recordedAt!=='string'||typeof value.pacificDay!=='string')return null;
    for(const field of ['reads','writes','storageMiB']){
      const x=value[field];
      if(x!==null&&(typeof x!=='number'||!Number.isFinite(x)||x<0))return null;
    }
    return value as SavedFirestoreUsage;
  }catch{return null;}
}

const GIB=1024*1024*1024;
const DOCS={
  firestore:'https://console.firebase.google.com/project/',
  drive:'https://drive.google.com/drive/u/0/quota'
};
const compact=(v:number)=>new Intl.NumberFormat('ko-KR',{maximumFractionDigits:0}).format(v);
const size=(bytes:number)=>bytes>=GIB? (bytes/GIB).toFixed(2)+' GiB':(bytes/(1024*1024)).toFixed(1)+' MiB';
const display=(value:number,unit:string)=>unit==='bytes'?size(value):compact(Math.round(value))+'회';
function UsageRing({meter}:{meter:Meter}){
  const {value,limit,label,unit,note}=meter;
  const ready=value!==null&&Number.isFinite(value);
  const percent=ready&&limit>0?Math.min(100,100*value/limit):0;
  const radius=43,circ=2*Math.PI*radius;
  const tone=percent>=90?'#dc2626':percent>=70?'#d97706':'#166534';
  return <div className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col items-center gap-1" aria-label={label}>
    <div className="relative w-28 h-28">
      <svg width="112" height="112" viewBox="0 0 112 112" role="img" aria-label={ready?label+' 기준량 대비 약 '+percent.toFixed(1)+'% 사용':'사용량 미확인'}>
        <circle cx="56" cy="56" r={radius} fill="none" stroke="#e2e8f0" strokeWidth="10"/>
        {ready&&<circle cx="56" cy="56" r={radius} fill="none" stroke={tone} strokeWidth="10"
          strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ*(1-percent/100)}
          transform="rotate(-90 56 56)"/>}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <strong className="text-lg text-slate-900">{ready?percent.toFixed(1)+'%':'—'}</strong>
        <span className="text-[10px] text-slate-500">사용 비율</span>
      </div>
    </div>
    <h5 className="font-extrabold text-sm text-slate-800 text-center">{label}</h5>
    <p className="font-semibold text-xs text-slate-800 text-center">{ready?display(value,unit):'측정 전'}</p>
    <p className="text-[11px] text-slate-500 text-center">{ready?('참고 한도 '+display(limit,unit)):'공식 수치 입력 후 확인'}</p>
    {ready&&<p className="text-[11px] text-emerald-800 text-center">참고 잔여 {display(Math.max(0,limit-value),unit)}</p>}
    {note&&<p className="text-[10px] text-slate-500 text-center leading-normal">{note}</p>}
  </div>;
}
async function oauth(clientId:string,scope:string,ownerSub:string){
  if(!clientId||!window.google?.accounts?.oauth2?.initTokenClient)
    throw Error('Google 계정 인증 모듈을 사용할 수 없습니다.');
  const accessToken=await new Promise<string>((resolve,reject)=>{
    let done=false;
    const finish=(value:string|null,message?:string)=>{
      if(done)return;done=true;
      value?resolve(value):reject(Error(message||'Google 권한 요청이 완료되지 않았습니다.'));
    };
    try{
      const client=window.google.accounts.oauth2.initTokenClient({
        client_id:clientId,
        scope:'openid email profile '+scope,
        prompt:'consent',
        callback:(response:{access_token?:string;error?:string})=>
          finish(response?.access_token||null,response?.error||'Google 권한을 승인해 주세요.'),
        error_callback:()=>finish(null,'Google 권한 승인 창이 닫혔습니다.')
      });
      client.requestAccessToken({prompt:'consent'});
    }catch(e){finish(null,e instanceof Error?e.message:'Google 권한 승인 오류');}
  });
  const info=await fetch('https://www.googleapis.com/oauth2/v3/userinfo',{
    headers:{Authorization:'Bearer '+accessToken}
  });
  if(!info.ok)throw Error('Google 계정 확인에 실패했습니다.');
  const profile=await info.json();
  if(profile.sub!==ownerSub)throw Error('WePress 교사 로그인 계정과 동일한 Google 계정을 선택해 주세요.');
  return accessToken;
}
async function googleJson(url:string,token:string){
  const response=await fetch(url,{headers:{Authorization:'Bearer '+token}});
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw Error(data?.error?.message||'Google API 응답 오류 ('+response.status+')');
  return data;
}
export default function TeacherStorageUsage({projectId,clientId,ownerSub}:Props){
  const [firestore,setFirestore]=useState<SavedFirestoreUsage|null>(
    ()=>readSavedUsage(ownerSub,projectId));
  const [manualOpen,setManualOpen]=useState(false);
  const [readsInput,setReadsInput]=useState(
    ()=>String(readSavedUsage(ownerSub,projectId)?.reads??''));
  const [writesInput,setWritesInput]=useState(
    ()=>String(readSavedUsage(ownerSub,projectId)?.writes??''));
  const [storageInput,setStorageInput]=useState(
    ()=>String(readSavedUsage(ownerSub,projectId)?.storageMiB??''));
  const [drive,setDrive]=useState<DriveQuota|null>(null);
  const [driveBusy,setDriveBusy]=useState(false);
  const [manualError,setManualError]=useState('');
  const [driveError,setDriveError]=useState('');
  const [updated,setUpdated]=useState<{drive?:string}>({});
  const currentDay=pstDay();
  const fresh=!!firestore&&firestore.pacificDay===currentDay;
  const saveManual=(e:React.FormEvent)=>{
    e.preventDefault();
    const reads=validEntry(readsInput),writes=validEntry(writesInput),storageMiB=validEntry(storageInput);
    if([reads,writes,storageMiB].some(x=>Number.isNaN(x))){
      setManualError('0 이상의 숫자만 입력해 주세요. 천 단위 쉼표는 사용할 수 있습니다.');
      return;
    }
    if(reads===null&&writes===null&&storageMiB===null){
      setManualError('읽기·쓰기·저장 용량 중 한 항목 이상 입력해 주세요.');
      return;
    }
    if((reads!==null&&!Number.isInteger(reads))||(writes!==null&&!Number.isInteger(writes))){
      setManualError('읽기와 쓰기 횟수는 정수로 입력해 주세요.');
      return;
    }
    const value:SavedFirestoreUsage={
      reads,writes,storageMiB,recordedAt:new Date().toISOString(),pacificDay:pstDay()
    };
    try{
      localStorage.setItem(personalUsageKey(ownerSub,projectId),JSON.stringify(value));
      setFirestore(value);
      setManualOpen(false);
      setManualError('');
    }catch{setManualError('브라우저에 사용량 기록을 저장하지 못했습니다. 저장 권한을 확인해 주세요.');}
  };
  const fetchDrive=async()=>{
    setDriveBusy(true);setDriveError('');
    try{
      const token=await oauth(clientId,'https://www.googleapis.com/auth/drive.appdata',ownerSub);
      const data=await googleJson('https://www.googleapis.com/drive/v3/about?fields=storageQuota(limit,usage,usageInDrive)',token);
      const quota=data.storageQuota||{};
      const usage=Number(quota.usage),limit=quota.limit===undefined?null:Number(quota.limit);
      if(!Number.isFinite(usage)||limit!==null&&!Number.isFinite(limit))
        throw Error('Google Drive 저장 용량 정보를 반환하지 않았습니다.');
      setDrive({usage,limit,usageInDrive:Number(quota.usageInDrive)||0});
      setUpdated(p=>({...p,drive:new Date().toLocaleString('ko-KR')}));
    }catch(e){setDrive(null);setDriveError(e instanceof Error?e.message:'Drive 용량을 확인하지 못했습니다.');}
    finally{setDriveBusy(false);}
  };
  return <section className="rounded-xl border border-indigo-200 bg-indigo-50/30 p-4 space-y-4" aria-label="나의 저장 공간 사용량">
    <div className="flex items-center gap-2">
      <HardDrive className="w-5 h-5 text-indigo-700"/>
      <h3 className="font-extrabold text-sm text-indigo-950">4 · 나의 저장 공간 사용량</h3>
    </div>
    <p className="text-xs text-slate-600">교사 개인 프로젝트 <strong>{projectId}</strong>의 사용량만 확인합니다. 다른 교사나 WePress 개발자의 Firebase 사용량은 합산되지 않습니다.</p>
    <div className="rounded-lg bg-sky-50 border border-sky-200 px-3 py-3 space-y-2">
      <h4 className="font-extrabold text-sm text-sky-950 flex items-center gap-2">
        <Cloud className="w-4 h-4"/> 개인 Firestore · Spark 무료 사용
      </h4>
      <p className="text-xs leading-relaxed text-slate-700">
        Spark 무료 프로젝트에서는 Cloud Monitoring API가 결제 계정 활성화를 요구할 수 있습니다.
        <strong> 무료 사용을 유지하기 위해 API 자동 조회는 실행하지 않습니다.</strong>
        Firebase 공식 사용량 화면에서 수치를 확인하고 아래에 입력하면 원형 계기판과 잔여량이 표시됩니다.
      </p>
      <div className="flex flex-wrap gap-2 items-center">
        <a href={DOCS.firestore+encodeURIComponent(projectId)+'/firestore/databases/-default-/usage'}
          target="_blank" rel="noopener noreferrer"
          className="text-xs font-bold rounded-lg bg-white text-indigo-800 border border-indigo-200 px-3 py-2 inline-flex items-center gap-1">
          Firebase 공식 사용량 확인 <ExternalLink className="w-3 h-3"/>
        </a>
        <button type="button" onClick={()=>setManualOpen(v=>!v)}
          className="text-xs font-bold rounded-lg bg-indigo-900 text-white px-3 py-2">
          {manualOpen?'직접 입력 닫기':'사용량 수치 입력'}
        </button>
      </div>
      {manualOpen&&<form onSubmit={saveManual} className="bg-white rounded-lg border border-slate-200 p-3 space-y-3">
        <p className="text-xs text-slate-600">Firebase 사용량 화면의 수치를 입력하세요. 공란인 항목은 '미확인'으로 표시됩니다. 이 기록은 교사의 현재 브라우저에만 저장됩니다.</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <label className="text-xs font-bold text-slate-700">오늘 문서 읽기 (회)
            <input type="text" inputMode="decimal" value={readsInput} onChange={e=>setReadsInput(e.target.value)}
              placeholder="예: 1200" className="block w-full mt-1 border rounded-lg p-2 text-sm"/>
          </label>
          <label className="text-xs font-bold text-slate-700">오늘 문서 쓰기 (회)
            <input type="text" inputMode="decimal" value={writesInput} onChange={e=>setWritesInput(e.target.value)}
              placeholder="예: 320" className="block w-full mt-1 border rounded-lg p-2 text-sm"/>
          </label>
          <label className="text-xs font-bold text-slate-700">저장 용량 (MiB)
            <input type="text" inputMode="decimal" value={storageInput} onChange={e=>setStorageInput(e.target.value)}
              placeholder="예: 12.5" className="block w-full mt-1 border rounded-lg p-2 text-sm"/>
          </label>
        </div>
        {manualError&&<p role="alert" className="text-xs text-rose-800">{manualError}</p>}
        <button type="submit" className="rounded-lg bg-indigo-900 px-4 py-2 text-white font-bold text-xs">
          사용량 기록하고 그래프 보기
        </button>
      </form>}
    </div>
    {firestore&&<p className="text-xs font-semibold text-slate-700">
      직접 입력한 수치 · {new Date(firestore.recordedAt).toLocaleString('ko-KR')}
      {!fresh&&<span className="text-amber-800"> · 이전 날짜 기록 (오늘 사용량은 다시 확인하세요)</span>}
    </p>}
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
      <UsageRing meter={{label:'문서 읽기',value:fresh?firestore?.reads??null:null,limit:50000,unit:'count',
        note:'오늘 50,000회 무료 · 태평양 시간 기준'}}/>
      <UsageRing meter={{label:'문서 쓰기',value:fresh?firestore?.writes??null:null,limit:20000,unit:'count',
        note:'오늘 20,000회 무료 · 태평양 시간 기준'}}/>
      <UsageRing meter={{label:'저장 용량',value:firestore?.storageMiB===null||firestore?.storageMiB===undefined?null:firestore.storageMiB*1024*1024,limit:GIB,unit:'bytes',
        note:'데이터+인덱스 1 GiB 무료 · 직접 입력 수치'}}/>
    </div>
    <p className="text-[11px] text-slate-500">
      잔여량은 직접 입력한 시점의 공식 콘솔 수치와 Spark 무료 한도를 비교한 <strong>참고값</strong>입니다.
      새로고침 없이 계속 변경되는 실시간 사용량이나 결제 명세는 아닙니다. 읽기·쓰기 일일 기준은 미국 태평양 자정에 초기화됩니다.
      이 조회 기능은 Firebase에 추가 문서 읽기·쓰기를 발생시키지 않습니다.
    </p>
    <div className="border-t border-slate-200 pt-4 space-y-3">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <h4 className="text-sm font-bold text-slate-900">내 Google 저장 공간 (Drive·Gmail 등 합산)</h4>
        <button type="button" onClick={()=>void fetchDrive()} disabled={driveBusy}
          className="rounded-lg bg-indigo-900 text-white text-xs font-bold px-3 py-2 disabled:opacity-50 inline-flex items-center gap-1">
          <RefreshCw className="w-3.5 h-3.5"/>{driveBusy?'조회 중…':'Google 용량 조회'}
        </button>
      </div>
      {drive&&drive.limit===null?
        <p className="text-sm text-slate-700">사용 용량 {size(drive.usage)} · 계정에서 개별 저장 용량 한도를 제공하지 않습니다.</p>:
        <div className="max-w-[230px]">
          <UsageRing meter={{label:'Google 계정 전체 사용량',value:drive?.usage??null,limit:drive?.limit??1,unit:'bytes',
            note:'Drive뿐 아니라 Gmail 등 전체 계정 사용량'}}/>
        </div>}
      {!drive&&<p className="text-xs text-slate-500">Google 저장 용량은 별도 조회 동의 후 숫자와 원형 계기판으로 표시됩니다. 조직 공동 저장소를 사용하는 계정에서는 조직 전체 기준 수치일 수 있습니다.</p>}
      {drive&&<p className="text-xs text-slate-600">이 중 Drive 파일 사용량: {size(drive.usageInDrive)} (WePress 파일만의 용량은 아님)</p>}
      {driveError&&<p role="alert" className="text-xs text-rose-800">Google 용량 조회 실패: {driveError}</p>}
      {updated.drive&&<p className="text-[11px] text-slate-500">마지막 Google 용량 조회: {updated.drive}</p>}
      <a href={DOCS.drive} target="_blank" rel="noopener noreferrer"
        className="text-xs text-indigo-700 underline inline-flex items-center gap-1">
        Google Drive 저장 용량 관리 <ExternalLink className="w-3 h-3"/>
      </a>
    </div>
    <div className="border-t border-slate-200 pt-3 space-y-1 text-xs text-slate-700">
      <p className="font-bold flex gap-1 items-center"><Info className="w-3.5 h-3.5"/> 최종 신문 저장 방식</p>
      <p><strong>교사 Firebase:</strong> 기사와 지면의 편집 가능한 원본을 저장합니다.</p>
      <p><strong>내 컴퓨터:</strong> 신문사 [원고 검토·발간]에서 A4·A3 크기를 고른 뒤 PDF 또는 JPG·PNG(300dpi)로 저장할 수 있습니다. Google 저장 용량을 사용하지 않습니다.</p>
      <p><strong>Google Drive:</strong> 현재 개인 Firebase 연결 정보 백업용입니다. 최종 PDF의 Drive 자동 저장은 아직 제공하지 않습니다.</p>
    </div>
  </section>;
}

import React,{useState} from 'react';
import {HardDrive,RefreshCw,ExternalLink,Cloud,Info} from 'lucide-react';

/** Read-only dashboard. It never writes usage counters into Firestore:
 * all readings come directly from Google APIs after explicit consent.
 * No cloud-project access tokens are stored in browser storage. */
type Props={projectId:string;clientId:string;ownerSub:string};
type Meter={value:number|null;limit:number;label:string;unit:string;note?:string};
type DriveQuota={usage:number;limit:number|null;usageInDrive:number};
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
    <p className="text-[11px] text-slate-500 text-center">{ready?('참고 한도 '+display(limit,unit)):'조회 버튼을 눌러 확인'}</p>
    {ready&&<p className="text-[11px] text-emerald-800 text-center">참고 잔여 {display(Math.max(0,limit-value),unit)}</p>}
    {note&&<p className="text-[10px] text-slate-500 text-center leading-normal">{note}</p>}
  </div>;
}
function pacificMidnight(now:Date):Date{
  const parts=new Intl.DateTimeFormat('en-US',{
    timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'
  }).formatToParts(now);
  const part=(name:string)=>Number(parts.find(p=>p.type===name)?.value);
  const year=part('year'),month=part('month'),day=part('day');
  // Determine offset at local midnight (PST/PDT). Using noon UTC on the
  // selected calendar date avoids the DST transition hour.
  const noon=new Date(Date.UTC(year,month-1,day,12));
  const offsetLabel=new Intl.DateTimeFormat('en-US',{
    timeZone:'America/Los_Angeles',timeZoneName:'shortOffset'
  }).formatToParts(noon).find(p=>p.type==='timeZoneName')?.value||'GMT-8';
  const m=offsetLabel.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  const offset=m?(m[1]==='-'?-1:1)*(Number(m[2])*60+Number(m[3]||0)):-480;
  return new Date(Date.UTC(year,month-1,day)-offset*60000);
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
async function queryMetric(projectId:string,token:string,metric:string,start:Date,end:Date):Promise<number|null>{
  const url=new URL('https://monitoring.googleapis.com/v3/projects/'+encodeURIComponent(projectId)+'/timeSeries');
  url.searchParams.set('filter','metric.type="firestore.googleapis.com/'+metric+'" AND resource.type="firestore.googleapis.com/Database"');
  url.searchParams.set('interval.startTime',start.toISOString());
  url.searchParams.set('interval.endTime',end.toISOString());
  url.searchParams.set('view','FULL');
  url.searchParams.set('pageSize','1000');
  let next='',sum=0,observed=false,latest:Map<string,{date:number;value:number}>=new Map();
  let pages=0;
  do{
    if(next)url.searchParams.set('pageToken',next);else url.searchParams.delete('pageToken');
    const data=await googleJson(url.toString(),token);
    for(const series of data.timeSeries||[]){
      if(series.resource?.labels?.database_id&&series.resource.labels.database_id!=='(default)')continue;
      const key=JSON.stringify({metric:series.metric?.labels||{},resource:series.resource?.labels||{}});
      for(const point of series.points||[]){
        const value=Number(point.value?.int64Value??point.value?.doubleValue);
        if(!Number.isFinite(value))continue;
        observed=true;
        if(metric.startsWith('storage/')){
          const date=Date.parse(point.interval?.endTime||'');
          if(!latest.has(key)||date>(latest.get(key)?.date||0))latest.set(key,{date,value});
        }else sum+=value;
      }
    }
    next=data.nextPageToken||'';
    pages++;
    if(pages>=10&&next)throw Error('사용량 결과가 많아 전부 조회하지 못했습니다. Firebase 콘솔에서 확인해 주세요.');
  }while(next);
  if(!observed)return null;
  return metric.startsWith('storage/')?
    [...latest.values()].reduce((total,v)=>total+v.value,0):sum;
}
export default function TeacherStorageUsage({projectId,clientId,ownerSub}:Props){
  const [firestore,setFirestore]=useState<{reads:number|null;writes:number|null;bytes:number|null}|null>(null);
  const [drive,setDrive]=useState<DriveQuota|null>(null);
  const [fireBusy,setFireBusy]=useState(false);
  const [driveBusy,setDriveBusy]=useState(false);
  const [fireError,setFireError]=useState('');
  const [driveError,setDriveError]=useState('');
  const [updated,setUpdated]=useState<{fire?:string;drive?:string}>({});
  const fetchFirestore=async()=>{
    setFireBusy(true);setFireError('');
    try{
      const token=await oauth(clientId,'https://www.googleapis.com/auth/monitoring.read',ownerSub);
      const end=new Date(),start=pacificMidnight(end),storageStart=new Date(end.getTime()-24*3600*1000);
      const [reads,writes,bytes]=await Promise.all([
        queryMetric(projectId,token,'document/read_ops_count',start,end),
        queryMetric(projectId,token,'document/write_ops_count',start,end),
        queryMetric(projectId,token,'storage/data_and_index_storage_bytes',storageStart,end)
      ]);
      setFirestore({reads,writes,bytes});
      setUpdated(p=>({...p,fire:new Date().toLocaleString('ko-KR')}));
    }catch(e){setFirestore(null);setFireError(e instanceof Error?e.message:'사용량을 불러오지 못했습니다.');}
    finally{setFireBusy(false);}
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
    <div className="flex flex-wrap justify-between items-center gap-2">
      <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1"><Cloud className="w-4 h-4"/> 개인 Firestore</h4>
      <button type="button" onClick={()=>void fetchFirestore()} disabled={fireBusy}
        className="rounded-lg bg-indigo-900 text-white text-xs font-bold px-3 py-2 disabled:opacity-50 inline-flex items-center gap-1">
        <RefreshCw className="w-3.5 h-3.5"/>{fireBusy?'조회 중…':'실제 사용량 조회'}
      </button>
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
      <UsageRing meter={{label:'문서 읽기',value:firestore?.reads??null,limit:50000,unit:'count',
        note:'미국 태평양 자정부터 현재까지 · 측정 지연 가능'}}/>
      <UsageRing meter={{label:'문서 쓰기',value:firestore?.writes??null,limit:20000,unit:'count',
        note:'미국 태평양 자정부터 현재까지 · 측정 지연 가능'}}/>
      <UsageRing meter={{label:'저장 용량',value:firestore?.bytes??null,limit:GIB,unit:'bytes',
        note:'현재 데이터+인덱스 용량 · 1 GiB 무료 기준'}}/>
    </div>
    {fireError&&<p role="alert" className="text-xs text-rose-800">사용량 조회 실패: {fireError} · 프로젝트의 Cloud Monitoring API 및 읽기 권한을 확인하세요.</p>}
    <p className="text-[11px] text-slate-500">Cloud Monitoring에 측정 데이터가 없으면 0 대신 '측정 전'으로 표시합니다. 일일 무료 사용량 기준은 표준 Firestore 프로젝트에 대한 참고값입니다. 모니터링 수치에는 지연·집계 차이가 있으므로 실제 청구 및 정확한 잔여 할당량을 보증하지 않습니다. 조회는 버튼을 눌렀을 때만 수행하며 데이터베이스에 사용 기록을 저장하지 않습니다.</p>
    {updated.fire&&<p className="text-[11px] text-slate-500">마지막 Firebase 측정: {updated.fire}</p>}
    <a href={DOCS.firestore+encodeURIComponent(projectId)+'/firestore/databases/-default-/usage'}
      target="_blank" rel="noopener noreferrer" className="text-xs text-indigo-700 underline inline-flex items-center gap-1">
      Firebase 공식 사용량 화면 <ExternalLink className="w-3 h-3"/>
    </a>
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

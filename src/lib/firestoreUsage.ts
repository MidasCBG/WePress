/** Read-only Cloud Monitoring metrics for the teacher's own Firebase project.
 * No service-account key, OAuth token, or measurement is persisted.
 * Cloud Monitoring is an observation tool, NOT the definitive billing/quota counter.
 */
export type UsageMetricKey='storage'|'reads'|'writes'|'deletes';
export type FirestoreUsage={
  projectId:string; observedAt:string;
  windowStart:string;windowEnd:string;
  storage:number|null;reads:number|null;writes:number|null;deletes:number|null;
};
export const FIRESTORE_SPARK_LIMITS={
  storage:1073741824,reads:50000,writes:20000,deletes:20000
} as const;

const TYPES:Record<UsageMetricKey,string>={
  storage:'storage/data_and_index_storage_bytes',
  reads:'document/read_ops_count',
  writes:'document/write_ops_count',
  deletes:'document/delete_ops_count'
};
export function sumMetricPoints(result:any,key:UsageMetricKey):number|null {
  const series=Array.isArray(result?.timeSeries)?result.timeSeries:[];
  if(!series.length)return null;
  let found=false,total=0;
  for(const item of series){
    const points=Array.isArray(item?.points)?item.points:[];
    if(key==='storage'){
      const latest=points.find((p:any)=>Number.isFinite(Number(p?.value?.int64Value??p?.value?.doubleValue)));
      if(latest){
        total+=Number(latest.value.int64Value??latest.value.doubleValue);
        found=true;
      }
    }else for(const p of points){
      const raw=p?.value?.int64Value??p?.value?.doubleValue;
      if(raw===undefined||raw===null)continue;
      const n=Number(raw);
      if(Number.isFinite(n)){total+=n;found=true;}
    }
  }
  return found?Math.max(0,total):null;
}

// Short-lived, memory-only token: automatic refresh never triggers a new consent popup.
let monitoringAccess: {clientId:string;ownerSub:string;token:string;expiresAt:number}|null=null;
async function requireMonitoringToken(clientId:string,ownerSub:string,automatic=false):Promise<string>{
  if(!clientId)throw Error('WePress Google OAuth 클라이언트 ID가 설정되지 않았습니다.');
  if(monitoringAccess&&monitoringAccess.clientId===clientId&&monitoringAccess.ownerSub===ownerSub
     &&monitoringAccess.expiresAt>Date.now()+30_000)return monitoringAccess.token;
  if(automatic)throw Error('Google 조회 권한 유효기간이 끝났습니다. 직접 [사용량 새로고침]을 눌러 주세요.');
  const google=(window as any).google;
  if(!google?.accounts?.oauth2?.initTokenClient)throw Error('Google 로그인 모듈을 찾지 못했습니다. 새로고침 후 다시 시도해 주세요.');
  const access=await new Promise<{token:string;expiresIn:number}>((resolve,reject)=>{
    let finished=false;
    const ok=(token:string,expiresIn:number)=>{if(!finished){finished=true;resolve({token,expiresIn});}};
    const fail=(message:string)=>{if(!finished){finished=true;reject(Error(message));}};
    try{
      const client=google.accounts.oauth2.initTokenClient({
        client_id:clientId,
        scope:'openid email profile https://www.googleapis.com/auth/monitoring.read',
        callback:(r:any)=>r?.access_token?ok(r.access_token,Number(r.expires_in)||3600):fail('Google 사용량 조회 권한이 승인되지 않았습니다.'),
        error_callback:()=>fail('Google 계정 선택 창을 완료하지 못했습니다.')
      });
      client.requestAccessToken({prompt:'consent'});
    }catch(e:any){fail(e?.message||'Google 권한 요청을 시작하지 못했습니다.');}
  });
  const profileResponse=await fetch('https://www.googleapis.com/oauth2/v3/userinfo',{
    headers:{Authorization:'Bearer '+access.token}
  });
  if(!profileResponse.ok)throw Error('Google 계정 소유자를 확인하지 못했습니다.');
  const profile=await profileResponse.json();
  if(!ownerSub||profile?.sub!==ownerSub)
    throw Error('로그인한 교사와 사용량 조회를 승인한 Google 계정이 다릅니다. 같은 계정을 선택하세요.');
  monitoringAccess={clientId,ownerSub,token:access.token,
    expiresAt:Date.now()+Math.max(60,access.expiresIn)*1000};
  return access.token;
}
async function fetchMetric(projectId:string,key:UsageMetricKey,token:string,start:string,end:string):Promise<number|null>{
  const url=new URL('https://monitoring.googleapis.com/v3/projects/'+encodeURIComponent(projectId)+'/timeSeries');
  url.searchParams.set('filter','metric.type = "firestore.googleapis.com/'+TYPES[key]+'" AND resource.type = "firestore.googleapis.com/Database" AND resource.labels.database_id = "(default)"');
  url.searchParams.set('interval.startTime',start);
  url.searchParams.set('interval.endTime',end);
  url.searchParams.set('view','FULL');
  url.searchParams.set('pageSize','10000');
  const merged:any={timeSeries:[]};
  let pageToken='';
  for(let page=0;page<10;page++){
    const paged=new URL(url.toString());
    if(pageToken)paged.searchParams.set('pageToken',pageToken);
    const response=await fetch(paged.toString(),{
      headers:{Authorization:'Bearer '+token},cache:'no-store'
    });
    const data=await response.json().catch(()=>({}));
    if(!response.ok){
      const msg=String(data?.error?.message||'HTTP '+response.status).slice(0,300);
      if(response.status===403||response.status===401)
        throw Error('Cloud Monitoring 사용 권한 또는 API 활성화가 필요합니다. '+msg);
      throw Error('사용량 조회 실패: '+msg);
    }
    if(Array.isArray(data.timeSeries))merged.timeSeries.push(...data.timeSeries);
    pageToken=String(data.nextPageToken||'');
    if(!pageToken)return sumMetricPoints(merged,key);
  }
  throw Error('측정항목이 너무 많아 안전하게 전체 집계를 할 수 없습니다. Firebase 콘솔에서 확인해 주세요.');
}
/** Free-tier quota day starts around midnight in Los Angeles (PST/PDT).
 * The offset is sampled at 07:00 UTC, before the 02:00 local DST switch.
 */
export function pacificQuotaDayStart(now:Date):Date {
  const parts=Intl.DateTimeFormat('en-US',{
    timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'
  }).formatToParts(now);
  const get=(type:string)=>Number(parts.find(p=>p.type===type)?.value);
  const y=get('year'),m=get('month'),d=get('day');
  const probe=new Date(Date.UTC(y,m-1,d,7));
  const zone=Intl.DateTimeFormat('en-US',{
    timeZone:'America/Los_Angeles',timeZoneName:'shortOffset'
  }).formatToParts(probe).find(p=>p.type==='timeZoneName')?.value||'';
  const match=zone.match(/^GMT([+-])(\d{1,2})(?::(\d{2}))?$/);
  if(!match)throw Error('태평양 시간대의 날짜를 계산할 수 없습니다.');
  const signed=(match[1]==='-'?-1:1)*(Number(match[2])*60+Number(match[3]||0));
  return new Date(Date.UTC(y,m-1,d)-signed*60000);
}
export async function loadFirestoreUsage(args:{
  projectId:string;ownerSub:string;clientId:string;automatic?:boolean
}):Promise<FirestoreUsage>{
  const {projectId,ownerSub,clientId,automatic=false}=args;
  if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId))
    throw Error('유효한 교사 Firebase 프로젝트 연결 정보를 찾지 못했습니다.');
  const token=await requireMonitoringToken(clientId,ownerSub,automatic);
  const end=new Date();
  const start=pacificQuotaDayStart(end);
  const [storage,reads,writes,deletes]=await Promise.all(
    (['storage','reads','writes','deletes'] as UsageMetricKey[])
      .map(key=>fetchMetric(projectId,key,token,
        key==='storage'?new Date(end.getTime()-48*60*60*1000).toISOString():start.toISOString(),
        end.toISOString()))
  );
  return {projectId,observedAt:new Date().toISOString(),
    windowStart:start.toISOString(),windowEnd:end.toISOString(),
    storage,reads,writes,deletes};
}

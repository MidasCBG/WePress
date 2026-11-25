// Browser-side API client. Only enabled after the user configures the D1 Worker.
// No credentials or student names are ever sent to unconfigured endpoints.
export const LIVE_API_BASE = (import.meta.env.VITE_WEPRESS_API_BASE_URL || '').replace(/\/$/, '');
export const LIVE_API_ENABLED = /^https:\/\//.test(LIVE_API_BASE) || /^http:\/\/localhost/.test(LIVE_API_BASE);
export async function requestWePress(path:string, opts:{token?:string,method?:string,body?:any,signal?:AbortSignal}={}) {
  if (!LIVE_API_ENABLED) throw Error('공유 서버가 연결되지 않았습니다. 관리자에게 D1 설정을 요청하세요.');
  const response=await fetch(LIVE_API_BASE+'/api/v1/'+path.replace(/^\//,''),{
    method:opts.method || 'GET',
    signal:opts.signal,
    cache:'no-store',
    headers:{...(opts.body ? {'Content-Type':'application/json'}:{}),
      ...(opts.token ? {Authorization:'Bearer '+opts.token}:{})},
    ...(opts.body ? {body:JSON.stringify(opts.body)}:{})
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok){
    const error:any=new Error(data.error || '공유 서버 요청 실패 (HTTP '+response.status+')');
    error.status=response.status;
    throw error;
  }
  return data;
}

/**
 * Teacher-owned Firebase provisioning, explicitly authorized by the Google user.
 * The retired shared D1 backend is disabled. This module cannot guarantee
 * Cloud project creation (organization policy, quota and OAuth verification apply).
 * No management OAuth access token is persisted to disk.
 */
export type FirebaseConnection = {
  ownerSub: string;
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  createdAt: string;
  status: 'SETUP_REQUIRED' | 'READY';
};

const managementScope = 'openid email profile https://www.googleapis.com/auth/cloud-platform';

function ensureProjectId(projectId: string) {
  const cleaned = projectId.toLowerCase().trim();
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(cleaned)) {
    throw Error('프로젝트 ID는 영문 소문자로 시작하는 6~30자의 영문 소문자·숫자·하이픈이어야 합니다.');
  }
  return cleaned;
}

export function assertPersonalProject(id:string){
  const shared=import.meta.env?.VITE_WEPRESS_DIRECTORY_PROJECT_ID||'wepress-515805';
  if(ensureProjectId(id)!==id||id===shared||id==='wepress-515805')
    throw Error('위프레스 공용 프로젝트는 개인 저장 공간으로 쓸 수 없습니다. 선생님이 만든 프로젝트 ID를 입력하세요.');
}

export function firebaseConnectionKey(ownerSub: string) {
  return 'wepress:firebase-connection:v1:' + encodeURIComponent(ownerSub);
}
export function getFirebaseConnection(ownerSub: string): FirebaseConnection | null {
  try {
    const raw = localStorage.getItem(firebaseConnectionKey(ownerSub));
    const item = raw && JSON.parse(raw);
    return item?.ownerSub === ownerSub && item?.projectId && item?.appId && item?.apiKey ? item : null;
  } catch { return null; }
}
export function saveFirebaseConnection(item: FirebaseConnection,previous?:FirebaseConnection): boolean {
  assertPersonalProject(item.projectId);
  const current=getFirebaseConnection(item.ownerSub);
  if(previous ? !current || JSON.stringify(current)!==JSON.stringify(previous) : current)
    throw Error('다른 탭에서 저장 공간이 바뀌었습니다. 새로고침 후 연결을 확인하세요.');
  try { localStorage.setItem(firebaseConnectionKey(item.ownerSub), JSON.stringify(item)); return true; }
  catch { return false; }
}

function waitForGoogleOAuth(clientId: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!window.google?.accounts?.oauth2?.initTokenClient) {
      reject(Error('Google 인증 모듈을 찾을 수 없습니다. 새로고침해 주세요.'));
      return;
    }
    // GIS may call both callback and error_callback. Report a single,
    // actionable failure without exposing access tokens or user data.
    let completed=false;
    const finishError=(message:string)=>{
      if(completed)return;
      completed=true;
      reject(Error(message));
    };
    const finishSuccess=(token:string)=>{
      if(completed)return;
      completed=true;
      resolve(token);
    };
    try {
      const client = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: managementScope,
        prompt: 'consent',
        callback: (response: {
          access_token?:string;error?:string;error_description?:string
        }) => {
          if(response?.access_token){finishSuccess(response.access_token);return;}
          const code=String(response?.error||'missing_access_token').slice(0,80);
          const explanation=String(response?.error_description||'').slice(0,240);
          const hint=code==='access_denied'
            ? 'Google 동의 화면에서 권한을 거부했거나 OAuth 앱의 테스트 사용자·검증 설정이 허용되지 않았을 수 있습니다.'
            : code==='invalid_scope'
              ? 'Google Cloud 관리 권한 범위가 OAuth 앱에서 허용되는지 확인해 주세요.'
              : 'Google Cloud 프로젝트 관리 권한을 받지 못했습니다.';
          finishError('Google 관리 권한 인증 실패 ('+code+'). '+hint+
            (explanation?' 상세: '+explanation:''));
        },
        error_callback: (error: {type?:string;message?:string}) => {
          const code=String(error?.type||'unknown').slice(0,80);
          const hints:Record<string,string>={
            popup_closed:'계정 선택 또는 동의 창이 완료되지 않고 닫혔습니다. Google 계정 동의 화면을 확인해 주세요.',
            popup_failed_to_open:'팝업이 열리지 않았습니다. 브라우저의 팝업 허용 설정을 확인해 주세요.',
            unknown:'Google 권한 요청이 중단됐습니다. OAuth 테스트 사용자·승인 설정과 브라우저 오류를 확인해 주세요.'
          };
          finishError('Google 관리자 권한 승인 실패 ('+code+'). '+(hints[code]||hints.unknown));
        }
      });
      client.requestAccessToken({prompt:'consent'});
    }catch(e){
      finishError('Google 권한 요청 시작 오류: '+(e instanceof Error?e.message:'알 수 없는 오류'));
    }
  });
}

async function confirmGoogleAccount(token:string,ownerSub:string) {
  const response=await fetch('https://www.googleapis.com/oauth2/v3/userinfo',{headers:{Authorization:'Bearer '+token}});
  if(!response.ok)throw Error('Google 계정 확인에 실패했습니다.');
  const profile=await response.json();
  if(profile.sub!==ownerSub)throw Error('프로젝트 관리 권한을 승인한 Google 계정이 WePress 로그인 계정과 다릅니다.');
}

export class FirebaseLinkBlocked extends Error {
  constructor(readonly projectId:string,readonly ownerSub:string){
    super('Firebase 이용약관과 Google 계정 권한을 확인한 뒤 같은 프로젝트로 다시 시도하세요.');
  }
}

function managementError(status:number,error:any,fallback:string){
  const message=String(error?.message||fallback);
  return Object.assign(new Error(message),{
    permissionDenied:status===403||error?.code===7||error?.status==='PERMISSION_DENIED',
    termsRequired:/terms of service|terms of use|terms of agreement|\btos\b|이용약관|서비스 약관/i.test(message+' '+JSON.stringify(error?.details||[]))
  });
}

async function googleApi(token: string, url: string, method='GET', body?: unknown): Promise<any> {
  const res = await fetch(url, {
    method,
    headers: {'Authorization':'Bearer '+token, ...(body ? {'Content-Type':'application/json'} : {})},
    ...(body ? {body:JSON.stringify(body)} : {})
  });
  const data = await res.json().catch(()=>({}));
  if (!res.ok) {
    const message=String(data.error?.message || data.message || '');
    if(res.status===409 || data.error?.status==='ALREADY_EXISTS' ||
       /already exists|already in use|already used/i.test(message))
      throw Error('이미 존재하거나 사용 중인 프로젝트 ID입니다. 다른 이름을 입력하거나 본인 프로젝트라면 [기존 프로젝트 연결]을 이용해 주세요.');
    if(res.status===403)throw managementError(403,null,'이 Google 계정에 관리 권한이 없습니다. 저장 공간을 만든 계정과 학교의 권한 설정을 확인하세요.');
    if(res.status===404)throw Error('프로젝트를 찾을 수 없습니다. 프로젝트 ID와 삭제 여부를 확인하세요.');
    throw managementError(res.status,data.error,message || 'Google API 오류 ('+res.status+')');
  }
  return data;
}
const pause = (milliseconds:number) => new Promise<void>(resolve=>setTimeout(resolve,milliseconds));

async function waitOperation(token: string, name:string, host:string, rounds=12) {
  for(let i=0;i<rounds;i++){
    const op = await googleApi(token,host+'/'+(name.startsWith('/') ? name.slice(1) : name));
    if(op.done) {
      if(op.error) throw managementError(0,op.error,'Google 프로젝트 생성 작업이 실패했습니다.');
      return op.response || op;
    }
    await pause(2500);
  }
  throw Error('Google 서버에서 생성 작업을 진행 중입니다. 잠시 후 Google Cloud에서 상태를 확인해 주세요.');
}

/**
 * Link an existing project with a fresh Google Cloud OAuth authorization.
 * WePress must NOT trust a pasted apiKey or projectId alone as ownership proof.
 */
export async function connectExistingTeacherFirebase(args:{
  clientId:string;ownerSub:string;projectId:string;
  onProgress?:(text:string)=>void
}):Promise<FirebaseConnection>{
  const projectId=ensureProjectId(args.projectId);
  assertPersonalProject(projectId);
  if(!args.clientId || !args.ownerSub)throw Error('교사 Google 로그인이 필요합니다.');
  const progress=(message:string)=>args.onProgress?.(message);
  progress('Google Cloud 프로젝트 권한 확인');
  const token=await waitForGoogleOAuth(args.clientId);
  await confirmGoogleAccount(token,args.ownerSub);
  // Check actual project access with an authenticated Google Cloud request.
  const project=await googleApi(token,'https://cloudresourcemanager.googleapis.com/v3/projects/'+projectId);
  if(project.state!=='ACTIVE')throw Error('사용할 수 없는 프로젝트입니다. 삭제 여부와 프로젝트 ID를 확인하세요.');
  progress('기존 Firebase 프로젝트 확인');
  await googleApi(token,'https://firebase.googleapis.com/v1beta1/projects/'+projectId);
  const apps=await googleApi(token,'https://firebase.googleapis.com/v1beta1/projects/'+projectId+'/webApps');
  const app=apps.apps?.find((item:any)=>item.displayName==='WePress 개인 신문사 웹앱');
  let appName=app?.name;
  if(!appName){
    progress('WePress 웹앱 자동 등록');
    const registered=await googleApi(token,
      'https://firebase.googleapis.com/v1beta1/projects/'+projectId+'/webApps','POST',{
        displayName:'WePress 개인 신문사 웹앱'
      });
    const created=registered.name ?
      await waitOperation(token,registered.name,'https://firebase.googleapis.com/v1beta1',20) : registered;
    appName=created.name || created.webApp?.name;
  }
  if(!appName)throw Error('Firebase 앱 연결 정보를 확인하지 못했습니다. 해당 프로젝트에서 웹앱 생성 상태를 확인하세요.');
  const config=await googleApi(token,'https://firebase.googleapis.com/v1beta1/'+appName+'/config');
  if(config.projectId!==projectId || !config.appId || !config.apiKey)
    throw Error('Firebase 웹앱의 연결 정보가 올바르지 않습니다.');
  const connection:FirebaseConnection={
    ownerSub:args.ownerSub,projectId:config.projectId,appId:config.appId,
    apiKey:config.apiKey,
    authDomain:config.authDomain||projectId+'.firebaseapp.com',
    createdAt:new Date().toISOString(),status:'SETUP_REQUIRED'
  };
  if(!saveFirebaseConnection(connection))throw Error('현재 브라우저에 프로젝트 연결 정보를 저장할 수 없습니다.');
  progress('기존 Firebase 프로젝트 연결 정보 등록 완료');
  return connection;
}

export async function startTeacherFirebaseSetup(args: {
  clientId:string;ownerSub:string;projectId:string;displayName:string;
  onProgress?:(text:string)=>void
}):Promise<FirebaseConnection> {
  const projectId=ensureProjectId(args.projectId);
  assertPersonalProject(projectId);
  if(!args.clientId || !args.ownerSub)throw Error('교사 Google 로그인 후 설정할 수 있습니다.');
  const progress=(s:string)=>args.onProgress?.(s);
  progress('Google 프로젝트 관리 권한 승인 대기');
  const token = await waitForGoogleOAuth(args.clientId);
  await confirmGoogleAccount(token,args.ownerSub);

  progress('교사 소유 Google Cloud 프로젝트 생성');
  const result=await googleApi(token,'https://cloudresourcemanager.googleapis.com/v3/projects','POST',{
    projectId,displayName:(()=>{
      const wanted=String(args.displayName||'').trim();
      if(/^[A-Za-z0-9 '\"!-]{4,30}$/.test(wanted)&&/[A-Za-z0-9]$/.test(wanted))return wanted;
      return ('WePress '+projectId).slice(0,30).replace(/[^A-Za-z0-9]+$/,'');
    })()
  });
  if(result.name)await waitOperation(token,result.name,'https://cloudresourcemanager.googleapis.com/v3',20);

  progress('Firebase Management API 활성화');
  // The user's account and OAuth client project must be authorized to use these APIs.
  const service=await googleApi(token,
    'https://serviceusage.googleapis.com/v1/projects/'+projectId+'/services/firebase.googleapis.com:enable','POST',{});
  if(service.name)await waitOperation(token,service.name,'https://serviceusage.googleapis.com/v1',16);

  return finishFirebaseSetup(token,args.ownerSub,projectId,progress);
}

// Resume only the link step. Never repeat Cloud project creation or retain an OAuth token.
export async function retryFirebaseLink(blocked:FirebaseLinkBlocked,clientId:string,ownerSub:string,progress:(text:string)=>void){
  if(!clientId||!ownerSub||blocked.ownerSub!==ownerSub)throw Error('처음 설정한 Google 계정으로 다시 로그인하세요.');
  assertPersonalProject(blocked.projectId);
  const token=await waitForGoogleOAuth(clientId);
  await confirmGoogleAccount(token,ownerSub);
  return finishFirebaseSetup(token,ownerSub,blocked.projectId,progress);
}

async function finishFirebaseSetup(token:string,ownerSub:string,projectId:string,progress:(text:string)=>void):Promise<FirebaseConnection>{
  progress('수업용 Firebase 연결 중');
  try{
    const added=await googleApi(token,'https://firebase.googleapis.com/v1beta1/projects/'+projectId+':addFirebase','POST',{});
    if(added.name)await waitOperation(token,added.name,'https://firebase.googleapis.com/v1beta1',20);
  }catch(error){
    if(error instanceof Error&&(('permissionDenied' in error&&error.permissionDenied)||('termsRequired' in error&&error.termsRequired)))
      throw new FirebaseLinkBlocked(projectId,ownerSub);
    throw error;
  }

  progress('WePress 웹앱 등록');
  const app=await googleApi(token,'https://firebase.googleapis.com/v1beta1/projects/'+projectId+'/webApps','POST',{
    displayName:'WePress 개인 신문사 웹앱'
  });
  const created=app.name ? await waitOperation(token,app.name,'https://firebase.googleapis.com/v1beta1',20) : app;
  const appName=created.name || created.webApp?.name;
  if(!appName)throw Error('Firebase 웹앱 생성 결과를 확인하지 못했습니다. 콘솔에서 등록 상태를 확인하세요.');

  progress('Firebase 연결 정보 확인');
  const config=await googleApi(token,'https://firebase.googleapis.com/v1beta1/'+appName+'/config');
  if(config.projectId!==projectId || !config.appId || !config.apiKey)throw Error('Firebase 연결 정보가 아직 준비되지 않았습니다. 콘솔에서 확인해 주세요.');

  const connection:FirebaseConnection={
    ownerSub,projectId:config.projectId,appId:config.appId,
    apiKey:config.apiKey,authDomain:config.authDomain||config.projectId+'.firebaseapp.com',
    createdAt:new Date().toISOString(),status:'SETUP_REQUIRED'
  };
  if(!saveFirebaseConnection(connection))
    throw Error('Firebase 프로젝트는 생성됐지만 이 브라우저에 연결 정보를 저장하지 못했습니다. 프로젝트 ID: '+projectId);
  progress('프로젝트 생성 완료 · Firestore 및 보안 구성 필요');
  return connection;
}

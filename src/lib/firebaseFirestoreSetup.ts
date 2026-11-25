/**
 * Explicit teacher-authorized management of a single personal Firebase project.
 * No Cloud OAuth token is persisted. Never overwrite unrecognized security rules.
 */
import type { FirebaseConnection } from './firebaseProvisioning';
import { connectTeacherFirestore, verifyPersonalFirestoreWrites } from './personalFirestore';

export function ownerPinnedRules(uid: string): string {
  if (!/^[A-Za-z0-9:_-]{1,128}$/.test(uid)) throw Error('잘못된 Firebase 사용자 식별자입니다.');
  return `rules_version = '2';
// WEPRESS_OWNER_UID:${uid}
// WEPRESS_RULES_V2: invitation-scoped anonymous students
service cloud.firestore {
  match /databases/{database}/documents {
    function teacher() {
      return request.auth != null
        && request.auth.uid == '${uid}'
        && request.auth.token.firebase.sign_in_provider == 'google.com';
    }
    function anonymousStudent() {
      return request.auth != null
        && request.auth.token.firebase.sign_in_provider == 'anonymous';
    }
    function studentRef() {
      return /databases/$(database)/documents/teachers/${uid}/studentAccess/$(request.auth.uid);
    }
    function hasPaperAccess(paperId) {
      return anonymousStudent()
        && exists(studentRef())
        && get(studentRef()).data.active == true
        && get(studentRef()).data.newspaperId == paperId
        && get(studentRef()).data.expiresAt > request.time;
    }
    function paperEditable(paperId) {
      return get(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)).data.status
        in ['WRITING', 'EDITING', 'REVISION'];
    }
    match /teachers/${uid} {
      allow read, write: if teacher();

      match /invitations/{invitationId} {
        allow get: if teacher() || (
          anonymousStudent() && (
            (resource.data.status == 'open' && resource.data.studentUid == null
             && resource.data.expiresAt > request.time)
            || resource.data.studentUid == request.auth.uid
          )
        );
        allow list, create, delete: if teacher();
        allow update: if teacher() || (
          anonymousStudent()
          && resource.data.status == 'open'
          && resource.data.studentUid == null
          && resource.data.expiresAt > request.time
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['studentUid', 'status'])
          && request.resource.data.studentUid == request.auth.uid
          && request.resource.data.status == 'claimed'
        );
      }

      match /studentAccess/{studentUid} {
        allow get: if teacher() || (anonymousStudent() && studentUid == request.auth.uid);
        allow list: if teacher();
        allow create: if teacher() || (
          anonymousStudent()
          && studentUid == request.auth.uid
          && request.resource.data.keys().hasOnly(['invitationId','newspaperId','expiresAt','active'])
          && request.resource.data.active == true
          && exists(/databases/$(database)/documents/teachers/${uid}/invitations/$(request.resource.data.invitationId))
          && get(/databases/$(database)/documents/teachers/${uid}/invitations/$(request.resource.data.invitationId)).data.status == 'claimed'
          && get(/databases/$(database)/documents/teachers/${uid}/invitations/$(request.resource.data.invitationId)).data.studentUid == request.auth.uid
          && get(/databases/$(database)/documents/teachers/${uid}/invitations/$(request.resource.data.invitationId)).data.newspaperId == request.resource.data.newspaperId
          && get(/databases/$(database)/documents/teachers/${uid}/invitations/$(request.resource.data.invitationId)).data.accessExpiresAt == request.resource.data.expiresAt
          && request.resource.data.expiresAt > request.time
        );
        allow update, delete: if teacher();
      }

      // Student editors can propose slot exchanges but cannot modify
      // the teacher's newspaper, publication state or private student texts.
      match /editorProposals/{paperId} {
        function editorPermission() {
          return hasPaperAccess(paperId)
            && get(studentRef()).data.get('role','WRITER') == 'EDITOR'
            && paperEditable(paperId);
        }
        allow get: if teacher() || editorPermission();
        allow list: if teacher();
        allow create, update: if editorPermission()
          && request.resource.data.keys().hasOnly(['editorUid','fromSlot','toSlot','note','updatedAt'])
          && request.resource.data.editorUid == request.auth.uid
          && (resource == null || resource.data.editorUid == request.auth.uid)
          && request.resource.data.fromSlot is string
          && request.resource.data.toSlot is string
          && request.resource.data.fromSlot.matches('^slot-([1-9]|1[0-2])
        allow get: if teacher() || hasPaperAccess(paperId);
        allow list, write: if teacher();
      }

      match /newspapers/{paperId} {
        // A student must not read the whole teacher record: it contains
        // internal codes, private memos and class/editorial metadata.
        allow get, list, write: if teacher();

        match /articleImages/{studentUid} {
          allow get: if teacher() || (hasPaperAccess(paperId) && studentUid == request.auth.uid);
          allow list: if teacher();
          allow create, update: if teacher() || (
            hasPaperAccess(paperId) && paperEditable(paperId)
            && studentUid == request.auth.uid
            && request.resource.data.keys().hasOnly(['dataUrl','updatedAt'])
            && request.resource.data.dataUrl is string
            && request.resource.data.dataUrl.size() <= 180000
            && request.resource.data.dataUrl.matches('^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$')
            && request.resource.data.updatedAt == request.time
          );
          allow delete: if teacher() || (
            hasPaperAccess(paperId) && paperEditable(paperId)
            && studentUid == request.auth.uid
          );
        }

        match /surveys/{surveyId} {
          allow get, list: if teacher() || hasPaperAccess(paperId);
          allow create, update, delete: if teacher();
          match /responses/{studentUid} {
            allow get: if teacher() || (hasPaperAccess(paperId) && studentUid == request.auth.uid);
            allow list: if teacher();
            allow create: if hasPaperAccess(paperId)
              && paperEditable(paperId)
              && studentUid == request.auth.uid
              && get(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/surveys/$(surveyId)).data.active == true
              && request.resource.data.keys().hasOnly(['choice','answeredAt'])
              && request.resource.data.choice is int
              && request.resource.data.choice >= 0
              && request.resource.data.choice < get(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/surveys/$(surveyId)).data.options.size()
              && request.resource.data.answeredAt == request.time;
            allow update, delete: if teacher();
          }
        }

        match /articles/{articleId} {
          allow get: if teacher() || (
            hasPaperAccess(paperId) && articleId == request.auth.uid
            && (resource == null || resource.data.authorUid == request.auth.uid)
          );
          allow list, delete: if teacher();
          allow create: if teacher() || (
            hasPaperAccess(paperId) && paperEditable(paperId)
            && articleId == request.auth.uid
            && request.resource.data.keys().hasOnly(['authorUid','title','subtitle','content','submitted','updatedAt'])
            && request.resource.data.authorUid == request.auth.uid
            && request.resource.data.title is string
            && request.resource.data.title.size() <= 200
            && request.resource.data.get('subtitle','') is string
            && request.resource.data.get('subtitle','').size() <= 250
            && request.resource.data.content is string
            && request.resource.data.content.size() <= 100000
            && request.resource.data.submitted is bool
            && request.resource.data.updatedAt == request.time
          );
          allow update: if teacher() || (
            hasPaperAccess(paperId) && paperEditable(paperId)
            && articleId == request.auth.uid
            && resource.data.authorUid == request.auth.uid
            && request.resource.data.authorUid == request.auth.uid
            && request.resource.data.diff(resource.data).affectedKeys()
              .hasOnly(['title','subtitle','content','submitted','updatedAt'])
            && request.resource.data.title is string
            && request.resource.data.title.size() <= 200
            && request.resource.data.get('subtitle','') is string
            && request.resource.data.get('subtitle','').size() <= 250
            && request.resource.data.content is string
            && request.resource.data.content.size() <= 100000
            && request.resource.data.submitted is bool
            && request.resource.data.updatedAt == request.time
          );
        }
      }

      match /{document=**} {
        allow read, write: if teacher();
      }
    }
    match /{document=**} { allow read, write: if false; }
  }
}`;
}

const scopes='openid email profile https://www.googleapis.com/auth/cloud-platform';
async function authorize(clientId:string, ownerSub:string):Promise<string> {
  if(!clientId || !ownerSub)throw Error('교사 로그인 정보가 없습니다.');
  const google=window.google?.accounts?.oauth2;
  if(!google?.initTokenClient)throw Error('Google 권한 승인 모듈이 준비되지 않았습니다.');
  const token=await new Promise<string>((resolve,reject)=>{
    google.initTokenClient({
      client_id:clientId, scope:scopes, prompt:'consent',
      callback:(v:{access_token?:string;error?:string})=>
        v.access_token&&!v.error?resolve(v.access_token):reject(Error('Google 프로젝트 관리 권한이 승인되지 않았습니다.')),
      error_callback:()=>reject(Error('Google 권한 승인 창이 종료되었습니다.'))
    }).requestAccessToken({prompt:'consent'});
  });
  const info=await api(token,'https://www.googleapis.com/oauth2/v3/userinfo');
  if(info.sub!==ownerSub)throw Error('프로젝트 설정 권한을 승인한 Google 계정이 교사 로그인 계정과 다릅니다.');
  return token;
}
async function api(token:string,url:string,method='GET',body?:unknown):Promise<any>{
  const response=await fetch(url,{
    method,
    headers:{Authorization:'Bearer '+token,...(body===undefined?{}:{'Content-Type':'application/json'})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),
  });
  if(response.status===404)return {notFound:true};
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(data.error?.message||data.message||'설정 요청 실패 (HTTP '+response.status+')');
  return data;
}
const pause=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
async function wait(token:string,name:string){
  for(let i=0;i<30;i++){
    const op=await api(token,'https://firestore.googleapis.com/v1/'+name.replace(/^\//,''));
    if(op.done){if(op.error)throw Error(op.error.message||'데이터베이스 준비 실패');return;}
    await pause(2000);
  }
  throw Error('Firestore 데이터베이스 생성 상태를 확인할 수 없습니다. 재시도 전 프로젝트를 확인하세요.');
}
async function service(token:string,projectId:string,serviceName:string){
  const operation=await api(token,`https://serviceusage.googleapis.com/v1/projects/${projectId}/services/${serviceName}:enable`,'POST',{});
  if(operation.name){
    for(let i=0;i<25;i++){
      const status=await api(token,'https://serviceusage.googleapis.com/v1/'+operation.name.replace(/^\//,''));
      if(status.done){
        if(status.error)throw Error(status.error.message||serviceName+' 활성화 실패');
        return;
      }
      await pause(1500);
    }
    throw Error(serviceName+' 활성화 결과를 확인하지 못했습니다. 재시도 전 프로젝트 상태를 확인해 주세요.');
  }
}
async function database(token:string,projectId:string,region:string){
  const endpoint=`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)`;
  const current=await api(token,endpoint);
  if(!current.notFound) {
    if(current.type!=='FIRESTORE_NATIVE')throw Error('기존 데이터베이스의 모드가 Firestore Native가 아닙니다.');
    return;
  }
  const operation=await api(token,`https://firestore.googleapis.com/v1/projects/${projectId}/databases?databaseId=(default)`,'POST',{
    type:'FIRESTORE_NATIVE',locationId:region
  });
  if(operation.name)await wait(token,operation.name);
}
async function ensureGoogleAuthProvider(token:string,projectId:string){
  const name=`projects/${projectId}/defaultSupportedIdpConfigs/google.com`;
  const url='https://identitytoolkit.googleapis.com/admin/v2/'+name;
  const current=await api(token,url);
  if(current.notFound){
    // Google provider creation requires an OAuth client ID AND a confidential
    // client secret. Never request, expose or persist that secret in a
    // GitHub Pages browser app.
    throw Error('Google 로그인 제공업체가 아직 설정되지 않았습니다. 웹앱은 OAuth 클라이언트 보안키를 받아 저장하지 않으므로 이 프로젝트의 인증 제공업체 설정은 별도 관리자 확인이 필요합니다.');
  }else if(!current.enabled){
    await api(token,url+'?updateMask=enabled','PATCH',{...current,enabled:true});
  }
}
/**
 * Anonymous sign-in supports students without Google accounts.
 * An OAuth-approved project owner may enable this sign-in method without
 * supplying or handling any confidential OAuth client secret.
 */
async function ensureAnonymousAuthProvider(token:string,projectId:string){
  const url='https://identitytoolkit.googleapis.com/admin/v2/projects/'+projectId+'/config';
  const config=await api(token,url);
  if(config.notFound)throw Error('Firebase Authentication 구성이 준비되지 않았습니다.');
  if(config.signIn?.anonymous?.enabled===true)return;
  await api(token,url+'?updateMask=signIn.anonymous.enabled','PATCH',{
    signIn:{anonymous:{enabled:true}}
  });
}
/**
 * Only a canonical deny-all ruleset can be replaced automatically.
 * A ruleset containing any custom match, method, or permission is rejected.
 */
export function isDefaultDenyRules(source:string):boolean{
  const compact=source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,'')
    .replace(/\s+/g,'');
  return /^(rules_version='2';)?servicecloud\.firestore\{match\/databases\/\{database\}\/documents\{match\/\{document=\*\*\}\{allowread,write:iffalse;\}\}\}$/.test(compact);
}
async function releaseRules(token:string,projectId:string,uid:string){
  const releaseName=`projects/${projectId}/releases/cloud.firestore`;
  const current=await api(token,'https://firebaserules.googleapis.com/v1/'+releaseName);
  if(!current.notFound){
    const ruleset=await api(token,'https://firebaserules.googleapis.com/v1/'+current.rulesetName);
    const oldContent=ruleset.source?.files?.find((f:any)=>f.name==='firestore.rules')?.content||'';
    // Only replace this teacher's own rules or a genuine Firestore deny-all default.
    if(!oldContent.includes('WEPRESS_OWNER_UID:'+uid) &&
       !isDefaultDenyRules(oldContent)){
      throw Error('기존 보안 규칙이 다른 형식입니다. 안전을 위해 자동 덮어쓰기를 중단했습니다.');
    }
    if(oldContent.includes('WEPRESS_OWNER_UID:')&&!oldContent.includes('WEPRESS_OWNER_UID:'+uid)){
      throw Error('이 프로젝트는 이미 다른 교사 소유로 설정되었습니다.');
    }
  }
  const compiled=await api(token,`https://firebaserules.googleapis.com/v1/projects/${projectId}/rulesets`,'POST',{
    source:{files:[{name:'firestore.rules',content:ownerPinnedRules(uid)}]}
  });
  if(!compiled.name)throw Error('보안 규칙 생성 결과가 올바르지 않습니다.');
  if(current.notFound){
    await api(token,`https://firebaserules.googleapis.com/v1/projects/${projectId}/releases`,'POST',{
      name:releaseName,rulesetName:compiled.name
    });
  }else{
    await api(token,'https://firebaserules.googleapis.com/v1/'+releaseName+'?updateMask=rulesetName','PATCH',{
      name:releaseName,rulesetName:compiled.name
    });
  }
}
export async function preparePersonalFirestore(args:{
  connection:FirebaseConnection;clientId:string;ownerSub:string;
  googleIdToken:string;email:string;region?:'asia-northeast3'|'asia-northeast1';
  onProgress?:(message:string)=>void;
}):Promise<{projectId:string;uid:string}>{
  const {connection,ownerSub}=args;
  if(connection.ownerSub!==ownerSub)throw Error('다른 Google 계정의 저장 공간은 설정할 수 없습니다.');
  const region=args.region||'asia-northeast3';
  const progress=(s:string)=>args.onProgress?.(s);
  progress('Google 프로젝트 관리 권한 요청');
  const token=await authorize(args.clientId,ownerSub);
  try{
    progress('Firestore 및 인증 서비스 준비');
    await service(token,connection.projectId,'firestore.googleapis.com');
    await service(token,connection.projectId,'identitytoolkit.googleapis.com');
    await service(token,connection.projectId,'firebaserules.googleapis.com');
    progress('개인 데이터베이스 준비');
    await database(token,connection.projectId,region);
    progress('교사 Google 로그인 활성화');
    await ensureGoogleAuthProvider(token,connection.projectId);
    progress('학생용 익명 인증 준비');
    await ensureAnonymousAuthProvider(token,connection.projectId);
    const ctx=await connectTeacherFirestore(connection,args.googleIdToken,args.email);
    progress('교사 본인에게만 접근을 허용하는 보안 규칙 적용');
    await releaseRules(token,connection.projectId,ctx.uid);
    progress('실제 쓰기·읽기 및 임시 데이터 삭제 확인');
    await verifyPersonalFirestoreWrites(ctx);
    progress('개인 저장 공간 초기화 완료');
    return {projectId:connection.projectId,uid:ctx.uid};
  }finally{
    // OAuth access token remains in memory only for this explicit operation.
  }
}
)
          && request.resource.data.toSlot.matches('^slot-([1-9]|1[0-2])
        allow get: if teacher() || hasPaperAccess(paperId);
        allow list, write: if teacher();
      }

      match /newspapers/{paperId} {
        // A student must not read the whole teacher record: it contains
        // internal codes, private memos and class/editorial metadata.
        allow get, list, write: if teacher();

        match /articleImages/{studentUid} {
          allow get: if teacher() || (hasPaperAccess(paperId) && studentUid == request.auth.uid);
          allow list: if teacher();
          allow create, update: if teacher() || (
            hasPaperAccess(paperId) && paperEditable(paperId)
            && studentUid == request.auth.uid
            && request.resource.data.keys().hasOnly(['dataUrl','updatedAt'])
            && request.resource.data.dataUrl is string
            && request.resource.data.dataUrl.size() <= 180000
            && request.resource.data.dataUrl.matches('^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$')
            && request.resource.data.updatedAt == request.time
          );
          allow delete: if teacher() || (
            hasPaperAccess(paperId) && paperEditable(paperId)
            && studentUid == request.auth.uid
          );
        }

        match /surveys/{surveyId} {
          allow get, list: if teacher() || hasPaperAccess(paperId);
          allow create, update, delete: if teacher();
          match /responses/{studentUid} {
            allow get: if teacher() || (hasPaperAccess(paperId) && studentUid == request.auth.uid);
            allow list: if teacher();
            allow create: if hasPaperAccess(paperId)
              && paperEditable(paperId)
              && studentUid == request.auth.uid
              && get(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/surveys/$(surveyId)).data.active == true
              && request.resource.data.keys().hasOnly(['choice','answeredAt'])
              && request.resource.data.choice is int
              && request.resource.data.choice >= 0
              && request.resource.data.choice < get(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/surveys/$(surveyId)).data.options.size()
              && request.resource.data.answeredAt == request.time;
            allow update, delete: if teacher();
          }
        }

        match /articles/{articleId} {
          allow get: if teacher() || (
            hasPaperAccess(paperId) && articleId == request.auth.uid
            && (resource == null || resource.data.authorUid == request.auth.uid)
          );
          allow list, delete: if teacher();
          allow create: if teacher() || (
            hasPaperAccess(paperId) && paperEditable(paperId)
            && articleId == request.auth.uid
            && request.resource.data.keys().hasOnly(['authorUid','title','subtitle','content','submitted','updatedAt'])
            && request.resource.data.authorUid == request.auth.uid
            && request.resource.data.title is string
            && request.resource.data.title.size() <= 200
            && request.resource.data.get('subtitle','') is string
            && request.resource.data.get('subtitle','').size() <= 250
            && request.resource.data.content is string
            && request.resource.data.content.size() <= 100000
            && request.resource.data.submitted is bool
            && request.resource.data.updatedAt == request.time
          );
          allow update: if teacher() || (
            hasPaperAccess(paperId) && paperEditable(paperId)
            && articleId == request.auth.uid
            && resource.data.authorUid == request.auth.uid
            && request.resource.data.authorUid == request.auth.uid
            && request.resource.data.diff(resource.data).affectedKeys()
              .hasOnly(['title','subtitle','content','submitted','updatedAt'])
            && request.resource.data.title is string
            && request.resource.data.title.size() <= 200
            && request.resource.data.get('subtitle','') is string
            && request.resource.data.get('subtitle','').size() <= 250
            && request.resource.data.content is string
            && request.resource.data.content.size() <= 100000
            && request.resource.data.submitted is bool
            && request.resource.data.updatedAt == request.time
          );
        }
      }

      match /{document=**} {
        allow read, write: if teacher();
      }
    }
    match /{document=**} { allow read, write: if false; }
  }
}`;
}

const scopes='openid email profile https://www.googleapis.com/auth/cloud-platform';
async function authorize(clientId:string, ownerSub:string):Promise<string> {
  if(!clientId || !ownerSub)throw Error('교사 로그인 정보가 없습니다.');
  const google=window.google?.accounts?.oauth2;
  if(!google?.initTokenClient)throw Error('Google 권한 승인 모듈이 준비되지 않았습니다.');
  const token=await new Promise<string>((resolve,reject)=>{
    google.initTokenClient({
      client_id:clientId, scope:scopes, prompt:'consent',
      callback:(v:{access_token?:string;error?:string})=>
        v.access_token&&!v.error?resolve(v.access_token):reject(Error('Google 프로젝트 관리 권한이 승인되지 않았습니다.')),
      error_callback:()=>reject(Error('Google 권한 승인 창이 종료되었습니다.'))
    }).requestAccessToken({prompt:'consent'});
  });
  const info=await api(token,'https://www.googleapis.com/oauth2/v3/userinfo');
  if(info.sub!==ownerSub)throw Error('프로젝트 설정 권한을 승인한 Google 계정이 교사 로그인 계정과 다릅니다.');
  return token;
}
async function api(token:string,url:string,method='GET',body?:unknown):Promise<any>{
  const response=await fetch(url,{
    method,
    headers:{Authorization:'Bearer '+token,...(body===undefined?{}:{'Content-Type':'application/json'})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),
  });
  if(response.status===404)return {notFound:true};
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(data.error?.message||data.message||'설정 요청 실패 (HTTP '+response.status+')');
  return data;
}
const pause=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
async function wait(token:string,name:string){
  for(let i=0;i<30;i++){
    const op=await api(token,'https://firestore.googleapis.com/v1/'+name.replace(/^\//,''));
    if(op.done){if(op.error)throw Error(op.error.message||'데이터베이스 준비 실패');return;}
    await pause(2000);
  }
  throw Error('Firestore 데이터베이스 생성 상태를 확인할 수 없습니다. 재시도 전 프로젝트를 확인하세요.');
}
async function service(token:string,projectId:string,serviceName:string){
  const operation=await api(token,`https://serviceusage.googleapis.com/v1/projects/${projectId}/services/${serviceName}:enable`,'POST',{});
  if(operation.name){
    for(let i=0;i<25;i++){
      const status=await api(token,'https://serviceusage.googleapis.com/v1/'+operation.name.replace(/^\//,''));
      if(status.done){
        if(status.error)throw Error(status.error.message||serviceName+' 활성화 실패');
        return;
      }
      await pause(1500);
    }
    throw Error(serviceName+' 활성화 결과를 확인하지 못했습니다. 재시도 전 프로젝트 상태를 확인해 주세요.');
  }
}
async function database(token:string,projectId:string,region:string){
  const endpoint=`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)`;
  const current=await api(token,endpoint);
  if(!current.notFound) {
    if(current.type!=='FIRESTORE_NATIVE')throw Error('기존 데이터베이스의 모드가 Firestore Native가 아닙니다.');
    return;
  }
  const operation=await api(token,`https://firestore.googleapis.com/v1/projects/${projectId}/databases?databaseId=(default)`,'POST',{
    type:'FIRESTORE_NATIVE',locationId:region
  });
  if(operation.name)await wait(token,operation.name);
}
async function ensureGoogleAuthProvider(token:string,projectId:string){
  const name=`projects/${projectId}/defaultSupportedIdpConfigs/google.com`;
  const url='https://identitytoolkit.googleapis.com/admin/v2/'+name;
  const current=await api(token,url);
  if(current.notFound){
    // Google provider creation requires an OAuth client ID AND a confidential
    // client secret. Never request, expose or persist that secret in a
    // GitHub Pages browser app.
    throw Error('Google 로그인 제공업체가 아직 설정되지 않았습니다. 웹앱은 OAuth 클라이언트 보안키를 받아 저장하지 않으므로 이 프로젝트의 인증 제공업체 설정은 별도 관리자 확인이 필요합니다.');
  }else if(!current.enabled){
    await api(token,url+'?updateMask=enabled','PATCH',{...current,enabled:true});
  }
}
/**
 * Anonymous sign-in supports students without Google accounts.
 * An OAuth-approved project owner may enable this sign-in method without
 * supplying or handling any confidential OAuth client secret.
 */
async function ensureAnonymousAuthProvider(token:string,projectId:string){
  const url='https://identitytoolkit.googleapis.com/admin/v2/projects/'+projectId+'/config';
  const config=await api(token,url);
  if(config.notFound)throw Error('Firebase Authentication 구성이 준비되지 않았습니다.');
  if(config.signIn?.anonymous?.enabled===true)return;
  await api(token,url+'?updateMask=signIn.anonymous.enabled','PATCH',{
    signIn:{anonymous:{enabled:true}}
  });
}
/**
 * Only a canonical deny-all ruleset can be replaced automatically.
 * A ruleset containing any custom match, method, or permission is rejected.
 */
export function isDefaultDenyRules(source:string):boolean{
  const compact=source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,'')
    .replace(/\s+/g,'');
  return /^(rules_version='2';)?servicecloud\.firestore\{match\/databases\/\{database\}\/documents\{match\/\{document=\*\*\}\{allowread,write:iffalse;\}\}\}$/.test(compact);
}
async function releaseRules(token:string,projectId:string,uid:string){
  const releaseName=`projects/${projectId}/releases/cloud.firestore`;
  const current=await api(token,'https://firebaserules.googleapis.com/v1/'+releaseName);
  if(!current.notFound){
    const ruleset=await api(token,'https://firebaserules.googleapis.com/v1/'+current.rulesetName);
    const oldContent=ruleset.source?.files?.find((f:any)=>f.name==='firestore.rules')?.content||'';
    // Only replace this teacher's own rules or a genuine Firestore deny-all default.
    if(!oldContent.includes('WEPRESS_OWNER_UID:'+uid) &&
       !isDefaultDenyRules(oldContent)){
      throw Error('기존 보안 규칙이 다른 형식입니다. 안전을 위해 자동 덮어쓰기를 중단했습니다.');
    }
    if(oldContent.includes('WEPRESS_OWNER_UID:')&&!oldContent.includes('WEPRESS_OWNER_UID:'+uid)){
      throw Error('이 프로젝트는 이미 다른 교사 소유로 설정되었습니다.');
    }
  }
  const compiled=await api(token,`https://firebaserules.googleapis.com/v1/projects/${projectId}/rulesets`,'POST',{
    source:{files:[{name:'firestore.rules',content:ownerPinnedRules(uid)}]}
  });
  if(!compiled.name)throw Error('보안 규칙 생성 결과가 올바르지 않습니다.');
  if(current.notFound){
    await api(token,`https://firebaserules.googleapis.com/v1/projects/${projectId}/releases`,'POST',{
      name:releaseName,rulesetName:compiled.name
    });
  }else{
    await api(token,'https://firebaserules.googleapis.com/v1/'+releaseName+'?updateMask=rulesetName','PATCH',{
      name:releaseName,rulesetName:compiled.name
    });
  }
}
export async function preparePersonalFirestore(args:{
  connection:FirebaseConnection;clientId:string;ownerSub:string;
  googleIdToken:string;email:string;region?:'asia-northeast3'|'asia-northeast1';
  onProgress?:(message:string)=>void;
}):Promise<{projectId:string;uid:string}>{
  const {connection,ownerSub}=args;
  if(connection.ownerSub!==ownerSub)throw Error('다른 Google 계정의 저장 공간은 설정할 수 없습니다.');
  const region=args.region||'asia-northeast3';
  const progress=(s:string)=>args.onProgress?.(s);
  progress('Google 프로젝트 관리 권한 요청');
  const token=await authorize(args.clientId,ownerSub);
  try{
    progress('Firestore 및 인증 서비스 준비');
    await service(token,connection.projectId,'firestore.googleapis.com');
    await service(token,connection.projectId,'identitytoolkit.googleapis.com');
    await service(token,connection.projectId,'firebaserules.googleapis.com');
    progress('개인 데이터베이스 준비');
    await database(token,connection.projectId,region);
    progress('교사 Google 로그인 활성화');
    await ensureGoogleAuthProvider(token,connection.projectId);
    progress('학생용 익명 인증 준비');
    await ensureAnonymousAuthProvider(token,connection.projectId);
    const ctx=await connectTeacherFirestore(connection,args.googleIdToken,args.email);
    progress('교사 본인에게만 접근을 허용하는 보안 규칙 적용');
    await releaseRules(token,connection.projectId,ctx.uid);
    progress('실제 쓰기·읽기 및 임시 데이터 삭제 확인');
    await verifyPersonalFirestoreWrites(ctx);
    progress('개인 저장 공간 초기화 완료');
    return {projectId:connection.projectId,uid:ctx.uid};
  }finally{
    // OAuth access token remains in memory only for this explicit operation.
  }
}
)
          && request.resource.data.fromSlot != request.resource.data.toSlot
          && request.resource.data.note is string
          && request.resource.data.note.size() <= 500
          && request.resource.data.updatedAt == request.time;
        allow delete: if teacher();
      }

      match /publicPapers/{paperId} {
        allow get: if teacher() || hasPaperAccess(paperId);
        allow list, write: if teacher();
      }

      match /newspapers/{paperId} {
        // A student must not read the whole teacher record: it contains
        // internal codes, private memos and class/editorial metadata.
        allow get, list, write: if teacher();

        match /articleImages/{studentUid} {
          allow get: if teacher() || (hasPaperAccess(paperId) && studentUid == request.auth.uid);
          allow list: if teacher();
          allow create, update: if teacher() || (
            hasPaperAccess(paperId) && paperEditable(paperId)
            && studentUid == request.auth.uid
            && request.resource.data.keys().hasOnly(['dataUrl','updatedAt'])
            && request.resource.data.dataUrl is string
            && request.resource.data.dataUrl.size() <= 180000
            && request.resource.data.dataUrl.matches('^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$')
            && request.resource.data.updatedAt == request.time
          );
          allow delete: if teacher() || (
            hasPaperAccess(paperId) && paperEditable(paperId)
            && studentUid == request.auth.uid
          );
        }

        match /surveys/{surveyId} {
          allow get, list: if teacher() || hasPaperAccess(paperId);
          allow create, update, delete: if teacher();
          match /responses/{studentUid} {
            allow get: if teacher() || (hasPaperAccess(paperId) && studentUid == request.auth.uid);
            allow list: if teacher();
            allow create: if hasPaperAccess(paperId)
              && paperEditable(paperId)
              && studentUid == request.auth.uid
              && get(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/surveys/$(surveyId)).data.active == true
              && request.resource.data.keys().hasOnly(['choice','answeredAt'])
              && request.resource.data.choice is int
              && request.resource.data.choice >= 0
              && request.resource.data.choice < get(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/surveys/$(surveyId)).data.options.size()
              && request.resource.data.answeredAt == request.time;
            allow update, delete: if teacher();
          }
        }

        match /articles/{articleId} {
          allow get: if teacher() || (
            hasPaperAccess(paperId) && articleId == request.auth.uid
            && (resource == null || resource.data.authorUid == request.auth.uid)
          );
          allow list, delete: if teacher();
          allow create: if teacher() || (
            hasPaperAccess(paperId) && paperEditable(paperId)
            && articleId == request.auth.uid
            && request.resource.data.keys().hasOnly(['authorUid','title','subtitle','content','submitted','updatedAt'])
            && request.resource.data.authorUid == request.auth.uid
            && request.resource.data.title is string
            && request.resource.data.title.size() <= 200
            && request.resource.data.get('subtitle','') is string
            && request.resource.data.get('subtitle','').size() <= 250
            && request.resource.data.content is string
            && request.resource.data.content.size() <= 100000
            && request.resource.data.submitted is bool
            && request.resource.data.updatedAt == request.time
          );
          allow update: if teacher() || (
            hasPaperAccess(paperId) && paperEditable(paperId)
            && articleId == request.auth.uid
            && resource.data.authorUid == request.auth.uid
            && request.resource.data.authorUid == request.auth.uid
            && request.resource.data.diff(resource.data).affectedKeys()
              .hasOnly(['title','subtitle','content','submitted','updatedAt'])
            && request.resource.data.title is string
            && request.resource.data.title.size() <= 200
            && request.resource.data.get('subtitle','') is string
            && request.resource.data.get('subtitle','').size() <= 250
            && request.resource.data.content is string
            && request.resource.data.content.size() <= 100000
            && request.resource.data.submitted is bool
            && request.resource.data.updatedAt == request.time
          );
        }
      }

      match /{document=**} {
        allow read, write: if teacher();
      }
    }
    match /{document=**} { allow read, write: if false; }
  }
}`;
}

const scopes='openid email profile https://www.googleapis.com/auth/cloud-platform';
async function authorize(clientId:string, ownerSub:string):Promise<string> {
  if(!clientId || !ownerSub)throw Error('교사 로그인 정보가 없습니다.');
  const google=window.google?.accounts?.oauth2;
  if(!google?.initTokenClient)throw Error('Google 권한 승인 모듈이 준비되지 않았습니다.');
  const token=await new Promise<string>((resolve,reject)=>{
    google.initTokenClient({
      client_id:clientId, scope:scopes, prompt:'consent',
      callback:(v:{access_token?:string;error?:string})=>
        v.access_token&&!v.error?resolve(v.access_token):reject(Error('Google 프로젝트 관리 권한이 승인되지 않았습니다.')),
      error_callback:()=>reject(Error('Google 권한 승인 창이 종료되었습니다.'))
    }).requestAccessToken({prompt:'consent'});
  });
  const info=await api(token,'https://www.googleapis.com/oauth2/v3/userinfo');
  if(info.sub!==ownerSub)throw Error('프로젝트 설정 권한을 승인한 Google 계정이 교사 로그인 계정과 다릅니다.');
  return token;
}
async function api(token:string,url:string,method='GET',body?:unknown):Promise<any>{
  const response=await fetch(url,{
    method,
    headers:{Authorization:'Bearer '+token,...(body===undefined?{}:{'Content-Type':'application/json'})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),
  });
  if(response.status===404)return {notFound:true};
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(data.error?.message||data.message||'설정 요청 실패 (HTTP '+response.status+')');
  return data;
}
const pause=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
async function wait(token:string,name:string){
  for(let i=0;i<30;i++){
    const op=await api(token,'https://firestore.googleapis.com/v1/'+name.replace(/^\//,''));
    if(op.done){if(op.error)throw Error(op.error.message||'데이터베이스 준비 실패');return;}
    await pause(2000);
  }
  throw Error('Firestore 데이터베이스 생성 상태를 확인할 수 없습니다. 재시도 전 프로젝트를 확인하세요.');
}
async function service(token:string,projectId:string,serviceName:string){
  const operation=await api(token,`https://serviceusage.googleapis.com/v1/projects/${projectId}/services/${serviceName}:enable`,'POST',{});
  if(operation.name){
    for(let i=0;i<25;i++){
      const status=await api(token,'https://serviceusage.googleapis.com/v1/'+operation.name.replace(/^\//,''));
      if(status.done){
        if(status.error)throw Error(status.error.message||serviceName+' 활성화 실패');
        return;
      }
      await pause(1500);
    }
    throw Error(serviceName+' 활성화 결과를 확인하지 못했습니다. 재시도 전 프로젝트 상태를 확인해 주세요.');
  }
}
async function database(token:string,projectId:string,region:string){
  const endpoint=`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)`;
  const current=await api(token,endpoint);
  if(!current.notFound) {
    if(current.type!=='FIRESTORE_NATIVE')throw Error('기존 데이터베이스의 모드가 Firestore Native가 아닙니다.');
    return;
  }
  const operation=await api(token,`https://firestore.googleapis.com/v1/projects/${projectId}/databases?databaseId=(default)`,'POST',{
    type:'FIRESTORE_NATIVE',locationId:region
  });
  if(operation.name)await wait(token,operation.name);
}
async function ensureGoogleAuthProvider(token:string,projectId:string){
  const name=`projects/${projectId}/defaultSupportedIdpConfigs/google.com`;
  const url='https://identitytoolkit.googleapis.com/admin/v2/'+name;
  const current=await api(token,url);
  if(current.notFound){
    // Google provider creation requires an OAuth client ID AND a confidential
    // client secret. Never request, expose or persist that secret in a
    // GitHub Pages browser app.
    throw Error('Google 로그인 제공업체가 아직 설정되지 않았습니다. 웹앱은 OAuth 클라이언트 보안키를 받아 저장하지 않으므로 이 프로젝트의 인증 제공업체 설정은 별도 관리자 확인이 필요합니다.');
  }else if(!current.enabled){
    await api(token,url+'?updateMask=enabled','PATCH',{...current,enabled:true});
  }
}
/**
 * Anonymous sign-in supports students without Google accounts.
 * An OAuth-approved project owner may enable this sign-in method without
 * supplying or handling any confidential OAuth client secret.
 */
async function ensureAnonymousAuthProvider(token:string,projectId:string){
  const url='https://identitytoolkit.googleapis.com/admin/v2/projects/'+projectId+'/config';
  const config=await api(token,url);
  if(config.notFound)throw Error('Firebase Authentication 구성이 준비되지 않았습니다.');
  if(config.signIn?.anonymous?.enabled===true)return;
  await api(token,url+'?updateMask=signIn.anonymous.enabled','PATCH',{
    signIn:{anonymous:{enabled:true}}
  });
}
/**
 * Only a canonical deny-all ruleset can be replaced automatically.
 * A ruleset containing any custom match, method, or permission is rejected.
 */
export function isDefaultDenyRules(source:string):boolean{
  const compact=source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,'')
    .replace(/\s+/g,'');
  return /^(rules_version='2';)?servicecloud\.firestore\{match\/databases\/\{database\}\/documents\{match\/\{document=\*\*\}\{allowread,write:iffalse;\}\}\}$/.test(compact);
}
async function releaseRules(token:string,projectId:string,uid:string){
  const releaseName=`projects/${projectId}/releases/cloud.firestore`;
  const current=await api(token,'https://firebaserules.googleapis.com/v1/'+releaseName);
  if(!current.notFound){
    const ruleset=await api(token,'https://firebaserules.googleapis.com/v1/'+current.rulesetName);
    const oldContent=ruleset.source?.files?.find((f:any)=>f.name==='firestore.rules')?.content||'';
    // Only replace this teacher's own rules or a genuine Firestore deny-all default.
    if(!oldContent.includes('WEPRESS_OWNER_UID:'+uid) &&
       !isDefaultDenyRules(oldContent)){
      throw Error('기존 보안 규칙이 다른 형식입니다. 안전을 위해 자동 덮어쓰기를 중단했습니다.');
    }
    if(oldContent.includes('WEPRESS_OWNER_UID:')&&!oldContent.includes('WEPRESS_OWNER_UID:'+uid)){
      throw Error('이 프로젝트는 이미 다른 교사 소유로 설정되었습니다.');
    }
  }
  const compiled=await api(token,`https://firebaserules.googleapis.com/v1/projects/${projectId}/rulesets`,'POST',{
    source:{files:[{name:'firestore.rules',content:ownerPinnedRules(uid)}]}
  });
  if(!compiled.name)throw Error('보안 규칙 생성 결과가 올바르지 않습니다.');
  if(current.notFound){
    await api(token,`https://firebaserules.googleapis.com/v1/projects/${projectId}/releases`,'POST',{
      name:releaseName,rulesetName:compiled.name
    });
  }else{
    await api(token,'https://firebaserules.googleapis.com/v1/'+releaseName+'?updateMask=rulesetName','PATCH',{
      name:releaseName,rulesetName:compiled.name
    });
  }
}
export async function preparePersonalFirestore(args:{
  connection:FirebaseConnection;clientId:string;ownerSub:string;
  googleIdToken:string;email:string;region?:'asia-northeast3'|'asia-northeast1';
  onProgress?:(message:string)=>void;
}):Promise<{projectId:string;uid:string}>{
  const {connection,ownerSub}=args;
  if(connection.ownerSub!==ownerSub)throw Error('다른 Google 계정의 저장 공간은 설정할 수 없습니다.');
  const region=args.region||'asia-northeast3';
  const progress=(s:string)=>args.onProgress?.(s);
  progress('Google 프로젝트 관리 권한 요청');
  const token=await authorize(args.clientId,ownerSub);
  try{
    progress('Firestore 및 인증 서비스 준비');
    await service(token,connection.projectId,'firestore.googleapis.com');
    await service(token,connection.projectId,'identitytoolkit.googleapis.com');
    await service(token,connection.projectId,'firebaserules.googleapis.com');
    progress('개인 데이터베이스 준비');
    await database(token,connection.projectId,region);
    progress('교사 Google 로그인 활성화');
    await ensureGoogleAuthProvider(token,connection.projectId);
    progress('학생용 익명 인증 준비');
    await ensureAnonymousAuthProvider(token,connection.projectId);
    const ctx=await connectTeacherFirestore(connection,args.googleIdToken,args.email);
    progress('교사 본인에게만 접근을 허용하는 보안 규칙 적용');
    await releaseRules(token,connection.projectId,ctx.uid);
    progress('실제 쓰기·읽기 및 임시 데이터 삭제 확인');
    await verifyPersonalFirestoreWrites(ctx);
    progress('개인 저장 공간 초기화 완료');
    return {projectId:connection.projectId,uid:ctx.uid};
  }finally{
    // OAuth access token remains in memory only for this explicit operation.
  }
}

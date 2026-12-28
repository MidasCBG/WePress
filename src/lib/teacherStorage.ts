import {firebaseConnectionKey,getFirebaseConnection,type FirebaseConnection} from './firebaseProvisioning';

export const storageText={
  checking:'수업용 Firebase 연결을 확인하고 있습니다.',
  connected:'수업용 Firebase 연결됨',
  invalid:'이전에 사용한 수업용 Firebase를 열 수 없습니다. 프로젝트가 삭제되었거나 연결 정보가 바뀌었을 수 있습니다.',
  offline:'인터넷 연결을 확인한 뒤 다시 시도하세요. Firebase를 새로 만들 필요는 없습니다.',
  denied:'수업용 Firebase를 열 권한이 없습니다. Google 계정과 로그인 설정, 보안 규칙을 확인하세요.',
  login:'Firebase를 만든 Google 계정으로 다시 로그인하세요.',
  unknown:'Firebase 연결을 확인하지 못했습니다. 잠시 후 다시 시도하세요.'
};
export type StorageHealth=keyof typeof storageText;
export function storageFailure(error:unknown):StorageHealth{
  const e=error as {code?:string;message?:string};
  const text=String(e?.code||'')+' '+String(e?.message||error);
  if(/invalid-api-key|api[-_ ]key[-_ ](not[-_ ]valid|invalid|expired)|project[-_ ]not[-_ ]found|auth\/app-not-authorized/i.test(text))return 'invalid';
  if(/network-request-failed|failed to fetch|unavailable|offline|deadline-exceeded|networkerror/i.test(text))return 'offline';
  if(/unauthenticated|invalid-credential|user-token-expired|invalid-idp-response|교사 Google 로그인|다른 Google 계정|계정이 .*일치하지/i.test(text))return 'login';
  if(/permission[-_ ]denied|insufficient permissions|operation-not-allowed|access_denied/i.test(text))return 'denied';
  return 'unknown';
}
export function storageErrorMessage(e:unknown){
  const kind=storageFailure(e);
  if(kind!=='unknown')return storageText[kind];
  const message=e instanceof Error?e.message:'';
  return /[가-힣]/.test(message)?message.replace(/^[A-Z_]+: */,'').split(/원본 오류:|세부 오류:|Firebase: Error/)[0].trim()||storageText.unknown:storageText.unknown;
}
export function sameLink(a:FirebaseConnection|null,b:FirebaseConnection|null){
  return a===b||!!(a&&b&&a.ownerSub===b.ownerSub&&a.projectId===b.projectId&&a.apiKey===b.apiKey&&
    a.appId===b.appId&&a.authDomain===b.authDomain&&a.createdAt===b.createdAt&&a.status===b.status);
}
export function linkKeys(owner:string,project:string,version:number){
  const suffix=owner+':'+project;
  return {backup:'wepress:firebase-drive-backed-up:'+suffix,security:'wepress:firebase-security-v4:'+suffix,
    rules:'wepress:personal-rules-checked:v'+version+':'+suffix};
}
export function readFlag(key:string,expected='verified'){
  try{return localStorage.getItem(key)===expected;}catch{return false;}
}
// Forget only the link shown to this teacher. No cloud, local draft or session deletion.
export function forgetLink(owner:string,current:FirebaseConnection,version:number){
  if(owner!==current.ownerSub||!sameLink(current,getFirebaseConnection(owner)))
    throw Error('Firebase 연결이 다른 창에서 변경됐습니다. 새로고침한 뒤 다시 확인하세요.');
  try{
    for(const key of Object.values(linkKeys(owner,current.projectId,version)))localStorage.removeItem(key);
    localStorage.removeItem(firebaseConnectionKey(owner));
  }catch{throw Error('이 브라우저에서 연결 정보를 지울 수 없습니다. 사이트의 저장 권한을 확인하세요.');}
}

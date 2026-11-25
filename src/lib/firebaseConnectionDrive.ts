/**
 * Optional per-teacher Firebase config synchronization.
 * Google Drive appDataFolder is private to the user's Google account and this app.
 * Never upload Google access tokens, Cloud admin credentials, student data, or secrets.
 *
 * This is connection metadata only, not proof of Firebase ownership and not
 * a substitute for Firestore Security Rules.
 */
import {FirebaseConnection,saveFirebaseConnection} from './firebaseProvisioning';

const FILE_NAME='wepress-firebase-connection-v1.json';
const SCOPES='openid email profile https://www.googleapis.com/auth/drive.appdata';

function obtainDriveToken(clientId:string):Promise<string>{
  return new Promise((resolve,reject)=>{
    if(!window.google?.accounts?.oauth2?.initTokenClient){
      reject(Error('Google 연결 모듈이 준비되지 않았습니다. 새로고침 후 시도하세요.'));
      return;
    }
    const client=window.google.accounts.oauth2.initTokenClient({
      client_id:clientId,
      scope:SCOPES,
      callback:(response:{access_token?:string;error?:string})=>{
        if(response?.error || !response?.access_token)
          reject(Error('개인 Google Drive 설정 보관 권한이 승인되지 않았습니다.'));
        else resolve(response.access_token);
      },
      error_callback:()=>reject(Error('Google Drive 권한 확인 창이 취소되었습니다.'))
    });
    client.requestAccessToken({prompt:'consent'});
  });
}
async function driveApi(token:string,url:string,init:RequestInit={}):Promise<any>{
  const response=await fetch(url,{...init,headers:{
    'Authorization':'Bearer '+token,
    ...(init.headers||{})
  }});
  if(!response.ok){
    const error=await response.json().catch(()=>({}));
    throw Error(error.error?.message||'Google Drive API 오류 ('+response.status+')');
  }
  if(response.status===204)return {};
  return response.json();
}
async function authenticateDriveOwner(token:string,expectedSub:string){
  const info=await driveApi(token,'https://www.googleapis.com/oauth2/v3/userinfo');
  if(!info.sub || info.sub!==expectedSub)
    throw Error('Drive에서 선택한 Google 계정이 WePress 교사 로그인 계정과 다릅니다. 같은 계정을 선택해 주세요.');
}
async function existingFileId(token:string):Promise<string|null>{
  const q=encodeURIComponent("name = '"+FILE_NAME+"' and trashed = false");
  const response=await driveApi(token,
    'https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q='+q+'&fields=files(id,name)&pageSize=10');
  return response.files?.[0]?.id||null;
}
export async function storeConnectionInDrive(clientId:string,connection:FirebaseConnection):Promise<void>{
  if(!connection.ownerSub || !connection.projectId || !connection.appId || !connection.apiKey)
    throw Error('저장할 Firebase 연결 정보가 올바르지 않습니다.');
  const token=await obtainDriveToken(clientId);
  await authenticateDriveOwner(token,connection.ownerSub);
  const payload=JSON.stringify({format:FILE_NAME,connection:{
    ...connection
  },savedAt:new Date().toISOString()});
  const fileId=await existingFileId(token);
  if(fileId){
    await driveApi(token,'https://www.googleapis.com/upload/drive/v3/files/'+encodeURIComponent(fileId)+'?uploadType=media',{
      method:'PATCH',headers:{'Content-Type':'application/json; charset=utf-8'},body:payload
    });
    return;
  }
  const boundary='wepress-config-'+Date.now();
  const metadata=JSON.stringify({name:FILE_NAME,mimeType:'application/json',parents:['appDataFolder']});
  const body='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+metadata+
    '\r\n--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+payload+
    '\r\n--'+boundary+'--';
  await driveApi(token,'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',{
    method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body
  });
}
export async function restoreConnectionFromDrive(clientId:string,ownerSub:string):Promise<FirebaseConnection|null>{
  if(!ownerSub)throw Error('교사 Google 로그인 정보가 없습니다.');
  const token=await obtainDriveToken(clientId);
  await authenticateDriveOwner(token,ownerSub);
  const id=await existingFileId(token);
  if(!id)return null;
  const data=await driveApi(token,'https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(id)+'?alt=media');
  const item=data?.connection;
  if(data?.format!==FILE_NAME || !item || item.ownerSub!==ownerSub ||
     typeof item.projectId!=='string'||typeof item.appId!=='string'||typeof item.apiKey!=='string')
    throw Error('Google Drive에 보관된 Firebase 연결 정보를 확인할 수 없습니다.');
  const connection:FirebaseConnection={...item,status:item.status==='READY'?'READY':'SETUP_REQUIRED'};
  if(!saveFirebaseConnection(connection))
    throw Error('연결 정보를 받았지만 현재 브라우저에 저장하지 못했습니다.');
  return connection;
}

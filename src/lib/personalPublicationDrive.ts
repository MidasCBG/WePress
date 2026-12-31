/**
 * Teacher-initiated WePress Drive archive for the active personal-Firebase editor.
 * The OAuth client ID is public; OAuth access tokens are never persisted.
 * drive.file can only manage files created/opened by this application.
 */
import {requestDriveToken} from './wepressStorage';
import type {EditorialSnapshot} from './personalEditorial';
import type {NewspaperDesign} from './personalDesign';
import type {NewspaperSlot} from './personalSlots';

const DRIVE='https://www.googleapis.com/drive/v3/files';
const UPLOAD='https://www.googleapis.com/upload/drive/v3/files';
export const PERSONAL_ARCHIVE_FORMAT='wepress-personal-editorial-v1';
const MAX_JSON_SIZE=15_000_000;

export type EditorialDriveBackup={
  format:typeof PERSONAL_ARCHIVE_FORMAT;
  createdAt:string;
  ownerSub:string;
  projectId:string;
  schoolId:string;
  paperId:string;
  title:string;
  snapshot:EditorialSnapshot;
  attachments:{
    photos:Record<string,string>;
    charts:Record<string,unknown>;
    imagePositions:Record<string,unknown>;
  };
};
export type DriveArchiveFile={
  id:string;name:string;createdTime?:string;mimeType?:string;
  appProperties?:Record<string,string>;webViewLink?:string;
};

const safeName=(name:string)=>String(name||'신문').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,65);
const validId=(value:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(value);

async function request(url:string,token:string,options:RequestInit={}):Promise<Response>{
  const response=await fetch(url,{
    ...options,
    headers:{Authorization:'Bearer '+token,...options.headers},
  });
  if(!response.ok){
    const body=await response.json().catch(()=>null);
    throw Error(body?.error?.message||'구글 드라이브 요청 실패 (HTTP '+response.status+')');
  }
  return response;
}
export async function authorizePersonalArchive(expectedOwnerSub:string):Promise<string>{
  const token=await requestDriveToken();
  const info=await (await request('https://www.googleapis.com/oauth2/v3/userinfo',token)).json();
  if(info.sub!==expectedOwnerSub)
    throw Error('구글 드라이브에서 선택한 Google 계정이 교사 로그인 계정과 다릅니다. 같은 계정을 선택해 주세요.');
  return token;
}
export function createEditorialDriveBackup(args:{
  ownerSub:string;projectId:string;schoolId:string;paperId:string;title:string;
  snapshot:EditorialSnapshot;photos:Record<string,string>;
  charts:Record<string,unknown>;imagePositions:Record<string,unknown>;
}):EditorialDriveBackup{
  if(!validId(args.paperId)||!args.ownerSub||!args.projectId||!args.schoolId)
    throw Error('신문사의 저장 정보가 올바르지 않습니다.');
  if(args.snapshot.paperId!==args.paperId)
    throw Error('현재 신문사와 편집 정보가 일치하지 않습니다.');
  const backup:EditorialDriveBackup={
    format:PERSONAL_ARCHIVE_FORMAT,createdAt:new Date().toISOString(),
    ownerSub:args.ownerSub,projectId:args.projectId,schoolId:args.schoolId,
    paperId:args.paperId,title:args.title,snapshot:args.snapshot,
    attachments:{photos:args.photos,charts:args.charts,imagePositions:args.imagePositions}
  };
  if(new Blob([JSON.stringify(backup)]).size>MAX_JSON_SIZE)
    throw Error('구글 드라이브 편집본 용량이 15MB를 초과합니다. 이미지 첨부 용량을 줄인 뒤 다시 시도해 주세요.');
  return backup;
}
export function validateEditorialDriveBackup(value:unknown,identity:{
  ownerSub:string;projectId:string;schoolId:string;paperId:string;
}):EditorialDriveBackup{
  if(!value||typeof value!=='object')throw Error('WePress 편집본 형식이 아닙니다.');
  const v=value as Partial<EditorialDriveBackup>;
  if(v.format!==PERSONAL_ARCHIVE_FORMAT||!v.snapshot||!Array.isArray(v.snapshot.items)||
     !Array.isArray(v.snapshot.slots)||!v.snapshot.design||
     !Array.isArray(v.snapshot.articles)||!v.attachments)
    throw Error('WePress 개인 신문사 편집본이 아니거나 형식이 올바르지 않습니다.');
  if(v.ownerSub!==identity.ownerSub||v.projectId!==identity.projectId||
    v.schoolId!==identity.schoolId||v.paperId!==identity.paperId||
    v.snapshot.paperId!==identity.paperId)
    throw Error('다른 교사·Firebase 프로젝트·학교·신문사의 편집본은 현재 신문사에 적용할 수 없습니다.');
  if(!validId(v.paperId)||v.snapshot.items.length>60||v.snapshot.slots.length>60)
    throw Error('신문사 편집본의 지면 정보가 올바르지 않습니다.');
  if(new Blob([JSON.stringify(value)]).size>MAX_JSON_SIZE)
    throw Error('편집본 파일 크기가 허용 범위를 초과했습니다.');
  return v as EditorialDriveBackup;
}
async function upload(token:string,metadata:Record<string,unknown>,blob:Blob):Promise<DriveArchiveFile>{
  const fields='id,name,createdTime,mimeType,webViewLink,appProperties';
  if(blob.size>5_000_000){
    // Drive recommends resumable uploads for files larger than 5MB. A3 300dpi
    // publication images can exceed multipart limits; never silently downscale.
    const start=await request(UPLOAD+'?uploadType=resumable&fields='+fields,token,{
      method:'POST',
      headers:{'Content-Type':'application/json; charset=UTF-8',
        'X-Upload-Content-Type':blob.type||'application/octet-stream',
        'X-Upload-Content-Length':String(blob.size)},
      body:JSON.stringify(metadata)
    });
    const location=start.headers.get('Location');
    if(!location)throw Error('구글 드라이브 이어 올리기 주소를 받지 못했습니다.');
    const endpoint=new URL(location);
    if(endpoint.protocol!=='https:'||
       !(endpoint.hostname==='www.googleapis.com'||endpoint.hostname.endsWith('.googleapis.com')))
      throw Error('구글 드라이브 업로드 주소가 올바르지 않습니다.');
    const final=await request(endpoint.toString(),token,{
      method:'PUT',headers:{'Content-Type':blob.type||'application/octet-stream'},
      body:blob
    });
    return await final.json() as DriveArchiveFile;
  }
  const boundary='wepress'+crypto.randomUUID().replace(/-/g,'');
  const prefix=new TextEncoder().encode('--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+
    JSON.stringify(metadata)+'\r\n--'+boundary+'\r\nContent-Type: '+(blob.type||'application/octet-stream')+'\r\n\r\n');
  const suffix=new TextEncoder().encode('\r\n--'+boundary+'--\r\n');
  const body=new Blob([prefix,blob,suffix],{type:'multipart/related; boundary='+boundary});
  return (await (await request(UPLOAD+'?uploadType=multipart&fields='+fields,token,{
    method:'POST',headers:{'Content-Type':body.type},body})).json()) as DriveArchiveFile;
}
function properties(backup:EditorialDriveBackup,type:'editable'|'image'){
  return {wepressArchive:'v1',wepressType:type,wepressPaperId:backup.paperId,
    wepressProject:backup.projectId,wepressOwner:backup.ownerSub};
}
export async function saveEditorialBackupToDrive(token:string,backup:EditorialDriveBackup){
  return upload(token,{name:'WePress_'+safeName(backup.title)+'_편집본_'+backup.createdAt.slice(0,10)+'.json',
    mimeType:'application/json',appProperties:properties(backup,'editable')},
    new Blob([JSON.stringify(backup)],{type:'application/json'}));
}
export async function savePublishedImageToDrive(token:string,backup:EditorialDriveBackup,image:Blob,paperSize:'A4'|'A3',page=1){
  if(backup.snapshot.status!=='PUBLISHED')throw Error('최종 발간된 지면만 구글 드라이브에 발간본으로 저장할 수 있습니다.');
  if(image.type!=='image/png')throw Error('발간본 이미지는 PNG 형식이어야 합니다.');
  if(!Number.isInteger(page)||page<1||page>3)throw Error('지면 번호는 1~3입니다.');
  return upload(token,{name:'WePress_'+safeName(backup.title)+'_발간본_'+paperSize+'_'+page+'면_'+backup.createdAt.slice(0,10)+'.png',
    mimeType:'image/png',appProperties:{...properties(backup,'image'),wepressSize:paperSize,wepressPage:String(page)}},image);
}
export async function listPersonalDriveArchives(token:string,identity:{
  ownerSub:string;projectId:string;paperId:string;
}):Promise<DriveArchiveFile[]>{
  if(!validId(identity.paperId))throw Error('신문사 정보가 올바르지 않습니다.');
  const q="trashed = false and appProperties has { key='wepressArchive' and value='v1' }";
  let pageToken='',pages=0;
  const found:DriveArchiveFile[]=[];
  do{
    const params=new URLSearchParams({q,fields:'nextPageToken,files(id,name,createdTime,mimeType,webViewLink,appProperties)',pageSize:'100'});
    if(pageToken)params.set('pageToken',pageToken);
    const result=await (await request(DRIVE+'?'+params,token)).json();
    for(const file of result.files||[]){
      if(file.appProperties?.wepressPaperId===identity.paperId &&
         file.appProperties?.wepressProject===identity.projectId &&
         file.appProperties?.wepressOwner===identity.ownerSub)found.push(file);
    }
    pageToken=String(result.nextPageToken||'');
  }while(pageToken&&++pages<10);
  return found.sort((a,b)=>String(b.createdTime||'').localeCompare(String(a.createdTime||'')));
}
export async function loadPersonalEditorialBackup(token:string,fileId:string,identity:{
  ownerSub:string;projectId:string;schoolId:string;paperId:string;
}):Promise<EditorialDriveBackup>{
  if(!validId(fileId))throw Error('구글 드라이브 파일 정보가 올바르지 않습니다.');
  const blob=await (await request(DRIVE+'/'+encodeURIComponent(fileId)+'?alt=media',token)).blob();
  if(blob.size>MAX_JSON_SIZE)throw Error('편집본 파일 크기가 허용 범위를 초과했습니다.');
  const content=JSON.parse(await blob.text());
  return validateEditorialDriveBackup(content,identity);
}
export async function downloadPersonalDriveFile(token:string,fileId:string,name:string){
  if(!validId(fileId))throw Error('구글 드라이브 파일 정보가 올바르지 않습니다.');
  const file=await (await request(DRIVE+'/'+encodeURIComponent(fileId)+'?alt=media',token)).blob();
  const url=URL.createObjectURL(file);
  const a=document.createElement('a');a.href=url;a.download=safeName(name.replace(/\.(png|json)$/i,''))+
    (name.toLowerCase().endsWith('.png')?'.png':'.json');
  document.body.appendChild(a);a.click();a.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),1500);
}

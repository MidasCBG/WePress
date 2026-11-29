/** Classroom continuity helpers. Browser drafts are private to this browser
 * profile and are NEVER a substitute for Firestore authorization.
 * A teacher must explicitly approve restoration before a draft affects pages.
 */
import type {NewspaperSlot} from './personalSlots';
import type {NewspaperDesign} from './personalDesign';

export const TEACHER_DRAFT_FORMAT='wepress-teacher-layout-v1';
export const TEACHER_DRAFT_TTL_MS=7*24*60*60*1000;
export const TEACHER_DRAFT_MAX_CHARS=250_000;

export type TeacherDraftIdentity={ownerSub:string;projectId:string;paperId:string};
export type TeacherLayoutDraft=TeacherDraftIdentity&{
  format:typeof TEACHER_DRAFT_FORMAT;savedAt:number;baseVersion:number;
  slots:NewspaperSlot[];design:NewspaperDesign;
};
export type TeacherDraftResult={
  draft:TeacherLayoutDraft|null;reason:'missing'|'invalid'|'outdated'|'ok';
};
function validId(v:unknown):v is string{
  return typeof v==='string'&&v.length>=1&&v.length<=150&&/^[A-Za-z0-9:_-]+$/.test(v);
}
export function teacherDraftKey(id:TeacherDraftIdentity):string{
  if(!validId(id.ownerSub)||!validId(id.projectId)||!validId(id.paperId))
    throw Error('교사 지면 작업본의 프로젝트·사용자 정보를 확인해 주세요.');
  return 'wepress:teacher-layout:v1:'+
    [id.ownerSub,id.projectId,id.paperId].map(encodeURIComponent).join(':');
}
export function parseTeacherLayoutDraft(
  raw:string|null,id:TeacherDraftIdentity,latestVersion:number,now=Date.now()
):TeacherDraftResult{
  if(!raw)return {draft:null,reason:'missing'};
  if(raw.length>TEACHER_DRAFT_MAX_CHARS)return {draft:null,reason:'invalid'};
  try{
    const parsed=JSON.parse(raw) as TeacherLayoutDraft;
    if(!parsed||typeof parsed!=='object'||parsed.format!==TEACHER_DRAFT_FORMAT||
      !validId(parsed.ownerSub)||!validId(parsed.projectId)||!validId(parsed.paperId)||
      parsed.ownerSub!==id.ownerSub||parsed.projectId!==id.projectId||parsed.paperId!==id.paperId||
      !Number.isInteger(parsed.savedAt)||parsed.savedAt>now+60_000||
      parsed.savedAt<now-TEACHER_DRAFT_TTL_MS||
      !Number.isInteger(parsed.baseVersion)||parsed.baseVersion<1||
      !Array.isArray(parsed.slots)||parsed.slots.length<1||parsed.slots.length>36||
      !parsed.design||typeof parsed.design!=='object'||Array.isArray(parsed.design))
      return {draft:null,reason:'invalid'};
    if(parsed.baseVersion!==latestVersion)return {draft:parsed,reason:'outdated'};
    return {draft:parsed,reason:'ok'};
  }catch{return {draft:null,reason:'invalid'};}
}
export function readTeacherLayoutDraft(
  id:TeacherDraftIdentity,latestVersion:number
):TeacherDraftResult{
  try{return parseTeacherLayoutDraft(localStorage.getItem(teacherDraftKey(id)),id,latestVersion);}
  catch{return {draft:null,reason:'missing'};}
}
export function writeTeacherLayoutDraft(
  id:TeacherDraftIdentity,version:number,slots:NewspaperSlot[],design:NewspaperDesign
):boolean{
  try{
    if(!Number.isInteger(version)||version<1||slots.length<1||slots.length>36)return false;
    const raw=JSON.stringify({format:TEACHER_DRAFT_FORMAT,...id,
      savedAt:Date.now(),baseVersion:version,slots,design});
    if(raw.length>TEACHER_DRAFT_MAX_CHARS)return false;
    localStorage.setItem(teacherDraftKey(id),raw);
    return true;
  }catch{return false;}
}
export function clearTeacherLayoutDraft(id:TeacherDraftIdentity):void{
  try{localStorage.removeItem(teacherDraftKey(id));}catch{/* blocked storage */}
}
export function teacherDraftFilename(id:TeacherDraftIdentity,stamp=Date.now()):string{
  teacherDraftKey(id);
  return 'WePress-지면작업본-'+id.paperId+'-'+new Date(stamp).toISOString().slice(0,10)+'.json';
}
/** This is a hint, not server authorization. Never treat offline as revoked. */
export function classroomConnectionProblem(online:boolean,errorCode?:string):'offline'|'permission'|'network'|'none'{
  if(!online)return 'offline';
  if(errorCode==='permission-denied'||errorCode==='unauthenticated')return 'permission';
  if(errorCode)return 'network';
  return 'none';
}

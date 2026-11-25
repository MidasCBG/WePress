/**
 * Browser-only recovery for a student editor's unsaved newspaper layout.
 * No Firestore write is made when the draft changes.
 */
import type {NewspaperSlot} from './personalSlots';
import type {NewspaperDesign} from './personalDesign';

export const EDITOR_DRAFT_FORMAT='wepress-editor-draft-v1';
export const EDITOR_DRAFT_MAX_CHARS=100_000;
export const EDITOR_DRAFT_LIFETIME_MS=7*24*60*60*1000;

export type EditorDraftIdentity={
  projectId:string;teacherUid:string;paperId:string;editorUid:string;
};
export type EditorDraft=EditorDraftIdentity&{
  format:typeof EDITOR_DRAFT_FORMAT;
  savedAt:number;baseVersion:number;committedRevision:number;
  slots:NewspaperSlot[];design:NewspaperDesign;
};
export type EditorDraftResult={
  draft:EditorDraft|null;
  reason:'ok'|'missing'|'invalid'|'outdated';
};
const idValid=(value:string)=>/^[A-Za-z0-9:_-]{1,150}$/.test(value);
export function editorDraftKey(identity:EditorDraftIdentity):string{
  for(const value of Object.values(identity)){
    if(typeof value!=='string'||!idValid(value))throw Error('신문 작업본 식별자가 올바르지 않습니다.');
  }
  return 'wepress:editor-draft:v1:'+
    [identity.projectId,identity.teacherUid,identity.paperId,identity.editorUid]
      .map(encodeURIComponent).join(':');
}
export function parseEditorDraft(
  raw:string|null,identity:EditorDraftIdentity,
  baseVersion:number,committedRevision:number,now=Date.now()
):EditorDraftResult{
  if(!raw)return {draft:null,reason:'missing'};
  if(raw.length>EDITOR_DRAFT_MAX_CHARS)return {draft:null,reason:'invalid'};
  try{
    const data=JSON.parse(raw) as EditorDraft;
    if(!data||data.format!==EDITOR_DRAFT_FORMAT||
      Object.keys(identity).some(key=>data[key as keyof EditorDraft]!==identity[key as keyof EditorDraftIdentity])||
      !Number.isInteger(data.savedAt)||data.savedAt>now+60_000||
      now-data.savedAt>EDITOR_DRAFT_LIFETIME_MS||
      !Array.isArray(data.slots)||data.slots.length===0||data.slots.length>12||
      !data.design||typeof data.design!=='object')return {draft:null,reason:'invalid'};
    if(data.baseVersion!==baseVersion||data.committedRevision!==committedRevision)
      return {draft:null,reason:'outdated'};
    return {draft:data,reason:'ok'};
  }catch{return {draft:null,reason:'invalid'};}
}
export function readEditorDraft(
  identity:EditorDraftIdentity,baseVersion:number,committedRevision:number
):EditorDraftResult{
  try{
    return parseEditorDraft(localStorage.getItem(editorDraftKey(identity)),
      identity,baseVersion,committedRevision);
  }catch{return {draft:null,reason:'missing'};}
}
export function writeEditorDraft(
  identity:EditorDraftIdentity,baseVersion:number,committedRevision:number,
  slots:NewspaperSlot[],design:NewspaperDesign
):boolean{
  try{
    const value:EditorDraft={format:EDITOR_DRAFT_FORMAT,...identity,
      savedAt:Date.now(),baseVersion,committedRevision,slots,design};
    const serialized=JSON.stringify(value);
    if(serialized.length>EDITOR_DRAFT_MAX_CHARS)return false;
    localStorage.setItem(editorDraftKey(identity),serialized);
    return true;
  }catch{return false;}
}
export function clearEditorDraft(identity:EditorDraftIdentity){
  try{localStorage.removeItem(editorDraftKey(identity));}catch{/* storage blocked */}
}

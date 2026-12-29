import {applyTypoPatches} from './editorProofs';
/**
 * Self-governed newspaper editor election and low-frequency committed design.
 * The editor saves a page copy with corrections. Original submissions and teacher-owned
 * publication/review records remain completely separate.
 */
import {
  doc,runTransaction,serverTimestamp,Timestamp,deleteField,
} from 'firebase/firestore';
import type {StudentPersonalContext} from './personalStudent';
import {type NewspaperSlot,validateSlots,slotArticles} from './personalSlots';
import {type NewspaperDesign,validateDesign,defaultDesign} from './personalDesign';
import type {SharedPreview} from './personalSharedPreview';

export type EditorAssignment={editorUid:string;editingUntil?:Timestamp;updatedAt?:unknown};
export const EDITOR_SESSION_MINUTES=20;
export const EDITOR_IDLE_TIMESTAMP=Timestamp.fromMillis(0);
export function editingIsActive(assignment:EditorAssignment|null,now=Date.now()):boolean{
  return !!assignment?.editingUntil&&assignment.editingUntil.toMillis()>now;
}
export type EditorCommittedDesign={
  stories?:SharedPreview['articles'];editorUid:string;baseVersion:number;revision:number;
  slots:NewspaperSlot[];design:NewspaperDesign;updatedAt?:unknown;
};
const identifier=(v:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(v);
const assignmentPath=(uid:string,paperId:string)=>['teachers',uid,'editorAssignments',paperId] as const;
const designPath=(uid:string,paperId:string)=>['teachers',uid,'editorViews',paperId] as const;

export function cleanCommittedDesign(
  base:SharedPreview,slots:NewspaperSlot[],design:NewspaperDesign
):{slots:NewspaperSlot[];design:NewspaperDesign}{
  // When the teacher hasn't fixed regions yet, the editor's first valid
  // saved layout becomes the baseline without replacing teacher-owned data.
  const initialSlots=base.slots?.length?base.slots:slots;
  if(slots.length<initialSlots.length)
    throw Error('기존 기사 영역은 삭제할 수 없습니다.');
  if(slots.length>36)throw Error('신문은 최대 3면, 36개 기사 영역까지 지원합니다.');
  for(const original of initialSlots){
    if(!slots.some(slot=>slot.slotId===original.slotId))
      throw Error('기존 기사 영역을 삭제할 수 없습니다.');
  }
  for(const added of slots.filter(slot=>!initialSlots.some(old=>old.slotId===slot.slotId))){
    if((added.page||1)<2)throw Error('새 기사 영역은 다음 지면에 추가해 주세요.');
  }
  const allowed=new Set(base.articles.map(a=>a.id));
  const validated=validateSlots(slots,allowed);
  for(const target of validated){
    const original=initialSlots.find(s=>s.slotId===target.slotId);
    if(!original && (target.page||1)===1)throw Error('추가 지면 번호를 확인해 주세요.');
    if(target.reservedArticleId && target.reservedArticleId!==target.articleId)
      throw Error('원고 수정 요청으로 비워 둔 영역은 편집장이 사용할 수 없습니다.');
  }
  for(const [id,patches] of Object.entries(design.proofs||{})){
    const original=base.articles.find(article=>article.id===id);
    if(!original)throw Error('수정할 기사 원고를 찾을 수 없습니다.');
    applyTypoPatches(original.content,patches);
  }
  return {
    slots:validated.map(s=>({
      ...s,reservedArticleId:null,
    })),
    design:validateDesign({
      ...design,edits:Object.fromEntries(Object.entries(design.edits||{}).filter(([id])=>allowed.has(id))),
      fonts:Object.fromEntries(Object.entries(design.fonts)
        .filter(([id])=>allowed.has(id))),
      media:Object.fromEntries(Object.entries(design.media||{})
        .filter(([id])=>allowed.has(id))),
      faces:Object.fromEntries(Object.entries(design.faces||{}).filter(([id])=>allowed.has(id))),
      ink:Object.fromEntries(Object.entries(design.ink||{}).filter(([id])=>allowed.has(id))),
      proofs:Object.fromEntries(Object.entries(design.proofs||{}).filter(([id])=>allowed.has(id))),
      articleStyles:Object.fromEntries(Object.entries(design.articleStyles||{}).filter(([id])=>allowed.has(id))),
      inlineMarks:Object.fromEntries(Object.entries(design.inlineMarks||{}).filter(([id])=>allowed.has(id)))
    },allowed),
  };
}

export async function electSelfAsEditor(ctx:StudentPersonalContext):Promise<void>{
  const owner=ctx.link.teacherUid;
  const ref=doc(ctx.db,...assignmentPath(owner,ctx.paperId));
  const access=doc(ctx.db,'teachers',owner,'studentAccess',ctx.uid);
  const article=doc(ctx.db,'teachers',owner,'newspapers',ctx.paperId,'articles',ctx.uid);
  const publicPaper=doc(ctx.db,'teachers',owner,'publicPapers',ctx.paperId);
  await runTransaction(ctx.db,async tx=>{
    const [assignment,record,story,paper]=await Promise.all([
      tx.get(ref),tx.get(access),tx.get(article),tx.get(publicPaper),
    ]);
    if(assignment.exists())throw Error('이미 편집장이 있습니다. 현재 편집장에게 권한 이양을 요청해 주세요.');
    if(!record.exists()||record.data().active!==true||record.data().newspaperId!==ctx.paperId||
      !story.exists()||story.data().submitted!==true||paper.data()?.status==='PUBLISHED')
      throw Error('기사 제출을 완료하고 신문사에 입장한 학생만 편집장을 맡을 수 있습니다.');
    tx.set(ref,{editorUid:ctx.uid,editingUntil:EDITOR_IDLE_TIMESTAMP,updatedAt:serverTimestamp()});
  });
}

export async function transferEditor(ctx:StudentPersonalContext,targetUid:string):Promise<void>{
  if(!identifier(targetUid)||targetUid===ctx.uid)throw Error('권한을 넘길 다른 학생을 선택해 주세요.');
  const owner=ctx.link.teacherUid;
  const ref=doc(ctx.db,...assignmentPath(owner,ctx.paperId));
  // Never read another student's private access or article from the client.
  // Firebase Security Rules validate the recipient's eligibility.
  await runTransaction(ctx.db,async tx=>{
    const assignment=await tx.get(ref);
    if(!assignment.exists()||assignment.data().editorUid!==ctx.uid)
      throw Error('현재 편집장만 권한을 넘길 수 있습니다.');
    tx.update(ref,{editorUid:targetUid,editingUntil:EDITOR_IDLE_TIMESTAMP,updatedAt:serverTimestamp()});
  });
}

/** One status update when an editing session begins, not for each gesture. */
export async function beginEditorSession(ctx:StudentPersonalContext):Promise<void>{
  const ref=doc(ctx.db,...assignmentPath(ctx.link.teacherUid,ctx.paperId));
  const paperRef=doc(ctx.db,'teachers',ctx.link.teacherUid,'publicPapers',ctx.paperId);
  await runTransaction(ctx.db,async tx=>{
    const [assignment,paper]=await Promise.all([tx.get(ref),tx.get(paperRef)]);
    if(!assignment.exists()||assignment.data().editorUid!==ctx.uid)
      throw Error('현재 신문 편집장만 편집을 시작할 수 있습니다.');
    if(!paper.exists()||paper.data().status==='PUBLISHED')
      throw Error('발간된 신문은 편집할 수 없습니다.');
    tx.update(ref,{
      editingUntil:Timestamp.fromMillis(Date.now()+EDITOR_SESSION_MINUTES*60_000),
      updatedAt:serverTimestamp()
    });
  });
}

// Firestore map key order is not stable. Compare the normalized data, and patch
// individual map fields (including removed overrides). Arrays are atomic.
type Fields=Record<string,any>;
function isMap(value:unknown):value is Fields{
  return !!value&&typeof value==='object'&&!Array.isArray(value);
}
function sameContent(a:any,b:any):boolean{
  if(a===b)return true;
  if(Array.isArray(a))return Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>sameContent(v,b[i]));
  if(!isMap(a)||!isMap(b))return false;
  return Object.keys(a).length===Object.keys(b).length&&
    Object.keys(a).every(k=>Object.hasOwn(b,k)&&sameContent(a[k],b[k]));
}
export function sharedChanges(previous:Fields,next:Fields){
  const changes:Fields={};
  function visit(path:string,old:any,value:any){
    if(old===value)return;
    if(isMap(old)&&isMap(value)){
      const keys=new Set([...Object.keys(old),...Object.keys(value)]);
      if([...keys].every(key=>/^[A-Za-z0-9_-]+$/.test(key))){
        for(const key of keys)visit(path+'.'+key,Object.hasOwn(old,key)?old[key]:undefined,
          Object.hasOwn(value,key)?value[key]:undefined);
        return;
      }
    }
    if(!sameContent(old,value))changes[path]=value===undefined?deleteField():value;
  }
  for(const field of ['slots','stories','design','editorUid','baseVersion'])
    visit(field,previous[field],next[field]);
  return changes;
}

/** The UI consumes a list. In Firestore, key stories by ID so a revised
 * manuscript doesn't upload every other article again. Read old arrays too. */
export function readEditorView(data:Fields):EditorCommittedDesign{
  if(!isMap(data.stories))return data as EditorCommittedDesign;
  const stories=Object.entries(data.stories).flatMap(([id,story])=>
    isMap(story)&&story.id===id?[story]:[]);
  return {...(data as EditorCommittedDesign),stories:stories as SharedPreview['articles']};
}

export async function commitEditorDesign(
  ctx:StudentPersonalContext,base:SharedPreview,slots:NewspaperSlot[],
  design:NewspaperDesign,baseVersion:number,expectedRevision:number
):Promise<number>{
  if(!Number.isInteger(baseVersion)||baseVersion<1||
     !Number.isInteger(expectedRevision)||expectedRevision<0)
    throw Error('신문 지면 버전이 올바르지 않습니다.');
  const prepared=cleanCommittedDesign(base,slots,design);
  const ids=new Set(prepared.slots.map(slot=>slot.articleId));
  const stories=Object.fromEntries(base.articles.filter(a=>ids.has(a.id))
    .map(a=>[a.id,JSON.parse(JSON.stringify(a))]));

  if(new TextEncoder().encode(JSON.stringify({stories,...prepared})).byteLength>850000)
    throw Error('공유할 지면이 너무 큽니다. 이미지나 기사 분량을 조정해 주세요.');
  const ref=doc(ctx.db,...designPath(ctx.link.teacherUid,ctx.paperId));
  const assignmentRef=doc(ctx.db,...assignmentPath(ctx.link.teacherUid,ctx.paperId));
  const paperRef=doc(ctx.db,'teachers',ctx.link.teacherUid,'publicPapers',ctx.paperId);
  const next=expectedRevision+1;
  return runTransaction(ctx.db,async tx=>{
    const [current,assignment,paper]=await Promise.all([
      tx.get(ref),tx.get(assignmentRef),tx.get(paperRef),
    ]);
    if(!assignment.exists()||assignment.data().editorUid!==ctx.uid)
      throw Error('현재 편집장 권한이 없습니다.');
    if(!paper.exists()||paper.data().status==='PUBLISHED'||
       (paper.data().layoutVersion??paper.data().editorPreview?.baseVersion??1)!==baseVersion)
      throw Error('교사가 신문을 갱신했습니다. 최신 신문을 불러와 다시 편집해 주세요.');
    const revision=current.exists()?Number(current.data().revision||0):0;
    if(revision!==expectedRevision)
      throw Error('다른 화면에서 지면을 저장했습니다. 새로고침 후 다시 편집해 주세요.');
    const payload={...prepared,stories,editorUid:ctx.uid,baseVersion};
    const patch=current.exists()?sharedChanges(current.data(),payload):payload;
    const changed=Object.keys(patch).length>0;
    if(changed){
      const write={...patch,revision:next,updatedAt:serverTimestamp()};
      if(current.exists())tx.update(ref,write);
      else tx.set(ref,write);
    }
    // The completed layout and the end-of-editing notice become visible atomically.
    if(assignment.data().editingUntil?.toMillis()!==0)
      tx.update(assignmentRef,{editingUntil:EDITOR_IDLE_TIMESTAMP,updatedAt:serverTimestamp()});
    return changed?next:revision;
  });
}

/**
 * A handoff is separate from save-and-share. Only the appointed editor may
 * request publication of the exact saved revision; a request freezes student
 * writes until the owner teacher finishes review or reopens the paper.
 */
export async function requestStudentPublication(
  ctx:StudentPersonalContext,baseVersion:number,revision:number
):Promise<void>{
  if(!Number.isInteger(baseVersion)||baseVersion<1||
     !Number.isInteger(revision)||revision<1)
    throw Error('먼저 지면을 저장 및 공유해 주세요.');
  const owner=ctx.link.teacherUid;
  const requestRef=doc(ctx.db,'teachers',owner,'publicationRequests',ctx.paperId);
  const assignmentRef=doc(ctx.db,...assignmentPath(owner,ctx.paperId));
  const viewRef=doc(ctx.db,...designPath(owner,ctx.paperId));
  const paperRef=doc(ctx.db,'teachers',owner,'publicPapers',ctx.paperId);
  await runTransaction(ctx.db,async tx=>{
    const [previous,assignment,view,paper]=await Promise.all([
      tx.get(requestRef),tx.get(assignmentRef),tx.get(viewRef),tx.get(paperRef)
    ]);
    if(previous.exists())throw Error('이미 선생님께 발간 요청을 보냈습니다.');
    if(!assignment.exists()||assignment.data().editorUid!==ctx.uid||
       !view.exists()||view.data().editorUid!==ctx.uid)
      throw Error('마지막 지면을 저장한 편집장만 발간을 요청할 수 있습니다.');
    if(!paper.exists()||paper.data().status==='PUBLISHED'||
       (paper.data().layoutVersion??paper.data().editorPreview?.baseVersion??1)!==baseVersion||
       view.data().baseVersion!==baseVersion||
       view.data().revision!==revision)
      throw Error('공유된 지면 버전이 변경됐습니다. 다시 확인해 주세요.');
    tx.set(requestRef,{
      editorUid:ctx.uid,baseVersion,revision,
      requestedAt:serverTimestamp()
    });
    if(assignment.data().editingUntil?.toMillis()!==0)
      tx.update(assignmentRef,{editingUntil:EDITOR_IDLE_TIMESTAMP,updatedAt:serverTimestamp()});
  });
}

export function normalizeSharedView(preview:SharedPreview,view:EditorCommittedDesign|null):
  SharedPreview{
  if(!view||view.baseVersion!==preview.baseVersion)return preview;
  try{
    const {slots,design}=cleanCommittedDesign(preview,view.slots,view.design);
    return {...preview,edits:design.edits||{},masthead:design.masthead,fonts:design.fonts,media:design.media||{},
      faces:design.faces||{},ink:design.ink||{},proofs:design.proofs||{},articleStyles:design.articleStyles||{},inlineMarks:design.inlineMarks||{},
      articles:preview.articles,items:slotArticles(slots),
      slots:slots.map(({slotId,articleId,x,y,width,height,page})=>({
        slotId,articleId,x,y,width,height,...(page&&page>1?{page}:{})
      }))};
  }catch{return preview;}
}
export {defaultDesign};

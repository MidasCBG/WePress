import {doc,getDoc,runTransaction,setDoc,serverTimestamp} from 'firebase/firestore';
import type {TeacherFirestore} from './personalFirestore';
import type {StudentPersonalContext} from './personalStudent';
import {validateLayout} from './personalEditorial';
import {type NewspaperSlot,slotArticles,validateSlots} from './personalSlots';

export type EditorProposal={
  editorUid:string;fromSlot:string;toSlot:string;note:string;updatedAt?:unknown;
};

function editorProposalRef(db:TeacherFirestore['db'],teacherUid:string,paperId:string){
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(paperId))throw Error('신문사 식별자가 올바르지 않습니다.');
  return doc(db,'teachers',teacherUid,'editorProposals',paperId);
}
function slotName(name:string){
  if(!/^slot-([1-9]|[12][0-9]|3[0-6])$/.test(name))
    throw Error('지면 영역 번호는 1~36 범위여야 합니다.');
}
export function swapEditorSlots(slots:NewspaperSlot[],fromSlot:string,toSlot:string){
  slotName(fromSlot);slotName(toSlot);
  if(fromSlot===toSlot)throw Error('다른 두 영역을 선택해 주세요.');
  const a=slots.find(x=>x.slotId===fromSlot),b=slots.find(x=>x.slotId===toSlot);
  if(!a||!b)throw Error('신문에서 해당 영역을 찾을 수 없습니다.');
  // The geometry remains fixed: swap only content and the reservation metadata.
  return slots.map(slot=>slot.slotId===fromSlot
    ?{...slot,articleId:b.articleId,reservedArticleId:b.reservedArticleId||null}
    :slot.slotId===toSlot
      ?{...slot,articleId:a.articleId,reservedArticleId:a.reservedArticleId||null}
      :slot);
}

export async function setPersonalStudentEditor(ctx:TeacherFirestore,paperId:string,
  studentUid:string,enabled:boolean):Promise<void>{
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(studentUid))
    throw Error('학생 식별자가 올바르지 않습니다.');
  const access=doc(ctx.db,'teachers',ctx.uid,'studentAccess',studentUid);
  await runTransaction(ctx.db,async tx=>{
    const entry=await tx.get(access);
    if(!entry.exists()||entry.data().newspaperId!==paperId||
       entry.data().active!==true)
      throw Error('해당 신문사에 접속 중인 학생에게만 편집장 역할을 줄 수 있습니다.');
    tx.update(access,{role:enabled?'EDITOR':'WRITER'});
  });
}

export async function submitEditorProposal(ctx:StudentPersonalContext,fromSlot:string,
  toSlot:string,note:string):Promise<void>{
  slotName(fromSlot);slotName(toSlot);
  if(fromSlot===toSlot)throw Error('서로 다른 기사 영역을 선택하세요.');
  if(note.length>500)throw Error('편집 의견은 500자 이내로 작성해 주세요.');
  await setDoc(editorProposalRef(ctx.db,ctx.link.teacherUid,ctx.paperId),{
    editorUid:ctx.uid,fromSlot,toSlot,note,updatedAt:serverTimestamp(),
  });
}

export async function readEditorProposal(ctx:TeacherFirestore,paperId:string):
  Promise<EditorProposal|null>{
  const result=await getDoc(editorProposalRef(ctx.db,ctx.uid,paperId));
  return result.exists()?result.data() as EditorProposal:null;
}

/**
 * Teacher reviews a proposal against the current version before applying it.
 * Never give an anonymous student write access to the canonical newspaper.
 */
export async function applyEditorProposal(ctx:TeacherFirestore,paperId:string,
  expectedVersion:number):Promise<number>{
  const proposalRef=editorProposalRef(ctx.db,ctx.uid,paperId);
  const paperRef=doc(ctx.db,'teachers',ctx.uid,'newspapers',paperId);
  const publicRef=doc(ctx.db,'teachers',ctx.uid,'publicPapers',paperId);
  return runTransaction(ctx.db,async tx=>{
    const [paper,proposal]=await Promise.all([tx.get(paperRef),tx.get(proposalRef)]);
    if(!paper.exists()||!proposal.exists())throw Error('신문사 또는 편집장 제안을 찾을 수 없습니다.');
    const record=paper.data(),proposalData=proposal.data() as EditorProposal;
    const version=Number(record.version||1);
    if(version!==expectedVersion)throw Error('지면이 변경되어 편집장 제안을 다시 검토해야 합니다.');
    if(record.status==='PUBLISHED')throw Error('발간된 신문은 수정할 수 없습니다.');
    const accessRef=doc(ctx.db,'teachers',ctx.uid,'studentAccess',proposalData.editorUid);
    const access=await tx.get(accessRef);
    if(!access.exists()||access.data().role!=='EDITOR'||access.data().newspaperId!==paperId||
       access.data().active!==true||access.data().expiresAt?.toMillis?.()<=Date.now())
      throw Error('편집장 권한이 종료되어 제안을 적용할 수 없습니다.');
    if(!Array.isArray(record.slotLayouts)||record.slotLayouts.length===0)
      throw Error('고정 지면 영역을 먼저 설정해야 합니다.');
    const updated=swapEditorSlots(record.slotLayouts,proposalData.fromSlot,proposalData.toSlot);
    const placements=slotArticles(updated);
    const articleRefs=placements.map(item=>doc(ctx.db,'teachers',ctx.uid,'newspapers',
      paperId,'articles',item.articleId));
    const articleDocs=await Promise.all(articleRefs.map(ref=>tx.get(ref)));
    const allowed=new Set<string>();
    articleDocs.forEach((article,index)=>{
      if(article.exists()&&article.data().submitted===true)
        allowed.add(placements[index].articleId);
    });
    const cleanSlots=validateSlots(updated,allowed);
    const cleanLayout=validateLayout(placements,allowed);
    tx.update(paperRef,{slotLayouts:cleanSlots,layoutItems:cleanLayout,
      status:'EDITING',version:version+1,updatedAt:serverTimestamp()});
    tx.set(publicRef,{status:'EDITING',title:String(record.title||'신문사'),
      updatedAt:serverTimestamp()},{merge:true});
    tx.delete(proposalRef);
    return version+1;
  });
}

export async function dismissEditorProposal(ctx:TeacherFirestore,paperId:string){
  const {deleteDoc}=await import('firebase/firestore');
  await deleteDoc(editorProposalRef(ctx.db,ctx.uid,paperId));
}

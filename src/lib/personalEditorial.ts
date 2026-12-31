import {coverRecord,coverRef} from './paperCover';
/**
 * Personal Firestore editorial data model.
 * Teacher-only operations are validated and committed atomically so a stale
 * tab cannot overwrite another teacher tab's layout or publish twice.
 */
import {
  collection, doc, getDocFromServer, getDocsFromServer, runTransaction, serverTimestamp,
  type Firestore,
} from 'firebase/firestore';
import type { TeacherFirestore } from './personalFirestore';
import {hitTestOverlap} from './personalPageGeometry';
import {defaultDesign,validateDesign,type NewspaperDesign} from './personalDesign';
import {normalizeArticleAppearance,type ArticleAppearance} from './articleAppearance';
import {type NewspaperSlot,validateSlots,slotArticles,vacateSlot,isSlotModel} from './personalSlots';

export type NewspaperStatus='WRITING'|'EDITING'|'REVIEW'|'REVISION'|'PUBLISHED';
export type PaperLayoutItem={
  articleId:string;
  x:number;y:number;width:number;height:number;page?:number;
};
export type EditorialSnapshot={
  paperId:string;title:string;status:NewspaperStatus;
  version:number;items:PaperLayoutItem[];design:NewspaperDesign;
  slots:NewspaperSlot[];
  articles:EditorialArticle[];
};
export type EditorialArticle={
  id:string;authorUid:string;title:string;subtitle:string;content:string;submitted:boolean;appearance?:ArticleAppearance;
  teacherFeedback?:string;
  /** Teacher-owned snapshot; student documents and permissions are unaffected. */
  teacherCopy?:boolean;copiedFromArticleId?:string;
  updatedAtToken:string|null;
};

/** Exact Firestore timestamp equality, including sub-millisecond changes. */
function articleTimestampToken(value:unknown):string|null{
  const t=value as {seconds?:number;nanoseconds?:number}|null;
  return t && Number.isInteger(t.seconds) && Number.isInteger(t.nanoseconds)
    ? t.seconds+':'+t.nanoseconds : null;
}

export function validateLayout(items:PaperLayoutItem[],ids:Set<string>):PaperLayoutItem[]{
  if(!Array.isArray(items)||items.length>60)throw Error('배치할 기사는 최대 60개입니다.');
  const unique=new Set<string>();
  const validated=items.map(item=>{
    if(!item||typeof item.articleId!=='string'||!ids.has(item.articleId) ||
      unique.has(item.articleId))throw Error('기사 배치 목록에 잘못된 기사 또는 중복 기사가 있습니다.');
    unique.add(item.articleId);
    for(const field of ['x','y','width','height'] as const){
      if(!Number.isFinite(item[field]))throw Error('기사 좌표에 올바르지 않은 값이 있습니다.');
    }
    if(item.x<0||item.y<0||item.width<10||item.height<10||
       item.x+item.width>100||item.y+item.height>100)
      throw Error('기사가 신문 지면 밖으로 배치되었습니다.');
    if(item.page!==undefined&&(!Number.isInteger(item.page)||item.page<1||item.page>3))
      throw Error('신문 지면 페이지 번호는 1~3입니다.');
    return {articleId:item.articleId,
      x:item.x,y:item.y,width:item.width,height:item.height,
      ...(item.page&&item.page>1?{page:item.page}:{})};
  });
  for(let i=0;i<validated.length;i++){
    for(let j=i+1;j<validated.length;j++){
      if((validated[i].page||1)===(validated[j].page||1)&&hitTestOverlap(validated[i],validated[j]))
        throw Error('지면에서 기사 영역이 서로 겹칩니다. 배치를 조정해 주세요.');
    }
  }
  return validated;
}

function newspaperRef(ctx:TeacherFirestore,paperId:string){
  if(!/^[a-zA-Z0-9_-]{1,128}$/.test(paperId))
    throw Error('신문사 식별자가 올바르지 않습니다.');
  return doc(ctx.db,'teachers',ctx.uid,'newspapers',paperId);
}

import type {SharedPreview} from './personalSharedPreview';
export function editorialArticle(a:{id:string;data:()=>Record<string,any>}):EditorialArticle{
    const value=a.data();
    return {
      id:a.id,
      authorUid:String(value.authorUid||value.authorId||''),
      title:String(value.title||''),
      subtitle:String(value.subtitle||''),
      ...(value.appearance?{appearance:normalizeArticleAppearance(value.appearance)}:{}),
      content:String(value.content||''),
      submitted:value.submitted===true,
      teacherFeedback:typeof value.teacherFeedback==='string'?value.teacherFeedback:undefined,
      teacherCopy:value.teacherCopy===true,
      copiedFromArticleId:value.teacherCopy===true&&typeof value.copiedFromArticleId==='string'?value.copiedFromArticleId:undefined,
      updatedAtToken:articleTimestampToken(value.updatedAt),
    };
}

export async function loadEditorialSnapshot(ctx:TeacherFirestore,paperId:string):Promise<EditorialSnapshot>{
  const paper=await getDocFromServer(newspaperRef(ctx,paperId));
  if(!paper.exists())throw Error('신문사를 찾을 수 없습니다.');
  const records=await getDocsFromServer(collection(ctx.db,'teachers',ctx.uid,'newspapers',paperId,'articles'));
  const articles=records.docs.map(editorialArticle);
  const value=paper.data();
  return {
    paperId,title:String(value.title||'신문사'),
    status:(value.status||'WRITING') as NewspaperStatus,
    version:Number(value.version||1),
    items:Array.isArray(value.layoutItems)?value.layoutItems:[],
    slots:isSlotModel(value.slotLayouts)?value.slotLayouts:[],
    design:value.design||defaultDesign(String(value.title||'신문사')),
    articles,
  };
}

/** Only the teacher can modify a layout; this transaction rejects stale versions. */
export async function saveEditorialLayout(
  ctx:TeacherFirestore,paperId:string,items:PaperLayoutItem[],expectedVersion:number,
  design?:NewspaperDesign,slots?:NewspaperSlot[],preview?:SharedPreview,
  final?:{request:{editorUid:string;revision:number;baseVersion:number}|null;articles:EditorialArticle[]},
):Promise<number>{
  const ref=newspaperRef(ctx,paperId);
  return runTransaction(ctx.db,async tx=>{
    const paper=await tx.get(ref);
    if(!paper.exists())throw Error('신문사를 찾을 수 없습니다.');
    const current=paper.data();
    const version=Number(current.version||1);
    if(version!==expectedVersion)throw Error('신문이 다른 화면에서 변경되었습니다. 새로고침 후 다시 편집해 주세요.');
    if(current.status==='PUBLISHED')throw Error('이미 발간된 신문은 편집할 수 없습니다.');
    if(!['WRITING','EDITING','REVISION'].includes(current.status))throw Error('읽기 전용 신문입니다.');
    const status=final?'REVIEW':'EDITING';
    if(final){
      if(!preview||!items.length)throw Error('최종 저장할 기사를 먼저 지면에 배치하세요.');
      const root=['teachers',ctx.uid] as const;
      const [request,assignment,view]=await Promise.all(['publicationRequests','editorAssignments','editorViews'].map(path=>tx.get(doc(ctx.db,...root,path,paperId))));
      if(assignment.exists()||request.exists()||final.request){
        if(!final.request||!request.exists()||!view.exists()||assignment.data()?.editorUid!==final.request.editorUid||
          (['editorUid','revision','baseVersion'] as const).some(k=>request.data()?.[k]!==final.request?.[k]||view.data()?.[k]!==final.request?.[k]))
          throw Error('발간 요청이 바뀌었습니다. 다시 열어 확인하세요.');
      }
    }
    const ids=new Set<string>();
    const articleRefs=items.map(item=>doc(ctx.db,'teachers',ctx.uid,'newspapers',paperId,'articles',item.articleId));
    // Firestore web transactions read documents (not collection queries).
    const stored=await Promise.all(articleRefs.map(articleRef=>tx.get(articleRef)));
    stored.forEach((entry,index)=>{
      if(final&&final.articles.find(a=>a.id===entry.id)?.updatedAtToken!==articleTimestampToken(entry.data()?.updatedAt))
        throw Error('검토 중 원고가 변경되었습니다. 새로고침해 주세요.');
      if(entry.exists() && entry.data().submitted===true)ids.add(items[index].articleId);
    });
    const valid=validateLayout(items,ids);
    const safeSlots=slots?validateSlots(slots,ids):undefined;
    if(safeSlots&&JSON.stringify(slotArticles(safeSlots))!==JSON.stringify(valid))
      throw Error('신문 영역과 기사 배치가 서로 일치하지 않습니다.');
    const safeDesign=design?validateDesign({...design,fonts:Object.fromEntries(Object.entries(design.fonts).filter(([id])=>ids.has(id)))},ids):current.design||defaultDesign(String(current.title||'신문사'));
    tx.update(ref,{layoutItems:valid,...(safeSlots?{slotLayouts:safeSlots}:{}),design:safeDesign,status,version:version+1,
      updatedAt:serverTimestamp()});
    tx.set(doc(ctx.db,'teachers',ctx.uid,'publicPapers',paperId),{
      title:String(current.title||'신문사'),status,layoutVersion:version+1,
      ...(preview?{sharePreview:true,editorPreview:{...preview,baseVersion:version+1},previewUpdatedAt:serverTimestamp()}:{}),
      updatedAt:serverTimestamp(),
    },preview?{mergeFields:['title','status','layoutVersion','updatedAt','sharePreview','editorPreview','previewUpdatedAt']}:{merge:true});
    return version+1;
  });
}

/** Publish only after the editor's exact version is confirmed, never silently. */
export async function publishEditorial(
  ctx:TeacherFirestore,paperId:string,expectedVersion:number,
  reviewed?:{articles:EditorialArticle[];request:{editorUid:string;baseVersion:number;revision:number}|null;preview?:SharedPreview;cover?:string},
):Promise<void>{
  const ref=newspaperRef(ctx,paperId);
  const requestRef=doc(ctx.db,'teachers',ctx.uid,'publicationRequests',paperId);
  const assignmentRef=doc(ctx.db,'teachers',ctx.uid,'editorAssignments',paperId);
  await runTransaction(ctx.db,async tx=>{
    const [snap,request,assignment]=await Promise.all([
      tx.get(ref),tx.get(requestRef),tx.get(assignmentRef)
    ]);
    if(!snap.exists())throw Error('신문사를 찾을 수 없습니다.');
    // Teacher-only legacy newspapers can still be published. Once the class
    // appoints a student editor, that student must explicitly hand off first.
    if(assignment.exists()&&!request.exists())
      throw Error('학생 편집장의 발간 요청이 먼저 필요합니다.');
    const data=snap.data(),version=Number(data.version||1);
    if(version!==expectedVersion)throw Error('편집 내용이 갱신되었습니다. 확인 후 다시 발간해 주세요.');
    if(data.status==='PUBLISHED')throw Error('이미 발간된 신문입니다.');
    if(reviewed&&assignment.exists()&&data.status!=='REVIEW')throw Error('최종 저장하고 발간 전 확인을 거쳐 주세요.');
    if(isSlotModel(data.slotLayouts)&&data.slotLayouts.some((slot:NewspaperSlot)=>!slot.articleId))
      throw Error('비어 있는 신문 영역에 기사를 넣은 뒤 발간해 주세요.');
    if(!Array.isArray(data.layoutItems)||data.layoutItems.length===0)
      throw Error('최종 발간 전 기사 한 개 이상을 지면에 배치해야 합니다.');
    if(assignment.exists()){
      const delivery=request.data()!;
      const view=await tx.get(doc(ctx.db,'teachers',ctx.uid,'editorViews',paperId));
      const fields=['editorUid','revision','baseVersion'] as const;
      if(!view.exists()||delivery.editorUid!==assignment.data().editorUid||
        fields.some(key=>delivery[key]!==view.data()![key]||
          (reviewed&&delivery[key]!==reviewed.request?.[key])))
        throw Error('편집장이 보낸 지면이 변경되었습니다. 최신 지면을 다시 검토해 주세요.');
    }
    const ids=data.layoutItems.map((item:PaperLayoutItem)=>item.articleId);
    const refs=ids.map((id:string)=>doc(ctx.db,'teachers',ctx.uid,'newspapers',paperId,'articles',id));
    const snapshot=await Promise.all(refs.map(articleRef=>tx.get(articleRef)));
    if(snapshot.some(article=>!article.exists() || article.data().submitted!==true))
      throw Error('지면에 배치된 원고 중 아직 제출하지 않은 기사가 있습니다.');
    if(reviewed&&snapshot.some(article=>{
      const expected=reviewed.articles.find(a=>a.id===article.id);
      return !expected||expected.updatedAtToken!==articleTimestampToken(article.data()?.updatedAt);
    }))throw Error('검토 후 바뀐 기사가 있습니다. 최신 원고를 확인한 뒤 발간하세요.');
    // Reserve the code, but stop new students from joining a finished issue.
    if(typeof data.code==='string'&&/^[0-9]{4}$/.test(data.code)){
      const codeRef=doc(ctx.db,'teachers',ctx.uid,'newspaperCodes',data.code);
      const mapping=await tx.get(codeRef);
      if(mapping.data()?.newspaperId===paperId)tx.update(codeRef,{status:'PUBLISHED'});
    }
    // Keep the teacher's thumbnail out of list reads and student-facing snapshots.
    if(reviewed?.cover)tx.set(coverRef(ctx,paperId),coverRecord(version+1,reviewed.cover));
    tx.update(ref,{status:'PUBLISHED',version:version+1,
      publishedAt:serverTimestamp(),updatedAt:serverTimestamp()});
    const publicRef=doc(ctx.db,'teachers',ctx.uid,'publicPapers',paperId);
    if(data.status==='REVIEW'){
      // The teacher's locked proof is already on student devices. Stamp that exact
      // edition, never replace it with a second client-rendered copy.
      tx.update(publicRef,{status:'PUBLISHED',layoutVersion:version+1,updatedAt:serverTimestamp()});
      return;
    }
    tx.set(publicRef,{
      title:String(data.title||'신문사'),status:'PUBLISHED',
      ...(reviewed?.preview?{editorPreview:{...reviewed.preview,baseVersion:version+1},previewUpdatedAt:serverTimestamp()}:{}),
      updatedAt:serverTimestamp(),
    },reviewed?.preview?{mergeFields:['title','status','updatedAt','editorPreview','previewUpdatedAt']}:{merge:true});
  });
}

export function initialLayout(articles:EditorialArticle[]):PaperLayoutItem[]{
  const submitted=articles.filter(article=>article.submitted).slice(0,12);
  const columns=2,rows=Math.max(1,Math.ceil(submitted.length/columns));
  return submitted.map((article,index)=>({
    articleId:article.id,
    x:(index%columns)*50,
    y:Math.floor(index/columns)*(100/rows),
    width:50,height:100/rows,
  }));
}

/** Duplicate a submitted article as a separate teacher-managed snapshot.
 * No student document ID, invitation, membership or original article is changed.
 * Reporter-owned photos and chart results are NOT duplicated.
 */
export async function duplicateEditorialArticle(
  ctx:TeacherFirestore,paperId:string,sourceId:string,
  expectedVersion:number,expectedArticleUpdatedAt:string|null
):Promise<{articleId:string;version:number}>{
  if(!/^[a-zA-Z0-9_-]{1,128}$/.test(sourceId))
    throw Error('복제할 기사를 찾을 수 없습니다.');
  const path=['teachers',ctx.uid,'newspapers',paperId,'articles'] as const;
  const existing=await getDocsFromServer(collection(ctx.db,...path));
  if(existing.size>=36)throw Error('신문사 기사는 최대 36개입니다. 복제할 공간이 부족합니다.');
  const paperRef=newspaperRef(ctx,paperId);
  const sourceRef=doc(ctx.db,...path,sourceId);
  const cloneRef=doc(collection(ctx.db,...path));
  return runTransaction(ctx.db,async tx=>{
    const [paper,original,empty]=await Promise.all([
      tx.get(paperRef),tx.get(sourceRef),tx.get(cloneRef)
    ]);
    if(!paper.exists()||!original.exists())throw Error('신문사 또는 원본 기사를 찾지 못했습니다.');
    const record=paper.data(),version=Number(record.version||1);
    if(version!==expectedVersion)throw Error('다른 화면에서 신문이 변경되었습니다. 최신 목록을 불러와 주세요.');
    if(record.status==='REVIEW')throw Error('최종 저장한 신문은 읽기 전용입니다.');
    if(record.status==='PUBLISHED')throw Error('발간된 신문의 기사는 복제할 수 없습니다.');
    if(original.data().submitted!==true)throw Error('제출을 완료한 기사만 복제할 수 있습니다.');
    if(articleTimestampToken(original.data().updatedAt)!==expectedArticleUpdatedAt)
      throw Error('학생이 기사를 변경했습니다. 최신 원고를 확인해 주세요.');
    if(empty.exists())throw Error('복제본 식별자가 겹쳤습니다. 다시 시도해 주세요.');
    const title=String(original.data().title||'제목 없음').slice(0,191).trim()+' (복제본)';
    const body=String(original.data().content||'');
    if(body.length>100000)throw Error('복제할 기사의 내용이 너무 깁니다.');
    tx.set(cloneRef,{
      title,subtitle:String(original.data().subtitle||'').slice(0,250),
      content:body,submitted:true,authorUid:String(original.data().authorUid||''),
      teacherCopy:true,copiedFromArticleId:sourceId,
      teacherEditedAt:serverTimestamp(),updatedAt:serverTimestamp()
    });
    tx.set(doc(ctx.db,'teachers',ctx.uid,'publicPapers',paperId),{layoutVersion:version+1},{merge:true});
    tx.update(paperRef,{version:version+1,updatedAt:serverTimestamp()});
    return {articleId:cloneRef.id,version:version+1};
  });
}

/** Only an unplaced teacher-created duplicate can be deleted here.
 * Reporter originals, placed article slots and published issues are protected.
 */
export async function deleteDuplicatedEditorialArticle(
  ctx:TeacherFirestore,paperId:string,copyId:string,
  expectedVersion:number,expectedArticleUpdatedAt:string|null
):Promise<number>{
  if(!/^[a-zA-Z0-9_-]{1,128}$/.test(copyId))
    throw Error('복제본 식별자가 잘못되었습니다.');
  const paperRef=newspaperRef(ctx,paperId);
  const copyRef=doc(ctx.db,'teachers',ctx.uid,'newspapers',paperId,'articles',copyId);
  return runTransaction(ctx.db,async tx=>{
    const [paper,copy]=await Promise.all([tx.get(paperRef),tx.get(copyRef)]);
    if(!paper.exists()||!copy.exists())throw Error('신문사 또는 복제본을 찾지 못했습니다.');
    const state=paper.data(),version=Number(state.version||1);
    if(version!==expectedVersion)throw Error('신문이 변경되었습니다. 최신 지면을 다시 확인해 주세요.');
    if(state.status==='REVIEW')throw Error('최종 저장한 신문은 읽기 전용입니다.');
    if(state.status==='PUBLISHED')throw Error('발간 후에는 복제본을 삭제할 수 없습니다.');
    if(copy.data().teacherCopy!==true)throw Error('학생의 원본 기사는 이 기능으로 삭제할 수 없습니다.');
    if(articleTimestampToken(copy.data().updatedAt)!==expectedArticleUpdatedAt)
      throw Error('복제본이 변경되었습니다. 최신 자료를 다시 확인해 주세요.');
    if((Array.isArray(state.layoutItems)&&state.layoutItems.some((item:PaperLayoutItem)=>item.articleId===copyId))||
      (isSlotModel(state.slotLayouts)&&state.slotLayouts.some((slot:NewspaperSlot)=>
        slot.articleId===copyId||slot.reservedArticleId===copyId)))
      throw Error('지면에 배치된 복제본은 먼저 배치를 해제하고 저장해야 삭제할 수 있습니다.');
    tx.delete(copyRef);
    tx.set(doc(ctx.db,'teachers',ctx.uid,'publicPapers',paperId),{layoutVersion:version+1},{merge:true});
    tx.update(paperRef,{version:version+1,updatedAt:serverTimestamp()});
    return version+1;
  });
}

/**
 * Teacher correction of a student's submitted story.
 * The caller must supply the version it reviewed. Editing a story invalidates
 * any old page layout preview and advances the newspaper version.
 */
export async function correctEditorialArticle(
  ctx:TeacherFirestore,paperId:string,articleId:string,
  title:string,content:string,expectedVersion:number,expectedArticleUpdatedAt:string|null,
):Promise<number>{
  if(!/^[a-zA-Z0-9_-]{1,128}$/.test(articleId))
    throw Error('기사 식별자가 올바르지 않습니다.');
  if(typeof title!=='string'||title.trim().length<1||title.length>200)
    throw Error('기사 제목은 1~200자로 작성해 주세요.');
  if(typeof content!=='string'||content.length>100000)
    throw Error('기사 본문은 100,000자 이하여야 합니다.');
  const ref=newspaperRef(ctx,paperId);
  const articleRef=doc(ctx.db,'teachers',ctx.uid,'newspapers',paperId,'articles',articleId);
  return runTransaction(ctx.db,async tx=>{
    const [paper,article]=await Promise.all([tx.get(ref),tx.get(articleRef)]);
    if(!paper.exists()||!article.exists())throw Error('신문사 또는 기사 자료를 찾을 수 없습니다.');
    const record=paper.data(),version=Number(record.version||1);
    if(version!==expectedVersion)throw Error('다른 화면에서 자료가 변경되었습니다. 새로고침 후 다시 수정해 주세요.');
    if(record.status==='REVIEW')throw Error('최종 저장한 신문은 읽기 전용입니다.');
    if(record.status==='PUBLISHED')throw Error('최종 발간된 기사 내용은 변경할 수 없습니다.');
    if(articleTimestampToken(article.data().updatedAt)!==expectedArticleUpdatedAt)
      throw Error('학생이 그사이 기사를 수정했습니다. 최신 원고를 다시 불러와 확인해 주세요.');
    tx.update(articleRef,{
      title:title.trim(),content,teacherEditedAt:serverTimestamp(),
      updatedAt:serverTimestamp(),
    });
    tx.set(doc(ctx.db,'teachers',ctx.uid,'publicPapers',paperId),{layoutVersion:version+1},{merge:true});
    tx.update(ref,{version:version+1,updatedAt:serverTimestamp()});
    return version+1;
  });
}

/** Teacher requests a revision on one student article without exposing other
 * students' texts. The student can read feedback only from their own document.
 */
export async function requestArticleRevision(
  ctx:TeacherFirestore,paperId:string,articleId:string,
  feedback:string,expectedVersion:number,expectedArticleUpdatedAt:string|null,
):Promise<number>{
  if(!/^[a-zA-Z0-9_-]{1,128}$/.test(articleId))
    throw Error('기사 식별자가 올바르지 않습니다.');
  const note=feedback.trim();
  if(note.length<1||note.length>2000)throw Error('수정 요청은 1~2,000자여야 합니다.');
  const paperRef=newspaperRef(ctx,paperId);
  const articleRef=doc(ctx.db,'teachers',ctx.uid,'newspapers',paperId,'articles',articleId);
  return runTransaction(ctx.db,async tx=>{
    const [paper,article]=await Promise.all([tx.get(paperRef),tx.get(articleRef)]);
    if(!paper.exists()||!article.exists())throw Error('신문사 또는 기사를 찾지 못했습니다.');
    const version=Number(paper.data().version||1);
    if(version!==expectedVersion)throw Error('신문 자료가 변경되었습니다. 새로고침 후 수정 요청을 보내 주세요.');
    if(paper.data().status==='REVIEW')throw Error('최종 저장한 신문은 읽기 전용입니다.');
    if(paper.data().status==='PUBLISHED')throw Error('발간된 기사는 수정 요청을 보낼 수 없습니다.');
    if(articleTimestampToken(article.data().updatedAt)!==expectedArticleUpdatedAt)
      throw Error('학생이 그사이 원고를 변경했습니다. 최신 내용을 다시 확인한 뒤 요청해 주세요.');
    tx.update(articleRef,{
      teacherFeedback:note,submitted:false,
      feedbackAt:serverTimestamp(),updatedAt:serverTimestamp(),
    });
    const previous=paper.data();
    const reservedSlots=isSlotModel(previous.slotLayouts)
      ?vacateSlot(previous.slotLayouts,articleId,true):null;
    tx.update(paperRef,{
      ...(reservedSlots?{
        slotLayouts:reservedSlots,layoutItems:slotArticles(reservedSlots)
      }:{layoutItems:Array.isArray(previous.layoutItems)
        ?previous.layoutItems.filter((item:PaperLayoutItem)=>item.articleId!==articleId):[]}),
      status:'REVISION',version:version+1,updatedAt:serverTimestamp(),
    });
    tx.set(doc(ctx.db,'teachers',ctx.uid,'publicPapers',paperId),{
      title:String(paper.data().title||'신문사'),status:'REVISION',layoutVersion:version+1,
      updatedAt:serverTimestamp(),
    },{merge:true});
    return version+1;
  });
}

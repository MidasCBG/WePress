import {collection,doc,getDocsFromServer,query,runTransaction,serverTimestamp,Timestamp,where,type DocumentData,type Transaction} from 'firebase/firestore';
import type {TeacherFirestore} from './personalFirestore';
import type {RoomStudent} from './teacherRoomDirectory';
import {studentNumber} from './roomStudentIdentity';
import {canContinuePaper} from './newspaperReentry';

const root=(ctx:TeacherFirestore)=>['teachers',ctx.uid] as const;
const room=(ctx:TeacherFirestore,folder:string)=>[...root(ctx),'classLobbies',folder] as const;
const validUid=(id:string)=>/^[a-zA-Z0-9_-]{1,128}$/.test(id);
const mismatch='학생의 학교·학급·번호·이름 또는 기기 연결이 다릅니다. 명단을 다시 확인하세요.';
function checkRoster(data:DocumentData|undefined,row:RoomStudent){
  if(!data||data.name!==row.name||data.schoolId!==row.schoolId||data.year!==row.year||
    data.grade!==row.grade||data.classNum!==row.classNum)throw Error(mismatch);
}

// The teacher's project and the shared directory have separate transactions.
// Stage a private receipt before the directory switches. Only a newly linked,
// approved directory UID may consume it, even after the teacher reloads.
export async function stageDeviceChange(ctx:TeacherFirestore,folder:string,old:RoomStudent,incoming:RoomStudent,gradeRoomClass?:number){
  if(!old.personalUid||!validUid(old.personalUid)||!validUid(incoming.uid)||!studentNumber(incoming.name)||
     incoming.status!=='WAITING'||incoming.personalUid||old.uid===incoming.uid||
     !['APPROVED','LEFT'].includes(old.status))throw Error(mismatch);
  checkRoster(old,incoming);
  const base=room(ctx,folder);
  const source=doc(ctx.db,...base,'students',old.personalUid);
  const receipt=doc(ctx.db,...base,'deviceChanges',incoming.uid);
  await runTransaction(ctx.db,async tx=>{
    const [before,pending]=await Promise.all([tx.get(source),tx.get(receipt)]);
    checkRoster(before.data(),{...old,classNum:gradeRoomClass??old.classNum});
    if(!['APPROVED','LEFT'].includes(before.data()?.status)||before.data()?.transferredTo||
       (pending.exists()&&pending.data().source!==old.personalUid))throw Error(mismatch);
    const access=await tx.get(doc(ctx.db,...root(ctx),'studentAccess',old.personalUid!));
    if(access.data()?.active===true&&access.data()?.classFolderId!==folder)throw Error(mismatch);
    tx.set(receipt,{source:old.personalUid,name:incoming.name,classNum:incoming.classNum,createdAt:serverTimestamp()});
  });
}

// Rewrite only identity fields and per-article style keys. Never rewrite text,
// captions, image data, survey answers or arbitrary strings in an article.
const idFields=new Set(['id','articleUid','articleId','reservedArticleId','authorUid','editorUid','reporterUid',
  'studentUid','creatorUid','fromUid','toUid','approvedBy','copiedFromArticleId','editorId','lastEditorId']);
const maps=new Set(['fonts','faces','ink','proofs','media','articleStyles','inlineMarks']);
function relink(value:any,from:string,to:string,field=''):any{
  if(value===from&&idFields.has(field))return to;
  if(Array.isArray(value))return value.map(item=>relink(item,from,to));
  if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype)return value;
  if(maps.has(field)&&Object.hasOwn(value,from)&&Object.hasOwn(value,to))throw Error('새 기기에 다른 편집 자료가 있습니다.');
  return Object.fromEntries(Object.entries(value).map(([key,item])=>
    [maps.has(field)&&key===from?to:key,relink(item,from,to,key)]));
}

export function paperSurveys(ctx:TeacherFirestore,folder:string,paperId:string){
  return query(collection(ctx.db,...room(ctx,folder),'surveys'),where('newspaperId','==',paperId));
}

async function moveWork(tx:Transaction,ctx:TeacherFirestore,folder:string,access:DocumentData,
  from:string,to:string){
  const paperId=access.newspaperId;
  const base=root(ctx);
  const paper=doc(ctx.db,...base,'newspapers',paperId);
  const official=await tx.get(paper);
  if(!official.exists()||official.data().classFolderId!==folder)throw Error(mismatch);
  if(!canContinuePaper(official.data().status))return false;
  const shared=await tx.get(doc(ctx.db,...base,'publicPapers',paperId));
  if(!canContinuePaper(shared.data()?.status))return false;
  if(!Number.isFinite(access.expiresAt?.toMillis?.())||access.expiresAt.toMillis()<=Date.now())
    throw Error('이전 신문사 이용 기간이 끝났습니다. 기존 원고는 보존됩니다. 선생님이 배정을 확인하세요.');
  const pairs=['articles','articleImages','articleCharts','articleMedia','articleUnlockRequests','editorRevisionRequests']
    .map(name=>[doc(paper,name,from),doc(paper,name,to)]);
  // Web transactions read individual documents. Discover only this paper's
  // surveys on each attempt, then revalidate them in the transaction.
  const candidates=await getDocsFromServer(paperSurveys(ctx,folder,paperId));
  const surveys=await Promise.all(candidates.docs.map(s=>tx.get(s.ref)));
  for(const s of surveys)if(s.exists()&&s.data().newspaperId===paperId)
    pairs.push([doc(s.ref,'responses',from),doc(s.ref,'responses',to)]);
  const [sources,targets,metadata]=await Promise.all([
    Promise.all(pairs.map(([a])=>tx.get(a))),Promise.all(pairs.map(([,b])=>tx.get(b))),
    Promise.all(['editorAssignments','editorViews','editorProposals','publicationRequests','editorTransferRequests']
      .map(name=>tx.get(doc(ctx.db,...base,name,paperId))))
  ]);
  if(targets.some(s=>s.exists()))throw Error('새 기기에 기존 원고나 설문 응답이 있어 덮어쓰지 않았습니다.');
  sources.forEach((s,i)=>{
    if(!s.exists())return;
    const data=s.data();
    if(data.authorUid&&data.authorUid!==from)throw Error(mismatch);
    tx.set(pairs[i][1],relink(data,from,to));
    tx.delete(s.ref);
  });
  for(const s of surveys)if(s.exists()&&s.data().newspaperId===paperId&&s.data().creatorUid===from)
    tx.update(s.ref,{creatorUid:to});
  for(const s of [official,shared,...metadata]){
    if(!s.exists())continue;
    const data=s.data(),next=relink(data,from,to);
    if(s.ref.parent.id==='editorAssignments'&&data.editorUid===from)next.editingUntil=Timestamp.fromMillis(0);
    if(JSON.stringify(next)!==JSON.stringify(data))tx.set(s.ref,next);
  }
  return true;
}

// Approve only after server-saved work and permissions have moved together.
// A failed transaction leaves the new personal account waiting and is retryable.
export async function syncStudentApproval(ctx:TeacherFirestore,folder:string,row:RoomStudent,gradeRoomClass?:number){
  if(row.status!=='APPROVED'||!row.personalUid||!validUid(row.uid)||!validUid(row.personalUid))throw Error(mismatch);
  const base=room(ctx,folder),to=row.personalUid;
  const target=doc(ctx.db,...base,'students',to);
  const receipt=doc(ctx.db,...base,'deviceChanges',row.uid);
  return runTransaction(ctx.db,async tx=>{
    const current=await tx.get(target);
    const personalRow={...row,classNum:gradeRoomClass??row.classNum};
    checkRoster(current.data(),personalRow);
    if(current.data()?.status==='APPROVED')return 'ready';
    if(current.data()?.status!=='WAITING')throw Error(mismatch);
    const pending=(await tx.get(receipt)).data();
    if(!pending){tx.update(target,{status:'APPROVED'});return 'approved';}
    const from=pending.source;
    if(!validUid(from)||from===to||pending.name!==row.name||pending.classNum!==row.classNum)throw Error(mismatch);
    const source=doc(ctx.db,...base,'students',from);
    const oldAccess=doc(ctx.db,...root(ctx),'studentAccess',from);
    const newAccess=doc(ctx.db,...root(ctx),'studentAccess',to);
    const [before,prior,existing]=await Promise.all([tx.get(source),tx.get(oldAccess),tx.get(newAccess)]);
    checkRoster(before.data(),personalRow);
    if(existing.exists()||before.data()?.transferredTo||!['APPROVED','LEFT','BLOCKED'].includes(before.data()?.status))
      throw Error(mismatch);
    const grant=prior.data();
    let personal=null;
    if(grant?.active===true){
      if(grant.classFolderId!==folder||(!grant.code&&grant.mode!=='PERSONAL'))throw Error(mismatch);
      if(await moveWork(tx,ctx,folder,grant,from,to)){
        tx.set(newAccess,grant);
        if(grant.mode==='PERSONAL')personal=grant.newspaperId;
      }
      tx.delete(oldAccess);
    }
    tx.update(source,{status:'BLOCKED',assignedNewspaperId:null,transferredTo:to});
    tx.update(target,{status:'APPROVED',assignedNewspaperId:personal});
    tx.delete(receipt);
    return 'moved';
  });
}

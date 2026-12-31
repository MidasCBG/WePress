import {coverRef,forgetCover} from './paperCover';
import {collection, doc, getDocFromServer, getDocsFromServer, query, runTransaction, serverTimestamp, where,
  type DocumentReference, type DocumentSnapshot, type Transaction} from 'firebase/firestore';
import {schoolClassFolderId, type ClassFolder, type TeacherFirestore} from './personalFirestore';

type Ref = DocumentReference;
type Row = DocumentSnapshot;
export type YearEndOptions = {surveys:boolean; drafts:boolean; published:boolean};
const changed=()=>Error('확인한 자료 또는 연결이 바뀌었습니다. 다시 확인해 주세요.');
const children=async(parent:Ref,name:string)=>(await getDocsFromServer(collection(parent,name))).docs;
const byFolder=async(parent:Ref,name:string,id:string)=>
  (await getDocsFromServer(query(collection(parent,name),where('classFolderId','==',id)))).docs;
const key=(row:Row)=>JSON.stringify(row.data(),(_,value)=>
  value && Object.getPrototypeOf(value)===Object.prototype ?
    Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])):value);
async function unchanged(tx:Transaction,row:Row){
  const latest=await tx.get(row.ref);
  if(!latest.exists()||key(row)!==key(latest))throw changed();
}
export function issued(row:Row){
  return row.get('status')==='PUBLISHED'||!!row.get('publishedAt');
}

// A subject teacher's grade room may point to a different classroom. Never
// use grade, school or the teacher's display name alone as proof of ownership.
async function inspectRoom(ref:Ref,ctx:TeacherFirestore,f:ClassFolder){
  const room=await getDocFromServer(ref);
  if(!room.exists())return null;
  const route=room.get('route');
  if(!route || route.folderId!==f.id||route.projectId!==ctx.projectId||route.teacherUid!==ctx.uid)return null;
  if(room.get('ownerUid')!==ref.id||route.schoolId!==f.schoolId||route.year!==f.year||
     route.grade!==f.grade||route.classNum!==f.classNum)throw changed();
  return {room,students:await children(ref,'students')};
}
async function accessRows(root:Ref,id:string,papers:Row[]){
  const ids=papers.map(p=>p.id);
  const grants=new Map((await byFolder(root,'studentAccess',id)).map(row=>[row.id,row]));
  // Direct invitations from earlier versions have no classFolderId.
  for(let i=0;i<ids.length;i+=30){
    const list=await getDocsFromServer(query(collection(root,'studentAccess'),where('newspaperId','in',ids.slice(i,i+30))));
    for(const row of list.docs)grants.set(row.id,row);
  }
  const [codes,invites]=await Promise.all(['newspaperCodes','invitations'].map(name=>byFolder(root,name,id)));
  const rows=[...codes,...invites,...grants.values()];
  for(const row of rows){
    if((row.get('classFolderId')&&row.get('classFolderId')!==id)||
      (row.get('newspaperId')&&!ids.includes(row.get('newspaperId'))))throw changed();
  }
  return {codes,invites,grants:[...grants.values()]};
}

export async function previewYearEnd(ctx:TeacherFirestore,f:ClassFolder,refs:Ref[],options:YearEndOptions){
  if(!f.schoolId||schoolClassFolderId(f.schoolId,f.year,f.grade,f.classNum)!==f.id)throw changed();
  const root=doc(ctx.db,'teachers',ctx.uid);
  const lobby=doc(root,'classLobbies',f.id);
  const folder=await getDocFromServer(doc(root,'classrooms',f.id));
  for(const field of ['id','schoolId','year','grade','classNum'] as const)
    if(folder.get(field)!==f[field])throw changed();
  const papers=await byFolder(root,'newspapers',f.id);
  if(papers.some(p=>p.get('teacherId')!==ctx.uid||p.get('schoolId')!==f.schoolId))throw changed();
  const targets=papers.filter(p=>issued(p)?options.published:options.drafts);
  const [links,students,devices,surveys,access,receipts]=await Promise.all([
    Promise.all(refs.map(ref=>inspectRoom(ref,ctx,f))),
    children(lobby,'students'),children(lobby,'deviceChanges'),
    options.surveys?children(lobby,'surveys'):[],accessRows(root,f.id,papers),
    targets.length?byFolder(root,'creationRequests',f.id):[]
  ]);
  const rooms=links.filter((room):room is NonNullable<typeof room>=>!!room);
  const keep=papers.filter(p=>!targets.includes(p));
  return {ctx,root,lobby,folder,rooms,students,devices,surveys,access,papers,targets,keep,
    receipts:receipts.filter(r=>Array.isArray(r.get('items'))&&r.get('items').every((item:{id:string})=>
      !keep.some(p=>p.id===item.id)&&papers.some(p=>p.id===item.id)))};
}
export type YearEndPlan=Awaited<ReturnType<typeof previewYearEnd>>;

// Commit children first. Bound each transaction even for large photo documents.
// Every batch compares the saved preview and its parent against the server.
async function remove(rows:Row[],guard:(tx:Transaction)=>Promise<void>,size=20){
  for(let start=0;start<rows.length;start+=size){
    const group=rows.slice(start,start+size);
    await runTransaction(group[0].ref.firestore,async tx=>{
      await guard(tx);
      await Promise.all(group.map(row=>unchanged(tx,row)));
      for(const row of group)tx.delete(row.ref);
    });
  }
}
async function removeSurveys(rows:Row[],guard:(tx:Transaction)=>Promise<void>){
  for(const survey of rows){
    const responses=await children(survey.ref,'responses');
    await remove(responses,async tx=>{await guard(tx);await unchanged(tx,survey);});
    await remove([survey],guard);
  }
}

export async function finishYearEnd(plan:YearEndPlan,progress:(label:string)=>void=()=>{}){
  const {ctx,root,folder,rooms,students,devices,surveys,access,papers,targets,receipts}=plan;
  progress('학급과 신문 목록을 다시 확인하고 있어요.');
  const current=await byFolder(root,'newspapers',folder.id);
  if(current.length!==papers.length||current.some((row,i)=>row.id!==papers[i].id||key(row)!==key(papers[i])))throw changed();
  for(const {room} of rooms){
    if(key(await getDocFromServer(room.ref))!==key(room))throw changed();
  }
  await runTransaction(ctx.db,async tx=>{
    await unchanged(tx,folder);
    if(!folder.get('yearEndClosed'))tx.update(folder.ref,{yearEndClosed:true});
  });
  const closed=async(tx:Transaction)=>{
    const latest=await tx.get(folder.ref);
    if(!latest.get('yearEndClosed')||latest.get('id')!==folder.id||latest.get('schoolId')!==folder.get('schoolId'))throw changed();
  };
  progress('학생 입장을 종료하고 명단과 접근 권한을 정리하고 있어요.');
  for(const {room,students:roster} of rooms){
    await runTransaction(room.ref.firestore,async tx=>{
      await unchanged(tx,room);
      if(room.get('active'))tx.update(room.ref,{active:false,updatedAt:serverTimestamp()});
    });
    await remove(roster,async tx=>{
      const latest=await tx.get(room.ref);
      if(latest.get('active')!==false||latest.get('ownerUid')!==room.id||
        JSON.stringify(latest.get('route'))!==JSON.stringify(room.get('route')))throw changed();
    });
    if((await children(room.ref,'students')).length)throw changed();
  }
  for(const group of [access.invites,access.codes,access.grants,students,devices])await remove(group,closed);
  const remaining=await accessRows(root,folder.id,papers);
  if(remaining.codes.length||remaining.invites.length||remaining.grants.length||
    (await children(plan.lobby,'students')).length)throw changed();
  if(surveys.length)progress('학급 설문과 응답을 정리하고 있어요.');
  await removeSurveys(surveys,closed);
  await remove(receipts,closed);
  for(const [i,paper] of targets.entries()){
    progress('선택한 신문을 정리하고 있어요. ('+(i+1)+'/'+targets.length+')');
    const guard=async(tx:Transaction)=>{await closed(tx);await unchanged(tx,paper);};
    await removeSurveys(await children(paper.ref,'surveys'),guard);
    for(const name of ['articles','articleImages','articleMedia','articleCharts','articleUnlockRequests','editorRevisionRequests']){
      await remove(await children(paper.ref,name),guard,5);
    }
    await runTransaction(ctx.db,async tx=>{
      await guard(tx);
      for(const name of ['publicPapers','editorAssignments','editorViews','editorProposals','publicationRequests','editorTransferRequests'])
        tx.delete(doc(root,name,paper.id));
      tx.delete(coverRef(ctx,paper.id));
      tx.delete(paper.ref);
    });
    await forgetCover(ctx,paper.id,Number(paper.get("version")||1));
  }
}

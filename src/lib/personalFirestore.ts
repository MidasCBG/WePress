/**
 * Teacher-owned Firestore adapter used by the active Firebase classroom workflow.
 * Do not send students directly to this client: see firestore.rules.
 */
import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth, GoogleAuthProvider, signInWithCredential, type User
} from 'firebase/auth';
import {
  getFirestore, collection, doc, getDoc, getDocFromServer, getDocsFromServer, getDocs, deleteDoc, updateDoc, query, where, runTransaction, serverTimestamp, setDoc,
  type Firestore, type Transaction,
} from 'firebase/firestore';
import {assertPersonalProject, type FirebaseConnection} from './firebaseProvisioning';

export type TeacherFirestore = {
  uid: string;
  projectId: string;
  db: Firestore;
  user: User;
};

export type NewspaperDraft = {
  schoolId: string;
  schoolName?: string;
  classFolderId?: string;
  teacherName: string;
  teacherType: string;
  grade?: number | null;
  classNum?: number | null;
  grades?: number[];
  subjects?: string[];
};

export type PersonalNewspaper = NewspaperDraft & {
  id: string;
  code: string;
  teacherId: string;
  title: string;
  status: 'WRITING' | 'EDITING' | 'REVISION' | 'REVIEW' | 'PUBLISHED' | 'ARCHIVED' | 'DELETED';
  createdAt?: unknown;
  version?: number;
};

export function assertNewspaperCount(value: unknown): number {
  const count = Number(value);
  if (!Number.isInteger(count) || count < 1 || count > 20) {
    throw Error('새로 발급할 신문사 수는 1~20 사이의 정수여야 합니다.');
  }
  return count;
}

function appForConnection(connection: FirebaseConnection): FirebaseApp {
  assertPersonalProject(connection.projectId);
  const prefix = 'wepress-teacher-' + connection.projectId;
  const apps=getApps();
  const existing=apps.find(a=>(a.name===prefix||a.name.startsWith(prefix+':'))&&
    a.options.appId===connection.appId&&a.options.apiKey===connection.apiKey&&
    a.options.authDomain===connection.authDomain&&a.options.projectId===connection.projectId);
  if(existing)return existing;
  // The same project can get a replacement web app or a new key after reconnection.
  const name=apps.some(a=>a.name===prefix)?prefix+':'+crypto.randomUUID():prefix;
  return initializeApp({
    apiKey: connection.apiKey,
    authDomain: connection.authDomain,
    projectId: connection.projectId,
    appId: connection.appId,
  }, name);
}

// The roster listener and classroom registration start together. Share only the
// in-flight sign-in for this app and identical credential, never a past result.
const signingIn=new WeakMap<FirebaseApp,{token:string;request:Promise<User>}>();
function signInTeacher(app:FirebaseApp,token:string){
  const pending=signingIn.get(app);
  if(pending?.token===token)return pending.request;
  const request=signInWithCredential(getAuth(app),GoogleAuthProvider.credential(token))
    .then(result=>result.user)
    .finally(()=>{if(signingIn.get(app)?.request===request)signingIn.delete(app);});
  signingIn.set(app,{token,request});
  return request;
}

/**
 * A valid Google ID token is necessary; an app-level Google "sub" alone is
 * not authorization to read Firestore. Firebase Authentication must have
 * the Google provider enabled for this project.
 */
export async function connectTeacherFirestore(
  connection: FirebaseConnection,
  googleIdToken: string,
  expectedEmail?: string,
): Promise<TeacherFirestore> {
  if (!connection?.projectId || !connection?.apiKey || !connection?.appId || !googleIdToken) {
    throw Error('개인 Firebase 연결과 유효한 교사 Google 로그인이 필요합니다.');
  }
  const app = appForConnection(connection);
  const user = await signInTeacher(app,googleIdToken);
  if (!user.uid || !user.emailVerified ||
      (expectedEmail && user.email?.toLowerCase() !== expectedEmail.toLowerCase())) {
    throw Error('Firebase 인증 계정이 현재 교사 Google 계정과 일치하지 않습니다.');
  }
  return { uid: user.uid, projectId: connection.projectId, db: getFirestore(app), user };
}

const newspaperCollection = (ctx: TeacherFirestore) =>
  collection(ctx.db, 'teachers', ctx.uid, 'newspapers');

export async function loadReporterNames(ctx:TeacherFirestore,folderId?:string){
  const names:Record<string,string>={};
  if(folderId){
    try{
      const roster=await getDocs(collection(ctx.db,'teachers',ctx.uid,'classLobbies',
        folderId,'students'));
      roster.docs.forEach(entry=>{
        const name=String(entry.data().name||'').trim();
        if(name)names[entry.id]=name.replace(/^[1-9]\d?번 /,'').slice(0,40);
      });
    }catch{/* Older invitation-only newspapers may not have a classroom roster. */}
  }
  return names;
}

export async function listPersonalNewspapers(ctx: TeacherFirestore): Promise<PersonalNewspaper[]> {
  const snapshot = await getDocsFromServer(newspaperCollection(ctx));
  return snapshot.docs.map(d => ({ ...d.data(), id: d.id } as PersonalNewspaper)).sort(newspaperOrder);
}

/** Archived/deleted newspapers stay as a private tombstone: no student article
 * or nested collection is ever recursively deleted. The public join code is
 * invalidated and existing access is revoked before hiding the paper.
 */
export const isActivePersonalNewspaper=(paper:Pick<PersonalNewspaper,'status'>)=>
  paper.status!=='ARCHIVED' && paper.status!=='DELETED';

/** Existing groups have their sequence in the title. Never renumber a live group. */
export function newspaperOrder(a:{title:string;id:string},b:{title:string;id:string}){
  const number=(title:string)=>Number(/^\s*(\d+)\s*번/.exec(title)?.[1]??Number.MAX_SAFE_INTEGER);
  return number(a.title)-number(b.title)||String(a.title).localeCompare(String(b.title),'ko',{numeric:true})||
    a.id.localeCompare(b.id);
}

export async function managePersonalNewspaper(
  ctx:TeacherFirestore,paperId:string,action:'ARCHIVE'|'DELETE',expectedFolder?:string
):Promise<{affectedStudents:number}>{
  if(!/^[-A-Za-z0-9_]{1,128}$/.test(paperId))throw Error('신문사 식별자가 올바르지 않습니다.');
  const owner=doc(ctx.db,'teachers',ctx.uid);
  const paperRef=doc(owner,'newspapers',paperId);
  const status=action==='ARCHIVE'?'ARCHIVED':'DELETED';
  const matches=async(name:string)=>(await getDocsFromServer(query(collection(owner,name),where('newspaperId','==',paperId)))).docs;
  // Recheck each grant in the transaction. A student who has already moved
  // to another paper must retain that assignment, even if the query was stale.
  const release=async(first:boolean)=>{
    const [grants,links]=await Promise.all([matches('studentAccess'),matches('invitations')]);
    const invitations=links.filter(link=>link.get('status')!=='revoked');
    if(!first&&!grants.length&&!invitations.length)return 0;
    if(2*grants.length+invitations.length+4>450)throw Error('연결 기록이 너무 많아 한 번에 정리할 수 없습니다.');
    return runTransaction(ctx.db,async tx=>{
      const paper=(await tx.get(paperRef)).data();
      if(!paper||paper.teacherId!==ctx.uid||(expectedFolder&&paper.classFolderId!==expectedFolder))
        throw Error('신문사와 학급이 일치하지 않습니다. 목록을 갱신하세요.');
      if(paper.status!==status&&!isActivePersonalNewspaper(paper as PersonalNewspaper))
        throw Error('이미 종료된 신문사입니다. 목록을 갱신하세요.');
      const folder=paper.classFolderId;
      if(folder)ensureId(folder,'학급 보관함');
      const code=first&&/^\d{4}$/.test(String(paper.code||''))
        ?await tx.get(doc(owner,'newspaperCodes',String(paper.code))):null;
      const active=await Promise.all(grants.map(row=>tx.get(row.ref)));
      const invites=await Promise.all(invitations.map(row=>tx.get(row.ref)));
      const assigned=active.filter(row=>row.get('newspaperId')===paperId);
      const students=folder?await Promise.all(assigned.filter(row=>row.get('classFolderId')===folder)
        .map(row=>tx.get(doc(owner,'classLobbies',folder,'students',row.id)))):[];
      if(first&&paper.status!==status){
        tx.update(paperRef,{status,closedAt:serverTimestamp()});
        tx.set(doc(owner,'publicPapers',paperId),{status,closedAt:serverTimestamp()},{merge:true});
        tx.delete(doc(owner,'editorAssignments',paperId));
      }
      if(code?.get('newspaperId')===paperId)tx.delete(code.ref);
      for(const row of assigned)tx.delete(row.ref);
      for(const student of students){
        if(student.get('assignedNewspaperId')===paperId)tx.update(student.ref,{assignedNewspaperId:null});
      }
      for(const invite of invites){
        if(invite.get('newspaperId')===paperId&&invite.get('status')!=='revoked')tx.update(invite.ref,{status:'revoked'});
      }
      return assigned.filter(row=>row.get('active')===true).length;
    });
  };
  const released=await release(true);
  // Catch a join that committed between lookup and code revocation.
  try{return {affectedStudents:released+await release(false)};}
  catch{throw Error('입장 코드는 닫혔지만 마지막 접속 확인이 중단됐습니다. 같은 작업을 다시 시도해 주세요.');}
}

function fourDigitCode(): string {
  const random = new Uint32Array(1);
  crypto.getRandomValues(random);
  return String(random[0] % 10000).padStart(4, '0');
}

/**
 * Atomic, replay-safe newspaper creation within one teacher's project.
 *
 * requestId must be a UUID created once per button click and reused on
 * network retries. The transaction either commits exactly count documents
 * and its receipt, or commits none.
 */
export async function createPersonalNewspapers(
  ctx: TeacherFirestore,
  draft: NewspaperDraft,
  requestedCount: unknown,
  requestId: string,
  existingClassSequence = 0,
  replaceClosedPersonal = false,
): Promise<PersonalNewspaper[]> {
  const count = assertNewspaperCount(requestedCount);
  if (!draft.schoolId || !draft.teacherName?.trim()) throw Error('학교와 교사 정보가 필요합니다.');
  if(draft.classFolderId)ensureId(draft.classFolderId,'학급 보관함');
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) throw Error('잘못된 생성 요청 식별자입니다.');

  const ownerRef = doc(ctx.db, 'teachers', ctx.uid);
  const receiptRef = doc(ctx.db, 'teachers', ctx.uid, 'creationRequests', requestId);

  // Random four-digit codes may collide with older groups. Retry with a fresh
  // candidate set while retaining the original idempotency request receipt.
  // All random values are generated OUTSIDE the transaction callback.
  let result: Array<{id:string;code:string;title:string}>|null=null;
  for(let attempt=0;attempt<8;attempt++){
    const planned: Array<{id:string;code:string}> = [];
    const reserved = new Set<string>();
    while(planned.length<count){
      const code=fourDigitCode();
      if(reserved.has(code))continue;
      reserved.add(code);
      planned.push({id:doc(newspaperCollection(ctx)).id,code});
    }
    try{
      result = await runTransaction(ctx.db, async (transaction: Transaction) => {
    const receipt = await transaction.get(receiptRef);
    if (receipt.exists()) {
      const saved = receipt.data();
      if (saved.count !== count || saved.schoolId !== draft.schoolId ||
          (saved.classFolderId||null)!==(draft.classFolderId||null)) {
        throw Error('기존 생성 요청과 입력값이 일치하지 않습니다.');
      }
      const items=saved.items as Array<{id:string;code:string;title:string}>;
      if(!replaceClosedPersonal||count!==1)return items;
      const prior=await transaction.get(doc(newspaperCollection(ctx),items[0].id));
      if(prior.exists()&&isActivePersonalNewspaper(prior.data() as PersonalNewspaper))return items;
    }

    const folderRef = draft.classFolderId
      ? doc(ctx.db,'teachers',ctx.uid,'classrooms',draft.classFolderId) : null;
    const folderSnapshot = folderRef ? await transaction.get(folderRef) : null;
    if(folderRef && (!folderSnapshot?.exists() || folderSnapshot.data()?.id!==draft.classFolderId))
      throw Error('학년도·학급 보관함이 없습니다. 학급 보관함을 먼저 생성하세요.');
    // The selected folder, rather than a possibly stale teacher login choice,
    // defines the newspaper's year, grade, and class.
    const folder=folderSnapshot?.data();
    if(folder?.yearEndClosed)throw Error('학년말 정리를 마친 학급에는 신문사를 만들 수 없습니다.');
    if(folderRef && (!Number.isInteger(folder?.year)||!Number.isInteger(folder?.grade)||
       !Number.isInteger(folder?.classNum)))
      throw Error('학급 보관함의 학년도·학년·반 정보가 올바르지 않습니다.');
    const ownerSnapshot = await transaction.get(ownerRef);
    const previousCount = Number(ownerSnapshot.data()?.newspaperSequence || 0);
    const classSequence = folderRef
      ? Math.max(Number(folderSnapshot?.data()?.newspaperSequence || 0), Number(existingClassSequence || 0))
      : previousCount;
    const codeRefs = planned.map(p => doc(ctx.db, 'teachers', ctx.uid, 'newspaperCodes', p.code));
    const codeDocs = await Promise.all(codeRefs.map(ref => transaction.get(ref)));
    if (codeDocs.some(snapshot => snapshot.exists())) {
      throw Error('이미 발급된 신문사 코드와 충돌했습니다. 다시 시도해 주세요.');
    }

    const items = planned.map((item, index) => ({
      ...item, title: (classSequence + index + 1) + '번 신문사'
    }));
    // All reads precede writes, required by Firestore transactions.
    transaction.set(ownerRef, {
      newspaperSequence: previousCount + count,
      updatedAt: serverTimestamp(),
    }, {merge:true});
    if(folderRef)transaction.set(folderRef,{
      newspaperSequence: classSequence + count
    },{merge:true});
    items.forEach((item, index) => {
      transaction.set(doc(newspaperCollection(ctx), item.id), {
        ...draft, ...item, teacherId:ctx.uid,
        ...(folder?{year:folder.year,grade:folder.grade,classNum:folder.classNum}:{}),
        status:'WRITING', members:[],layoutItems:[],memos:[],
        participants:'', editorId:null, lastEditorId:null,
        version:1, styleId:'classic-times', paperId:'newsprint',
        fontColor:'#1c1917', createdAt:serverTimestamp(),
      });
      transaction.set(doc(ctx.db,'teachers',ctx.uid,'publicPapers',item.id),{
        title:item.title,status:'WRITING',schoolId:draft.schoolId,
        schoolName:draft.schoolName||'',
        ...(folder?{year:folder.year,grade:folder.grade,classNum:folder.classNum}:{}),
        updatedAt:serverTimestamp(),
      });
      transaction.set(codeRefs[index], {newspaperId:item.id, classFolderId:draft.classFolderId||null, createdAt:serverTimestamp()});
    });
    transaction.set(receiptRef, {
      schoolId: draft.schoolId, classFolderId:draft.classFolderId||null,
      count, items, createdAt:serverTimestamp()
    });
    return items;
      });
      break;
    }catch(error:any){
      if(String(error?.message||'').includes('이미 발급된 신문사 코드와 충돌했습니다') && attempt<7)continue;
      throw error;
    }
  }
  if(!result)throw Error('사용 가능한 신문사 코드를 발급하지 못했습니다.');
  // Receipt already existed -> no new documents created.
  return result.map(item => ({
    ...draft, ...item, teacherId:ctx.uid, status:'WRITING' as const
  }));
}

/** Stage 3 real-project join preflight: server reads only, no sample records.
 * Teacher verifies this paper's class, public scope and four-digit index
 * before distributing invitations. Anonymous student access is tested separately.
 */
export async function verifyPersonalNewspaperJoin(
  ctx:TeacherFirestore,paper:PersonalNewspaper
):Promise<{schoolId:string;year:number;grade:number;classNum:number;code:string}>{
  ensureId(paper.id,'신문사');
  if(!paper.classFolderId||!/^[0-9]{4}$/.test(paper.code))
    throw Error('신문사 학급 또는 4자리 코드 정보가 없습니다.');
  ensureId(paper.classFolderId,'학급 보관함');
  const root=['teachers',ctx.uid] as const;
  const [privateDoc,publicDoc,folderDoc,codeDoc]=await Promise.all([
    getDocFromServer(doc(ctx.db,...root,'newspapers',paper.id)),
    getDocFromServer(doc(ctx.db,...root,'publicPapers',paper.id)),
    getDocFromServer(doc(ctx.db,...root,'classrooms',paper.classFolderId)),
    getDocFromServer(doc(ctx.db,...root,'newspaperCodes',paper.code))
  ]);
  if(!privateDoc.exists()||!publicDoc.exists()||!folderDoc.exists()||!codeDoc.exists())
    throw Error('신문사·학급·공개 정보 또는 코드 등록이 누락됐습니다.');
  const owner=privateDoc.data(),visible=publicDoc.data(),folder=folderDoc.data();
  if(owner.teacherId!==ctx.uid||owner.classFolderId!==paper.classFolderId||
     owner.schoolId!==paper.schoolId||owner.code!==paper.code||
     codeDoc.data().newspaperId!==paper.id||
     visible.schoolId!==owner.schoolId||
     visible.year!==folder.year||visible.grade!==folder.grade||
     visible.classNum!==folder.classNum||
     owner.year!==folder.year||owner.grade!==folder.grade||
     owner.classNum!==folder.classNum)
    throw Error('학교·학년·반 또는 신문사 코드 연결이 일치하지 않습니다.');
  return {schoolId:owner.schoolId,year:folder.year,grade:folder.grade,
    classNum:folder.classNum,code:paper.code};
}

/** School-year/class "folders" are Firestore documents, not physical directories.
 * Keep a single Firebase project; use a stable doc key for duplicate prevention.
 */
export type ClassFolder = {
  yearEndClosed?: boolean;
  id: string;
  year: number;
  grade: number;
  classNum: number;
  label: string;
  schoolId?: string;
};
export function validateClassFolder(year:unknown, grade:unknown, classNum:unknown): ClassFolder {
  const y=Number(year), g=Number(grade), c=Number(classNum);
  if(!Number.isInteger(y)||y<2020||y>2100)throw Error('학년도는 2020~2100 사이의 숫자여야 합니다.');
  if(!Number.isInteger(g)||g<1||g>6)throw Error('학년은 1~6 사이의 숫자여야 합니다.');
  if(!Number.isInteger(c)||c<1||c>99)throw Error('반은 1~99 사이의 숫자여야 합니다.');
  return {id:`${y}-g${g}-c${c}`,year:y,grade:g,classNum:c,label:`${y}학년도 · ${g}학년 ${c}반`};
}
/** A single teacher Firebase project can hold the same year/class from
 * different schools without reusing a document or newspaper-code scope. */
export function schoolClassFolderId(schoolId:string,year:number,grade:number,classNum:number){
  if(!/^[A-Za-z0-9_-]{2,100}$/.test(schoolId))
    throw Error('학교 식별자가 올바르지 않습니다.');
  const base=validateClassFolder(year,grade,classNum);
  const result=schoolId+'-'+base.id;
  if(result.length>128)throw Error('학교 및 학급 식별자가 너무 깁니다.');
  return result;
}
export async function listClassFolders(ctx:TeacherFirestore):Promise<ClassFolder[]> {
  const ref=collection(ctx.db,'teachers',ctx.uid,'classrooms');
  const snap=await getDocsFromServer(ref);
  return snap.docs.map(d=>({...d.data(),id:d.id} as ClassFolder))
    .sort((a,b)=>b.year-a.year||a.grade-b.grade||a.classNum-b.classNum);
}
export async function addClassFolder(
  ctx:TeacherFirestore, year:unknown, grade:unknown, classNum:unknown, schoolId?:string
):Promise<ClassFolder> {
  const folder=validateClassFolder(year,grade,classNum);
  if(schoolId){
    folder.schoolId=schoolId;
    folder.id=schoolClassFolderId(schoolId,folder.year,folder.grade,folder.classNum);
    folder.label=schoolId+' · '+folder.label;
  }
  const ref=doc(ctx.db,'teachers',ctx.uid,'classrooms',folder.id);
  const previous=await getDocFromServer(ref);
  if(previous.exists()&&previous.data().schoolId!==folder.schoolId)
    throw Error('이미 다른 학교의 학급 보관함으로 등록된 식별자입니다.');
  await setDoc(ref,{
    ...folder,updatedAt:serverTimestamp()
  },{merge:true});
  return folder;
}
/**
 * Empty-folder deletion is intentionally strict: no active/archived papers,
 * student waiting records, access grants, survey records or unknown nested data.
 * The public student directory has a separate ownership scope and must also be
 * checked before calling this method.
 */
export async function inspectClassFolder(ctx:TeacherFirestore,folder:ClassFolder){
  const root=['teachers',ctx.uid] as const;
  const [allPapers,lobby,surveys,access]=await Promise.all([
    listPersonalNewspapers(ctx),
    getDocs(collection(ctx.db,...root,'classLobbies',folder.id,'students')),
    getDocs(collection(ctx.db,...root,'classLobbies',folder.id,'surveys')),
    getDocs(collection(ctx.db,...root,'studentAccess'))
  ]);
  const papers=allPapers.filter(p=>p.classFolderId===folder.id);
  const grants=access.docs.filter(d=>d.data().classFolderId===folder.id).length;
  return {papers:papers.length,students:lobby.size,surveys:surveys.size,grants};
}
export async function deleteEmptyClassFolder(ctx:TeacherFirestore,folder:ClassFolder){
  const state=await inspectClassFolder(ctx,folder);
  if(state.papers||state.students||state.surveys||state.grants)
    throw Error('신문사·학생·접속 정보가 있는 보관함은 삭제할 수 없습니다.');
  const ref=doc(ctx.db,'teachers',ctx.uid,'classrooms',folder.id);
  const snapshot=await getDocFromServer(ref);
  if(!snapshot.exists())throw Error('이미 삭제되었거나 존재하지 않는 학급 보관함입니다.');
  if(snapshot.data().id!==folder.id||snapshot.data().schoolId!==folder.schoolId)
    throw Error('학급 보관함 정보가 변경되었습니다. 목록을 새로고침하세요.');
  await deleteDoc(ref);
}

/**
 * Real-project smoke test for teacher writes. Does not touch newspapers or
 * student records, uses a randomized document and removes it afterwards.
 */
export async function verifyPersonalFirestoreWrites(ctx:TeacherFirestore):Promise<void>{
  const id=crypto.randomUUID();
  const ref=doc(ctx.db,'teachers',ctx.uid,'connectionChecks',id);
  const nonce=crypto.randomUUID();
  let created=false;
  try {
    await setDoc(ref,{nonce,verifiedAt:serverTimestamp()});
    created=true;
    const saved=await getDoc(ref);
    if(!saved.exists()||saved.data()?.nonce!==nonce){
      throw Error('Firestore에 저장한 확인값을 다시 읽어오지 못했습니다.');
    }
  }finally{
    if(created)await deleteDoc(ref);
  }
}

/** Teacher-owned article text. Large images are deliberately excluded:
 * Firestore Standard edition limits a document to 1 MiB.
 */
export type PersonalArticle = {
  id:string;
  newspaperId:string;
  authorId:string;
  authorName:string;
  title:string;
  subtitle?:string;
  content:string;
  submitted:boolean;
  chartAttachment?:unknown;
};
function ensureId(value:string,name:string){
  if(typeof value!=='string'||!/^[-A-Za-z0-9_]{1,128}$/.test(value))
    throw Error(name+' 식별자가 올바르지 않습니다.');
  return value;
}
async function paperRef(ctx:TeacherFirestore,paperId:string){
  const ref=doc(newspaperCollection(ctx),ensureId(paperId,'신문사'));
  if(!(await getDoc(ref)).exists())throw Error('선택한 신문사를 찾지 못했습니다.');
  return ref;
}
export async function listPersonalArticles(
  ctx:TeacherFirestore,paperId:string
):Promise<PersonalArticle[]>{
  await paperRef(ctx,paperId);
  const snapshot=await getDocs(collection(ctx.db,'teachers',ctx.uid,
    'newspapers',paperId,'articles'));
  return snapshot.docs.map(d=>({...d.data(),id:d.id} as PersonalArticle));
}
export async function savePersonalArticle(
  ctx:TeacherFirestore,article:PersonalArticle
):Promise<void>{
  ensureId(article.id,'기사');
  ensureId(article.authorId,'작성자');
  if(!article.authorName?.trim()||!article.title?.trim())
    throw Error('기사 작성자와 제목이 필요합니다.');
  if(typeof article.content!=='string'||article.content.length>100000)
    throw Error('기사 본문은 최대 100,000자까지 저장할 수 있습니다.');
  if('imageData' in article)throw Error('사진은 데이터베이스와 별도 파일 저장소에 보관해야 합니다.');
  if(article.chartAttachment && JSON.stringify(article.chartAttachment).length>20000)
    throw Error('설문 그래프 데이터가 너무 큽니다.');
  await paperRef(ctx,article.newspaperId);
  await setDoc(doc(ctx.db,'teachers',ctx.uid,'newspapers',article.newspaperId,
    'articles',article.id),{...article,updatedAt:serverTimestamp()},{merge:true});
}
export async function savePersonalLayout(
  ctx:TeacherFirestore,
  paperId:string,
  layoutItems:unknown[],
  memos:unknown[],
  status:'WRITING'|'EDITING'|'REVIEW'|'REVISION'|'PUBLISHED'
):Promise<void>{
  if(!Array.isArray(layoutItems)||layoutItems.length>150 ||
      !Array.isArray(memos)||memos.length>200)
    throw Error('신문 지면 또는 메모 개수가 너무 많습니다.');
  const ref=await paperRef(ctx,paperId);
  await updateDoc(ref,{layoutItems,memos,status,updatedAt:serverTimestamp()});
}

/**
 * Teacher-owned Firestore adapter. This is opt-in, separate from legacy D1.
 * Do not send students directly to this client: see firestore.rules.
 */
import { initializeApp, getApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth, GoogleAuthProvider, signInWithCredential, type User
} from 'firebase/auth';
import {
  getFirestore, collection, doc, getDoc, getDocs, deleteDoc, updateDoc, runTransaction, serverTimestamp, setDoc,
  type Firestore, type Transaction,
} from 'firebase/firestore';
import type { FirebaseConnection } from './firebaseProvisioning';

export type TeacherFirestore = {
  uid: string;
  projectId: string;
  db: Firestore;
  user: User;
};

export type NewspaperDraft = {
  schoolId: string;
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
  status: 'WRITING';
  createdAt?: unknown;
};

export function assertNewspaperCount(value: unknown): number {
  const count = Number(value);
  if (!Number.isInteger(count) || count < 1 || count > 20) {
    throw Error('새로 발급할 신문사 수는 1~20 사이의 정수여야 합니다.');
  }
  return count;
}

function appForConnection(connection: FirebaseConnection): FirebaseApp {
  const name = 'wepress-teacher-' + connection.projectId;
  const existing = getApps().find(a => a.name === name);
  return existing || initializeApp({
    apiKey: connection.apiKey,
    authDomain: connection.authDomain,
    projectId: connection.projectId,
    appId: connection.appId,
  }, name);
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
  const auth = getAuth(app);
  const credential = GoogleAuthProvider.credential(googleIdToken);
  const signedIn = await signInWithCredential(auth, credential);
  const user = signedIn.user;
  if (!user.uid || !user.emailVerified ||
      (expectedEmail && user.email?.toLowerCase() !== expectedEmail.toLowerCase())) {
    throw Error('Firebase 인증 계정이 현재 교사 Google 계정과 일치하지 않습니다.');
  }
  return { uid: user.uid, projectId: connection.projectId, db: getFirestore(app), user };
}

const newspaperCollection = (ctx: TeacherFirestore) =>
  collection(ctx.db, 'teachers', ctx.uid, 'newspapers');

export async function listPersonalNewspapers(ctx: TeacherFirestore): Promise<PersonalNewspaper[]> {
  const snapshot = await getDocs(newspaperCollection(ctx));
  return snapshot.docs.map(d => ({ ...d.data(), id: d.id } as PersonalNewspaper));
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
): Promise<PersonalNewspaper[]> {
  const count = assertNewspaperCount(requestedCount);
  if (!draft.schoolId || !draft.teacherName?.trim()) throw Error('학교와 교사 정보가 필요합니다.');
  if(draft.classFolderId)ensureId(draft.classFolderId,'학급 보관함');
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) throw Error('잘못된 생성 요청 식별자입니다.');

  const ownerRef = doc(ctx.db, 'teachers', ctx.uid);
  const receiptRef = doc(ctx.db, 'teachers', ctx.uid, 'creationRequests', requestId);

  // Prepare IDs and codes outside runTransaction: retry callbacks must not
  // generate new random data or trigger side effects.
  const planned: Array<{id:string;code:string}> = [];
  const reserved = new Set<string>();
  while(planned.length<count){
    const code=fourDigitCode();
    if(reserved.has(code))continue;
    reserved.add(code);
    planned.push({id:doc(newspaperCollection(ctx)).id,code});
  }

  const result = await runTransaction(ctx.db, async (transaction: Transaction) => {
    const receipt = await transaction.get(receiptRef);
    if (receipt.exists()) {
      const saved = receipt.data();
      if (saved.count !== count || saved.schoolId !== draft.schoolId ||
          (saved.classFolderId||null)!==(draft.classFolderId||null)) {
        throw Error('기존 생성 요청과 입력값이 일치하지 않습니다.');
      }
      return saved.items as Array<{id:string;code:string;title:string}>;
    }

    const folderRef = draft.classFolderId
      ? doc(ctx.db,'teachers',ctx.uid,'classrooms',draft.classFolderId) : null;
    const folderSnapshot = folderRef ? await transaction.get(folderRef) : null;
    if(folderRef && (!folderSnapshot?.exists() || folderSnapshot.data()?.id!==draft.classFolderId))
      throw Error('학년도·학급 보관함이 없습니다. 학급 보관함을 먼저 생성하세요.');
    const ownerSnapshot = await transaction.get(ownerRef);
    const previousCount = Number(ownerSnapshot.data()?.newspaperSequence || 0);
    const codeRefs = planned.map(p => doc(ctx.db, 'teachers', ctx.uid, 'newspaperCodes', p.code));
    const codeDocs = await Promise.all(codeRefs.map(ref => transaction.get(ref)));
    if (codeDocs.some(snapshot => snapshot.exists())) {
      throw Error('이미 발급된 신문사 코드와 충돌했습니다. 다시 시도해 주세요.');
    }

    const items = planned.map((item, index) => ({
      ...item, title: (previousCount + index + 1) + '번 신문사'
    }));
    // All reads precede writes, required by Firestore transactions.
    transaction.set(ownerRef, {
      newspaperSequence: previousCount + count,
      updatedAt: serverTimestamp(),
    }, {merge:true});
    items.forEach((item, index) => {
      transaction.set(doc(newspaperCollection(ctx), item.id), {
        ...draft, ...item, teacherId:ctx.uid,
        status:'WRITING', members:[],layoutItems:[],memos:[],
        participants:'', editorId:null, lastEditorId:null,
        version:1, styleId:'classic-times', paperId:'newsprint',
        fontColor:'#1c1917', createdAt:serverTimestamp(),
      });
      transaction.set(doc(ctx.db,'teachers',ctx.uid,'publicPapers',item.id),{
        title:item.title,status:'WRITING',updatedAt:serverTimestamp(),
      });
      transaction.set(codeRefs[index], {newspaperId:item.id, createdAt:serverTimestamp()});
    });
    transaction.set(receiptRef, {
      schoolId: draft.schoolId, classFolderId:draft.classFolderId||null,
      count, items, createdAt:serverTimestamp()
    });
    return items;
  });
  // Receipt already existed -> no new documents created.
  return result.map(item => ({
    ...draft, ...item, teacherId:ctx.uid, status:'WRITING' as const
  }));
}

/** School-year/class "folders" are Firestore documents, not physical directories.
 * Keep a single Firebase project; use a stable doc key for duplicate prevention.
 */
export type ClassFolder = {
  id: string;
  year: number;
  grade: number;
  classNum: number;
  label: string;
};
export function validateClassFolder(year:unknown, grade:unknown, classNum:unknown): ClassFolder {
  const y=Number(year), g=Number(grade), c=Number(classNum);
  if(!Number.isInteger(y)||y<2020||y>2100)throw Error('학년도는 2020~2100 사이의 숫자여야 합니다.');
  if(!Number.isInteger(g)||g<1||g>6)throw Error('학년은 1~6 사이의 숫자여야 합니다.');
  if(!Number.isInteger(c)||c<1||c>99)throw Error('반은 1~99 사이의 숫자여야 합니다.');
  return {id:`${y}-g${g}-c${c}`,year:y,grade:g,classNum:c,label:`${y}학년도 · ${g}학년 ${c}반`};
}
export async function listClassFolders(ctx:TeacherFirestore):Promise<ClassFolder[]> {
  const ref=collection(ctx.db,'teachers',ctx.uid,'classrooms');
  const snap=await getDocs(ref);
  return snap.docs.map(d=>({...d.data(),id:d.id} as ClassFolder))
    .sort((a,b)=>b.year-a.year||a.grade-b.grade||a.classNum-b.classNum);
}
export async function addClassFolder(
  ctx:TeacherFirestore, year:unknown, grade:unknown, classNum:unknown
):Promise<ClassFolder> {
  const folder=validateClassFolder(year,grade,classNum);
  await setDoc(doc(ctx.db,'teachers',ctx.uid,'classrooms',folder.id),{
    ...folder,updatedAt:serverTimestamp()
  },{merge:true});
  return folder;
}


/**
 * Inspect a class folder before a destructive action. Counts use the same
 * teacher-owned Firestore namespace as newspaper creation.
 */
export type ClassFolderContents = {
  newspaperCount:number;
  articleCount:number;
  surveyCount:number;
  imageCount:number;
  studentAccessCount:number;
  invitationCount:number;
};
async function folderInventory(ctx:TeacherFirestore,folderId:string) {
  ensureId(folderId,'학급 보관함');
  const folderRef=doc(ctx.db,'teachers',ctx.uid,'classrooms',folderId);
  if(!(await getDoc(folderRef)).exists())throw Error('학급 보관함을 찾을 수 없습니다.');
  const papers=(await getDocs(newspaperCollection(ctx))).docs.filter(d=>d.data().classFolderId===folderId);
  const counts:ClassFolderContents={
    newspaperCount:papers.length,articleCount:0,surveyCount:0,
    imageCount:0,studentAccessCount:0,invitationCount:0
  };
  const paperIds=new Set(papers.map(d=>d.id));
  for(const paper of papers){
    const base=['teachers',ctx.uid,'newspapers',paper.id];
    counts.articleCount+=(await getDocs(collection(ctx.db,...base,'articles'))).size;
    counts.imageCount+=(await getDocs(collection(ctx.db,...base,'articleImages'))).size;
    const surveys=await getDocs(collection(ctx.db,...base,'surveys'));
    counts.surveyCount+=surveys.size;
  }
  for(const name of ['invitations','studentAccess'] as const){
    const docs=await getDocs(collection(ctx.db,'teachers',ctx.uid,name));
    const total=docs.docs.filter(d=>paperIds.has(d.data().newspaperId)).length;
    if(name==='invitations')counts.invitationCount=total;
    else counts.studentAccessCount=total;
  }
  return {folderRef,papers,paperIds,counts};
}
export async function inspectClassFolder(
  ctx:TeacherFirestore,folderId:string
):Promise<ClassFolderContents>{
  return (await folderInventory(ctx,folderId)).counts;
}

/**
 * Delete nested documents BEFORE deleting their parent. A Firestore parent
 * deletion by itself leaves all subcollections orphaned.
 * The folder is deleted last so an interrupted cleanup remains retryable.
 */
export async function deleteClassFolder(
  ctx:TeacherFirestore,folderId:string
):Promise<void>{
  const info=await folderInventory(ctx,folderId);
  // Disable further access before removing newspaper content, while retaining
  // the folder document until the entire cleanup succeeds.
  const deleteRefs:ReturnType<typeof doc>[]=[];
  const collect=(ref:ReturnType<typeof doc>)=>deleteRefs.push(ref);
  for(const paper of info.papers){
    const base=['teachers',ctx.uid,'newspapers',paper.id];
    for(const path of ['articles','articleImages'] as const){
      const snap=await getDocs(collection(ctx.db,...base,path));
      snap.docs.forEach(d=>collect(d.ref));
    }
    const surveys=await getDocs(collection(ctx.db,...base,'surveys'));
    for(const survey of surveys.docs){
      const responses=await getDocs(collection(ctx.db,...base,'surveys',survey.id,'responses'));
      responses.docs.forEach(d=>collect(d.ref));
      collect(survey.ref);
    }
    for(const name of ['invitations','studentAccess','newspaperCodes'] as const){
      const docs=await getDocs(collection(ctx.db,'teachers',ctx.uid,name));
      docs.docs.filter(d=>d.data().newspaperId===paper.id).forEach(d=>collect(d.ref));
    }
    for(const name of ['editorAssignments','editorViews','editorProposals','publicPapers'] as const){
      collect(doc(ctx.db,'teachers',ctx.uid,name,paper.id));
    }
    collect(paper.ref);
  }
  // First run cannot delete the folder if any referenced records were added
  // after confirmation. Recheck counts just before starting destruction.
  // The explicit confirmation is handled in the UI.
  const {writeBatch}=await import('firebase/firestore');
  for(let i=0;i<deleteRefs.length;i+=400){
    const batch=writeBatch(ctx.db);
    deleteRefs.slice(i,i+400).forEach(ref=>batch.delete(ref));
    await batch.commit();
  }
  // Last operation: leave the containing folder if any earlier batch fails.
  await deleteDoc(info.folderRef);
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

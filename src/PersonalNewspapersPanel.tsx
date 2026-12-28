import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Plus, Trash2 } from 'lucide-react';
import {collection,onSnapshot,documentId,query,where,getCountFromServer,doc,getDoc,updateDoc,serverTimestamp} from 'firebase/firestore';
import {loadEditorialSnapshot} from './lib/personalEditorial';
import {createNewspaperSlots,migrateToSlots} from './lib/personalSlots';
import {buildSharedPreview} from './lib/personalSharedPreview';
import {
  connectTeacherFirestore, listPersonalNewspapers, createPersonalNewspapers, listClassFolders, addClassFolder,
  verifyPersonalNewspaperJoin, isActivePersonalNewspaper, managePersonalNewspaper, schoolClassFolderId, newspaperOrder,
  inspectClassFolder, deleteEmptyClassFolder,
  type PersonalNewspaper, type ClassFolder,
} from './lib/personalFirestore';
import {sameLink,storageFailure,type StorageHealth} from './lib/teacherStorage';
import { getFirebaseConnection } from './lib/firebaseProvisioning';

import PersonalNewspaperReview from './PersonalNewspaperReview';
import YearEndCleanup from './YearEndCleanup';
import TeacherClassLobby from './TeacherClassLobby';
import {inspectOwnTeacherRoom} from './lib/teacherRoomDirectory';
import {currentSchoolYear} from './lib/teacherRecentClasses';


/** Projection window contains only numbered newsroom titles and 4-digit codes,
 * never credentials, student data, or private Firebase document content. */
function renderStudentCodes(win:Window,rows:PersonalNewspaper[],classLabel:string){
  try{
    const doc=win.document;
    if(!doc.getElementById('wepress-projector-grid')){
      doc.open();
      doc.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>WePress · 신문사 입장 코드</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#101012;color:#fff;font-family:system-ui,'Malgun Gothic',sans-serif}
header{padding:clamp(18px,2.5vw,40px);display:flex;align-items:center;gap:20px;flex-wrap:wrap;background:#19191d}
h1{font-size:clamp(27px,3.2vw,64px);margin:0;font-weight:900}header p{font-size:clamp(14px,1.5vw,26px);color:#d0d0d4;margin:6px 0 0}
.toolbar{margin-left:auto;display:flex;gap:10px}
button{font:700 15px system-ui;border:1px solid #72727e;background:#292932;color:white;border-radius:10px;padding:12px 18px;cursor:pointer}
main{padding:clamp(14px,2vw,32px)}#wepress-projector-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));gap:clamp(14px,2vw,28px)}
.paper{border:3px solid #eab308;border-radius:22px;padding:clamp(22px,3vw,50px);background:#050505;text-align:center;min-height:250px;display:flex;flex-direction:column;justify-content:center;gap:10px}
.name{font-size:clamp(30px,3.6vw,70px);font-weight:900;color:#fff;line-height:1.2}.code{font-size:clamp(80px,10vw,170px);font-weight:950;letter-spacing:.13em;font-variant-numeric:tabular-nums;color:#fde047;line-height:1.2;white-space:nowrap}
footer{text-align:center;padding:24px;color:#b5b5bd;font-size:clamp(15px,1.5vw,25px)}
@media(max-width:540px){.code{font-size:clamp(58px,16vw,105px)}}
@media print{body{background:white;color:black}.toolbar{display:none}.paper{break-inside:avoid}.name{color:#111}}
</style></head><body><header><div><h1>신문사 입장 코드</h1><p id="wepress-projector-class"></p></div><div class="toolbar"><button id="wepress-projector-fullscreen" type="button">전체 화면</button></div></header><main><div id="wepress-projector-grid"></div></main><footer>선생님의 승인을 받은 뒤, 자신의 신문사 코드를 입력하세요.</footer>
<script>document.getElementById('wepress-projector-fullscreen').addEventListener('click',function(){if(document.fullscreenElement){document.exitFullscreen()}else{document.documentElement.requestFullscreen().catch(function(){})}});</script></body></html>`);
      doc.close();
    }
    const grid=doc.getElementById('wepress-projector-grid');
    if(!grid)return;
    const title=doc.getElementById('wepress-projector-class');
    if(title)title.textContent=classLabel;
    grid.replaceChildren();
    for(const paper of [...rows].sort(newspaperOrder)){
      if(paper.status==='PUBLISHED'||!isActivePersonalNewspaper(paper))continue;
      if(!/^\d{4}$/.test(String(paper.code||'')))continue;
      const box=doc.createElement('section');box.className='paper';
      const name=doc.createElement('div');name.className='name';
      name.textContent=paper.title||'신문사';
      const code=doc.createElement('div');code.className='code';
      code.textContent=String(paper.code);
      box.append(name,code);grid.append(box);
    }
  }catch{/* A closed or navigated window should never interrupt newspaper creation. */}
}

import {TeacherDeskNav,useDeskAlerts,recommendedTab,readTab,type ClassSummary,type DeskTab,SoundChoice} from './TeacherDesk';
import PersonalClassFolders from './PersonalClassFolders';
import PaperThumbnail from './PaperThumbnail';
export default function PersonalNewspapersPanel({
  session,showToast,reportHealth,area,setArea,rulesWarning,
}:{
  area:string;setArea:(name:string)=>void;rulesWarning:boolean;
  reportHealth:(health:StorageHealth)=>void;
  session:{
    userId:string;googleCredential?:string;googleEmail?:string;
    schoolId:string;schoolName?:string;name:string;teacherType:string;year?:number;grade?:number|null;
    classNum?:number|null;grades?:number[];subjects?:string[];
  };
  showToast:(message:string,kind:string)=>void;
}){
  const [link]=useState(()=>getFirebaseConnection(session.userId));
  const [ready,setReady]=useState(false);
  const [papers,setPapers]=useState<PersonalNewspaper[]>([]);
  const [folders,setFolders]=useState<ClassFolder[]>([]);
  const [folderYearFilter,setFolderYearFilter]=useState('all');
  const [cleanupFolder,setCleanupFolder]=useState<ClassFolder|null>(null);
  const [folderActionBusy,setFolderActionBusy]=useState<string|null>(null);
  const [folderDiagnostic,setFolderDiagnostic]=useState<Record<string,string>>({});
  const [folderContents,setFolderContents]=useState<Record<string,{papers:number;students:number;surveys:number;grants:number}>>({});
  const selectedYear=session.year||currentSchoolYear();
  const folderSelectionKey=['wepress-teacher-folder-v2',session.userId,link?.projectId,session.schoolId,selectedYear,session.teacherType,session.grade,session.classNum].join(':');
  const [selectedFolder,setSelectedFolder]=useState(()=>{
    try{return sessionStorage.getItem(folderSelectionKey)||'';}catch{return '';}
  });
  useEffect(()=>{
    try{
      if(selectedFolder)sessionStorage.setItem(folderSelectionKey,selectedFolder);
    }catch{/* storage access not available */}
  },[folderSelectionKey,selectedFolder]);
  const [count,setCount]=useState('');
  const [busy,setBusy]=useState(false);
  const [joinCheckBusy,setJoinCheckBusy]=useState<string|null>(null);
  const [managementBusy,setManagementBusy]=useState<string|null>(null);
  const [addingFolder,setAddingFolder]=useState(false);
  const [showArchived,setShowArchived]=useState(false);
  const [joinCheckResult,setJoinCheckResult]=useState<Record<string,string>>({});
  const [reviewPaper,setReviewPaper]=useState<PersonalNewspaper|null>(null);
  const reviewPath=()=>window.location.hash.match(/^#\/teacher\/review\/([A-Za-z0-9_-]{1,128})$/)?.[1]||'';
  useEffect(()=>{
    const syncReview=()=>{
      const id=reviewPath();
      setReviewPaper(previous=>{
        if(previous?.id===id)return previous;
        return papers.find(p=>p.id===id&&p.classFolderId===selectedFolder)||null;
      });
    };
    syncReview();
    window.addEventListener('popstate',syncReview);
    window.addEventListener('hashchange',syncReview);
    return ()=>{
      window.removeEventListener('popstate',syncReview);
      window.removeEventListener('hashchange',syncReview);
    };
  },[papers,selectedFolder]);
  const openReview=(paper:PersonalNewspaper)=>{
    if(managementBusy||busy)return;
    if(reviewPaper){showToast('먼저 열어 둔 신문으로 돌아가 작업을 마치고 신문사 목록으로 나와 주세요.','info');return;}
    const target=requests.includes(paper.id)?'news':tab;
    setReviewTab(target);choose(target);window.scrollTo(0,0);
    const path='#/teacher/review/'+paper.id;
    if(window.location.hash!==path)window.history.pushState({wepressReview:paper.id,deskReview:target},'',path);
    setReviewPaper(paper);
  };
  const closeReview=()=>{
    window.scrollTo(0,0);
    if(window.history.state?.wepressReview&&window.location.hash.startsWith('#/teacher/review/')){
      window.history.back();
    }else{
      window.history.replaceState({wepressStep:'#/teacher'},'','#/teacher');
      setReviewPaper(null);
    }
  };
  const pendingRef=useRef<string|null>(null);
  const projectorRef=useRef<Window|null>(null);
  const openProjector=(items:PersonalNewspaper[],label:string,focus=true)=>{
    let popup=projectorRef.current;
    if(!popup||popup.closed){
      popup=window.open('','wepress-classroom-codes','width=1440,height=900');
      if(!popup){
        showToast('새 창이 차단되었습니다. 팝업을 허용하거나 [학생용 코드 화면 열기]를 눌러주세요.','info');
        return null;
      }
      projectorRef.current=popup;
    }
    renderStudentCodes(popup,items,label);
    if(focus)popup.focus();
    return popup;
  };

  const refreshSeqRef=useRef(0);
  const connect=useCallback(async()=>{
    const connection=getFirebaseConnection(session.userId);
    if(!sameLink(connection,link))throw Error('저장 공간이 변경됐습니다. 새로고침해 주세요.');
    if(!connection||connection.status!=='READY')
      throw Error('개인 데이터베이스의 보안 설정을 먼저 완료해 주세요.');
    if(!session.googleCredential)
      throw Error('교사 Google 로그인이 필요합니다.');
    return connectTeacherFirestore(connection,session.googleCredential,session.googleEmail);
  },[session.userId,session.googleCredential,session.googleEmail,link]);
  const refresh=useCallback(async()=>{
    const seq=++refreshSeqRef.current;
    setBusy(true);
    try{
      const ctx=await connect();
      if(seq!==refreshSeqRef.current)return;
      let [allPapers,allFolders]=await Promise.all([listPersonalNewspapers(ctx),listClassFolders(ctx)]);
      if(seq!==refreshSeqRef.current||!sameLink(link,getFirebaseConnection(session.userId)))return;
      // Prepare the current homeroom on the first teacher visit.
      // Stable document IDs make this idempotent; it creates no newspapers.
      let entranceFolderId='';
      if(session.grade && session.classNum && session.schoolId) {
        const year=selectedYear;
        entranceFolderId=schoolClassFolderId(session.schoolId,year,session.grade,session.classNum);
        if(!allFolders.some(f=>f.id===entranceFolderId && f.schoolId===session.schoolId)){
          await addClassFolder(ctx,year,session.grade,session.classNum,session.schoolId);
          allFolders=await listClassFolders(ctx);
        }
      }
      if(seq!==refreshSeqRef.current)return;
      setPapers(allPapers.filter(x=>x.schoolId===session.schoolId).sort(newspaperOrder));
      // Show ALL teacher-owned folders in the management list, including older
      // school years and legacy test records. The working selector is restricted
      // to the current school to protect student routing.
      const schoolFolders=allFolders.filter(f=>f.schoolId===session.schoolId);
      setFolders(allFolders);
      setSelectedFolder(previous=>schoolFolders.some(x=>x.id===previous)?previous:
        (schoolFolders.some(x=>x.id===entranceFolderId)?entranceFolderId:schoolFolders[0]?.id||''));
      setReady(true);reportHealth('connected');
    }catch(e:any){
      if(seq!==refreshSeqRef.current)return;
      setReady(false);
      reportHealth(storageFailure(e));
    }finally{
      if(seq===refreshSeqRef.current)setBusy(false);
    }
  },[connect,session.schoolId,session.grade,session.classNum,selectedYear,link,session.userId,reportHealth]);
  useEffect(()=>{
    if(link?.status==='READY')void refresh();
    return ()=>{refreshSeqRef.current++;};
  },[refresh,link]);
  const verifyJoin=async(paper:PersonalNewspaper)=>{
    if(joinCheckBusy)return;
    setJoinCheckBusy(paper.id);
    try{
      const ctx=await connect();
      const status=await verifyPersonalNewspaperJoin(ctx,paper);
      const result=`입장 준비 확인: ${status.year}학년도 ${status.grade}학년 ${status.classNum}반 · 코드 ${status.code}`;
      setJoinCheckResult(previous=>({...previous,[paper.id]:result}));
      showToast(result+' (학생 계정 실제 접속 확인은 별도)','success');
    }catch(e:any){
      setJoinCheckResult(previous=>({...previous,[paper.id]:'점검 실패: '+e.message}));
      showToast('신문사 입장 설정 점검 실패: '+e.message,'error');
    }finally{setJoinCheckBusy(null);}
  };
  const closed=folders.find(f=>f.id===selectedFolder)?.yearEndClosed;
  const selectedPapers=papers.filter(p=>!closed&&p.classFolderId===selectedFolder&&isActivePersonalNewspaper(p));
  const [requests,setRequests]=useState<string[]>([]);
  const requestIds=JSON.stringify(selectedPapers.filter(p=>p.status!=='PUBLISHED').map(p=>p.id).sort());
  useEffect(()=>{
    setRequests([]);
    const ids:string[]=JSON.parse(requestIds);
    if(!ids.length)return;
    let active=true;const stops:Array<()=>void>=[];
    const warn=()=>{if(active)showToast('발간 요청 연결을 확인해 주세요.','error');};
    void connect().then(ctx=>{
      if(!active||!ctx.db)return;
      for(let start=0;start<ids.length;start+=30){
        const batch=ids.slice(start,start+30);
        stops.push(onSnapshot(query(collection(ctx.db,'teachers',ctx.uid,'publicationRequests'),where(documentId(),'in',batch)),snap=>{
          if(active)setRequests(old=>[...old.filter(id=>!batch.includes(id)),...snap.docs.map(d=>d.id)]);
        },warn));
      }
    }).catch(warn);
    return ()=>{active=false;stops.forEach(stop=>stop());};
  },[requestIds,connect]);
  const archivedPapers=papers.filter(p=>p.classFolderId===selectedFolder&&(closed||!isActivePersonalNewspaper(p)));
  useEffect(()=>{
    const popup=projectorRef.current;
    if(popup&&!popup.closed)
      renderStudentCodes(popup,selectedPapers,folders.find(f=>f.id===selectedFolder)?.label||'우리 반');
  },[papers,selectedFolder,folders]);
  const showCodes=()=>openProjector(selectedPapers,folders.find(f=>f.id===selectedFolder)?.label||'우리 반');

  const create=async()=>{
    if(busy)return;
    const amount=Number(count);
    const adding=selectedPapers.length>0;
    if(!count.trim()||!Number.isInteger(amount)||amount<1||amount>20){
      showToast((adding?'추가할':'운영할')+' 신문사 수를 1~20 사이의 숫자로 입력해 주세요.','error');return;
    }
    if(!selectedFolder){showToast('학급을 먼저 선택해 주세요.','error');return;}
    // Open during the actual click/Enter gesture, before any async Firebase call.
    // Browsers otherwise block the automatic projector window.
    const projector=openProjector(selectedPapers,folders.find(f=>f.id===selectedFolder)?.label||'우리 반',false);
    setBusy(true);
    try {
      const ctx=await connect();
      const folder=folders.find(item=>item.id===selectedFolder);
      if(!folder)throw Error('선택한 학급 정보를 찾을 수 없습니다.');
      // Use the server count: multiple teacher sessions may have changed it.
      const live=(await listPersonalNewspapers(ctx))
        .filter(p=>p.schoolId===session.schoolId&&p.classFolderId===selectedFolder&&isActivePersonalNewspaper(p));
      const desired=adding?live.length+amount:amount;
      const remaining=desired-live.length;
      if(desired>20){
        showToast('한 학급에서 운영하는 신문사는 최대 20개입니다. 현재 '+live.length+'개가 있어 '+Math.max(0,20-live.length)+'개까지 추가할 수 있습니다.','error');
        await refresh();
        return;
      }
      if(remaining<=0){
        pendingRef.current=null;
        showToast('현재 '+live.length+'개 신문사가 있습니다. 기존 신문사는 그대로 유지됩니다.','info');
        await refresh();
        return;
      }
      // A receipt makes retries idempotent if the first submission succeeded
      // but its response was lost. No extra confirmation is required.
      const requestId=pendingRef.current||crypto.randomUUID();
      pendingRef.current=requestId;
      const created=await createPersonalNewspapers(ctx,{
        schoolId:session.schoolId,schoolName:session.schoolName,
        classFolderId:folder.id,teacherName:session.name,
        teacherType:session.teacherType,grade:folder.grade,
        classNum:folder.classNum,grades:[folder.grade],subjects:session.subjects,
      },remaining,requestId,Math.max(live.length,...live.map(p=>{
        const match=String(p.title||'').match(/^\s*(\d+)\s*번\s*신문사/);
        return match?Number(match[1]):0;
      })));
      if(created.length!==remaining)throw Error('생성 확인 결과가 요청 수량과 다릅니다.');
      pendingRef.current=null;
      setCount('');
      if(projector&&!projector.closed){
        renderStudentCodes(projector,[...live,...created],folder.label);
        projector.focus();
      }
      await refresh();
      showToast('신문사 '+remaining+'개 '+(adding?'추가':'생성')+' 완료 · 총 '+desired+'개 운영','success');
    }catch(e:any){
      showToast('신문사 '+(adding?'추가':'설정')+' 실패: '+e.message+' · 목록을 확인한 뒤 다시 시도해 주세요.','error');
    }finally{setBusy(false);}
  };
  const [previewBusy,setPreviewBusy]=useState<string|null>(null);
  const prepareStudentEditor=async(paper:PersonalNewspaper)=>{
    if(previewBusy||busy)return;
    setPreviewBusy(paper.id);
    try{
      const ctx=await connect();
      const ref=doc(ctx.db,'teachers',ctx.uid,'publicPapers',paper.id);
      const [snapshot,published]=await Promise.all([
        loadEditorialSnapshot(ctx,paper.id),getDoc(ref)
      ]);
      if(!published.exists()||snapshot.status==='PUBLISHED')
        throw Error('발간된 신문이거나 학생 공유 설정을 확인할 수 없습니다.');
      if(published.data()?.editorPreview?.slots?.length){
        showToast('이미 기본 신문 지면이 공유되어 있습니다. 편집장이 [편집 시작]을 누를 수 있습니다.','info');
        return;
      }
      const slots=snapshot.slots.length?snapshot.slots:
        snapshot.items.length?migrateToSlots(snapshot.items):
        createNewspaperSlots(4);
      const preview=buildSharedPreview(snapshot.articles,snapshot.items,snapshot.design,
        slots,snapshot.version);
      // Teacher explicitly creates the initial 4-slot layout; existing shared
      // designs are never overwritten by this quick-start operation.
      await updateDoc(ref,{editorPreview:preview,sharePreview:true,
        previewUpdatedAt:serverTimestamp()});
      showToast('기본 신문 지면을 편집장에게 공유했습니다. [편집 시작]을 눌러 디자인할 수 있습니다.','success');
    }catch(e:any){
      showToast('편집장 기본 지면 준비 실패: '+(e?.message||String(e)),'error');
    }finally{setPreviewBusy(null);}
  };
  const checkFolderLink=async(folder:ClassFolder)=>{
    if(folderActionBusy)return;
    setFolderActionBusy(folder.id);
    try{
      const route={schoolId:folder.schoolId||'',year:folder.year,grade:folder.grade,classNum:folder.classNum};
      if(!route.schoolId){setFolderDiagnostic(x=>({...x,[folder.id]:'이전 형식의 보관함입니다. 학급 연결 정보가 없어 자동 연결을 변경하지 않습니다.'}));return;}
      const ctx=await connect();
      const contents=await inspectClassFolder(ctx,folder);
      setFolderContents(previous=>({...previous,[folder.id]:contents}));
      const scope=session.teacherType==='SUBJECT'?'GRADE':'CLASS';
      const state=await inspectOwnTeacherRoom(session.googleCredential||'',route,scope);
      const text=state.room
        ? '학생용 연결: '+String(state.room.route.projectId||'프로젝트 확인 필요')+
          ' / '+String(state.room.route.folderId||'보관함 확인 필요')+
          ' · 등록 학생 '+state.studentCount+'명'+
          (state.room.route.folderId===folder.id?' · 이 보관함과 일치':' · 현재 보관함과 불일치')
        : '해당 학교·학년도·학급에 이 교사 명의의 학생용 연결이 없습니다.';
      setFolderDiagnostic(x=>({...x,[folder.id]:text}));
    }catch(e:any){setFolderDiagnostic(x=>({...x,[folder.id]:'연결 정보 조회 실패: '+e.message}));}
    finally{setFolderActionBusy(null);}
  };
  const removeFolder=async(folder:ClassFolder)=>{
    if(folderActionBusy||busy)return;
    setFolderActionBusy(folder.id);
    try{
      if(!folder.schoolId)throw Error('이전 형식의 학급 보관함은 연결 관계를 확인하기 전까지 삭제할 수 없습니다.');
      if(folder.schoolId===session.schoolId&&folder.year===selectedYear&&
         folder.grade===session.grade&&folder.classNum===session.classNum)
        throw Error('현재 로그인한 학급은 운영 중이므로 삭제할 수 없습니다. 다른 이전 학급 보관함을 선택해 주세요.');
      const ctx=await connect();
      const state=await inspectClassFolder(ctx,folder);
      if(state.papers||state.students||state.surveys||state.grants)
        throw Error('신문사 '+state.papers+'개, 학생 '+state.students+'명, 설문 '+state.surveys+'개, 접근 기록 '+state.grants+'건이 있어 삭제할 수 없습니다.');
      // Never delete the storage backing an existing student directory route,
      // even if its currently visible waiting-room roster is empty.
      if(folder.schoolId){
        const route={schoolId:folder.schoolId,year:folder.year,grade:folder.grade,classNum:folder.classNum};
        const [classLink,gradeLink]=await Promise.all([
          inspectOwnTeacherRoom(session.googleCredential||'',route,'CLASS'),
          inspectOwnTeacherRoom(session.googleCredential||'',route,'GRADE')
        ]);
        if([classLink,gradeLink].some(info=>info.room?.route.folderId===folder.id&&(info.room.active||info.studentCount)))
          throw Error('학생용 대기실에 연결된 보관함입니다. 학생 연결을 안전하게 해제하기 전에는 삭제할 수 없습니다.');
      }
      if(!window.confirm(folder.label+' 보관함을 삭제할까요? 신문사·학생·설문 자료가 없는 빈 보관함만 삭제됩니다.'))return;
      await deleteEmptyClassFolder(ctx,folder);
      if(selectedFolder===folder.id)setSelectedFolder('');
      setFolderDiagnostic(x=>{const next={...x};delete next[folder.id];return next;});
      await refresh();
      showToast('빈 학급 보관함을 삭제했습니다.','success');
    }catch(e:any){
      setFolderDiagnostic(x=>({...x,[folder.id]:'삭제할 수 없음: '+e.message}));
      showToast('학급 보관함 삭제 중단: '+e.message,'error');
    }finally{setFolderActionBusy(null);}
  };
  const manage=async(paper:PersonalNewspaper,action:'ARCHIVE'|'DELETE')=>{
    if(managementBusy||busy||reviewPaper?.id===paper.id)return;
    const memberCount=current?.members[paper.id];
    const question=action==='ARCHIVE'
      ? paper.title+'을(를) 보관할까요? 기존 기사와 지면은 보존되지만 학생 코드는 무효화되고 접속이 종료됩니다.'
      : [paper.title+'를 삭제할까요?', '',
          (memberCount?'현재 입장한 '+memberCount+'명은':'이 신문사에 배정된 학생만')+' 학급 승인을 유지한 채 새 코드를 입력하는 화면으로 돌아갑니다.',
          '이 신문사의 코드와 초대 링크는 닫힙니다. 다른 신문사 번호와 코드는 유지됩니다.',
          '저장된 원고와 사진은 [발간·보관]에서 읽을 수 있습니다. 저장하지 않은 작업은 사라질 수 있습니다.'
        ].join('\n');
    if(!window.confirm(question))return;
    setManagementBusy(paper.id);
    try{
      const ctx=await connect();
      const result=await managePersonalNewspaper(ctx,paper.id,action,selectedFolder);
      pendingRef.current=null;
      setPapers(old=>old.map(item=>item.id===paper.id?{...item,status:action==='DELETE'?'DELETED':'ARCHIVED'}:item));
      await refresh();
      showToast(paper.title+(action==='ARCHIVE'?' 보관 완료':' 삭제 목록으로 이동 완료')+
        (result.affectedStudents?' · '+result.affectedStudents+'명 학급 대기실로 이동':''),'success');
    }catch(e:any){showToast('신문사 관리 실패: '+e.message,'error');}
    finally{setManagementBusy(null);}
  };
  const [studentVisit,setStudentVisit]=useState(0);
  const [summary,setSummary]=useState<ClassSummary|null>(null);
  const current=!closed&&summary?.id===selectedFolder?summary:null;
  const alerts=useDeskAlerts(current,'wp-alert:'+session.userId);
  const issued=selectedPapers.filter(p=>p.status==='PUBLISHED');
  const key=folderSelectionKey+':view:'+selectedFolder;
  const [tab,setTab]=useState<DeskTab>('setup');
  const [reviewTab,setReviewTab]=useState<DeskTab>('news');
  const [counts,setCounts]=useState<Record<string,number>>({});
  const [countBusy,setCountBusy]=useState(false);
  const [countError,setCountError]=useState(false);
  const initialized=useRef('');

  const previousScroll=useRef<Record<string,number>>({});
  const summaryReady=current?.ready;
  useEffect(()=>{
    if(!ready||initialized.current===key)return;
    const saved=readTab(key);
    const entry=reviewPath()&&papers.find(p=>p.id===reviewPath()&&p.classFolderId===selectedFolder);
    const fallback=recommendedTab(selectedPapers.length,issued.length,!!closed,current?.waiting.length||0);
    const lastReview=window.history.state?.deskReview==='archive'?'archive':'news';
    setReviewTab(lastReview);
    setTab(saved||(entry?lastReview:fallback));
    if(saved||entry||closed||summaryReady||current?.error||!selectedFolder)initialized.current=key;
  },[key,ready,summaryReady,current?.error]);
  const choose=(next:DeskTab)=>{
    initialized.current=key;
    if(!area)previousScroll.current[tab]=window.scrollY;
    try{sessionStorage.setItem(key,next);}catch{}
    if(next==='students')setStudentVisit(n=>n+1);
    setAddingFolder(false);setArea('');setTab(next);alerts.dismiss();
    requestAnimationFrame(()=>window.scrollTo({top:next===reviewTab&&reviewPaper?previousScroll.current[next]||0:0}));
  };
  const settings=(section:string)=>{
    if(!area)previousScroll.current[tab]=window.scrollY;
    if(section!=='class')setAddingFolder(false);
    initialized.current=key;setArea(section);window.scrollTo(0,0);
  };
  const switchClass=(id:string)=>{
    if(id===selectedFolder)return;
    if(reviewPaper){showToast('편집 중인 신문을 닫은 뒤 학급을 바꿔 주세요.','info');return;}
    setSummary(null);setSelectedFolder(id);setCount('');pendingRef.current=null;
    setShowArchived(false);setCounts({});setCountError(false);previousScroll.current={};
  };
  const refreshCounts=async()=>{
    setCountBusy(true);setCountError(false);
    try{
      const ctx=await connect();
      const result:Record<string,number>={};
      for(let i=0;i<selectedPapers.length;i+=4){
        await Promise.all(selectedPapers.slice(i,i+4).map(async paper=>{
          const ref=collection(ctx.db,'teachers',ctx.uid,'newspapers',paper.id,'articles');
          result[paper.id]=(await getCountFromServer(query(ref,where('submitted','==',true)))).data().count;
        }));
      }
      setCounts(result);
    }catch{setCountError(true);}
    finally{setCountBusy(false);}
  };
  const updatePaper=useCallback((id:string,status:PersonalNewspaper['status'],submitted:number)=>{
    setCounts(old=>old[id]===submitted?old:{...old,[id]:submitted});
    if(status==='PUBLISHED'){
      setPapers(old=>old.map(p=>p.id===id&&p.status!=='PUBLISHED'?{...p,status}:p));
    }
  },[]);
  const editing=reviewPaper&&tab===reviewTab&&!area;
  const showing=(name:DeskTab)=>!area&&tab===name&&!editing;
  const active=folders.find(f=>f.id===selectedFolder);
  const statusLabels={WRITING:'기사 작성 중',EDITING:'편집 중',REVIEW:'교사 검토 대기',REVISION:'수정 요청',PUBLISHED:'발간 완료',ARCHIVED:'보관',DELETED:'삭제 처리'};
  if(!ready)return null;
  return (
    <section className="wp-desk-panel">
      <div className="flex items-center flex-wrap gap-3 justify-between mb-3">
        <div><h1 className="text-xl font-extrabold">{session.name}의 신문 제작실</h1>
          <p className="text-sm text-slate-600">{session.schoolName||session.schoolId}</p></div>
        <div className="flex items-center flex-wrap gap-2">
          <label className="text-xs font-bold">학년도·학급
            <select className="ml-2 border border-slate-300 bg-white rounded-lg p-2 text-sm" value={selectedFolder}
              disabled={busy||!!managementBusy||countBusy||!!reviewPaper||!!folderActionBusy} onChange={e=>switchClass(e.target.value)}>
              {!active&&<option value="">학급 선택</option>}
              {folders.filter(f=>f.schoolId===session.schoolId).map(f=><option value={f.id} key={f.id}>
                {f.year}학년도 · {f.grade}학년 {f.classNum}반{f.yearEndClosed?' (종료)':''}</option>)}
            </select>
          </label>
          <button type="button" onClick={()=>settings('firebase')} className={'desk-health '+(rulesWarning?'inspect':'')}>
            {rulesWarning?'보안 규칙 확인':'✓ Firebase 연결됨'}</button>
          <SoundChoice alerts={alerts}/>
        </div>
      </div>
      <TeacherDeskNav pending={requests.length} tab={tab} settings={!!area} choose={choose} configure={()=>area?choose(tab):settings('class')}
        total={selectedPapers.length} issued={issued.length} summary={current} alerts={alerts} closed={!!closed}/>
      {!!requests.length&&<div role="status" className="wp-new-stories">
        <strong>발간 요청 {requests.length}건</strong>
        {selectedPapers.filter(p=>requests.includes(p.id)).map(p=>
          <button key={p.id} type="button" disabled={!!reviewPaper&&reviewPaper.id!==p.id}
            onClick={()=>{if(reviewPaper){choose(reviewTab);return;}openReview(p);}}>
            {p.title} · {p.status==='REVIEW'?'발간 전 확인':'검토하기'} →</button>)}
        {reviewPaper&&requests.some(id=>id!==reviewPaper.id)&&<span>열어 둔 신문을 닫으면 다른 요청을 볼 수 있어요.</span>}
      </div>}
      {reviewPaper&&!editing&&<div className="desk-resume">
        <span>열어 둔 신문 · {reviewPaper.title}</span>
        <button type="button" onClick={()=>choose(reviewTab)}>작업으로 돌아가기 →</button>
      </div>}
      {area&&<div className="desk-choices mb-3">
        {[['class','학급 보관함'],['firebase','수업용 Firebase'],['drive','Google Drive'],['usage','사용량 확인'],['end','학년말 자료 정리']].map(([id,title])=>
          <button type="button" key={id} aria-pressed={area===id} onClick={()=>settings(id)}>{title}</button>)}
      </div>}
      {area==='class'&&!reviewPaper&&<details className="desk-card mb-3" onToggle={e=>setAddingFolder(e.currentTarget.open)}>
        <summary className="cursor-pointer font-bold">학급 보관함 추가</summary>
        {addingFolder&&link&&<PersonalClassFolders connection={link} session={session} showToast={showToast} onFolderAdded={refresh}/>}
      </details>}
      {(area==='class'||area==='end')&&<>
      <section aria-label="전체 학급 보관함 관리" className="rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="font-bold text-sm text-slate-900">{area==='end'?'학년말 자료 정리':'학급 자료 관리'}</h4>
            <p className="text-xs text-slate-600">이전에 운영한 학급의 신문사와 학생 입장 기록을 살펴보고, 사용하지 않는 자료를 정리할 수 있습니다.</p>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 font-bold">
            학년도
            <select value={folderYearFilter} onChange={e=>setFolderYearFilter(e.target.value)}
              className="min-w-[130px] rounded-lg border border-slate-300 bg-white px-2 py-2">
              <option value="all">전체 학년도</option>
              {[...new Set(folders.map(f=>f.year))].sort((a,b)=>b-a).map(year=>
                <option key={year} value={String(year)}>{year}학년도</option>)}
            </select>
          </label>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 text-xs leading-relaxed">
          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="font-bold text-indigo-900">학급 자료 보관함</p>
            <p className="text-slate-600 mt-1">신문사·기사·편집본 등 학급에서 만든 자료를 보관하는 곳입니다.</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="font-bold text-indigo-900">학생 입장·승인 기록</p>
            <p className="text-slate-600 mt-1">학생이 선생님의 학급을 찾아 입장하고 승인을 받은 기록입니다. 신문 자료와 별도로 관리합니다.</p>
          </div>
        </div>
        <div className="space-y-2 max-h-80 overflow-y-auto">
          {folders.filter(f=>folderYearFilter==='all'||String(f.year)===folderYearFilter).map(folder=>
            <div key={folder.id} className="rounded-lg bg-white border border-slate-200 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-xs text-slate-900 break-words">{folder.label}</p>
                  <p className="text-[11px] text-slate-500">
                    {folder.schoolId===session.schoolId?'현재 학교':'다른 학교·이전 형식'} ·
                    신문사 {papers.filter(p=>p.classFolderId===folder.id).length}개(보관 포함)
                    {folder.yearEndClosed?' · 수업 종료':selectedFolder===folder.id?' · 사용 중':''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {area==='class'&&<button type="button" disabled={busy||!!folderActionBusy||!!reviewPaper||folder.schoolId!==session.schoolId}
                    onClick={()=>{switchClass(folder.id);setArea('');window.scrollTo(0,0);}}
                    className="rounded-lg border border-indigo-200 px-3 py-2 text-xs font-bold text-indigo-900 disabled:opacity-40">
                    {selectedFolder===folder.id?'선택됨':'선택'}
                  </button>}
                  <button type="button" disabled={busy||!!folderActionBusy} onClick={()=>void checkFolderLink(folder)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold disabled:opacity-40">
                    자료·연결 확인
                  </button>
                  {area==='end'?<button type="button" disabled={busy||!!folderActionBusy||!!managementBusy||!!reviewPaper||!!previewBusy||!folder.schoolId||folder.schoolId!==session.schoolId}
                    onClick={()=>setCleanupFolder(folder)}
                    className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950 disabled:opacity-40">
                    학년말 자료 정리
                  </button>:<button type="button" disabled={busy||!!folderActionBusy||!!reviewPaper} onClick={()=>void removeFolder(folder)}
                    className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-800 disabled:opacity-40">
                    비어 있으면 삭제
                  </button>}
                </div>
              </div>
              {folderContents[folder.id]&&<div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-slate-700" aria-label="이 학급에 저장된 자료 현황">
                <span className="rounded bg-slate-100 px-2 py-2">신문사 <strong>{folderContents[folder.id].papers}개</strong></span>
                <span className="rounded bg-slate-100 px-2 py-2">학생 연결 <strong>{folderContents[folder.id].students}건</strong></span>
                <span className="rounded bg-slate-100 px-2 py-2">설문 <strong>{folderContents[folder.id].surveys}개</strong></span>
                <span className="rounded bg-slate-100 px-2 py-2">접속 권한 <strong>{folderContents[folder.id].grants}건</strong></span>
              </div>}
              {folderContents[folder.id]&&papers.some(p=>p.classFolderId===folder.id)&&
                <div className="rounded-lg border border-indigo-100 bg-indigo-50/40 p-2 space-y-1">
                  <p className="text-xs font-bold text-indigo-950">저장된 신문사 목록</p>
                  {papers.filter(p=>p.classFolderId===folder.id).map(p=>
                    <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-800">
                      <span className="break-words">{p.title||'제목 없는 신문사'}</span>
                      <span className="shrink-0 text-slate-600">{!folder.yearEndClosed&&isActivePersonalNewspaper(p)?'운영 중':'보관·종료'}</span>
                    </div>)}
                  <p className="text-[11px] text-slate-600">신문사의 원고·편집 자료는 자동 삭제하지 않습니다. 해당 학교 학급으로 이동해 신문사별로 관리하세요.</p>
                </div>}
              {folderDiagnostic[folder.id]&&<p role="status" className="text-xs text-slate-700 break-all bg-slate-50 p-2 rounded-lg">{folderDiagnostic[folder.id]}</p>}
            </div>)}
          {!folders.length&&<p className="text-xs text-slate-600">등록된 보관함이 없습니다.</p>}
        </div>
        <p className="text-xs text-slate-600">다른 학교의 학급은 해당 학교로 접속한 뒤 선택할 수 있습니다. [자료·연결 확인]에서 저장 자료를 살펴보세요. 신문·학생 기록이 남은 보관함은 바로 삭제되지 않으며, 자료를 먼저 확인하고 정리해야 합니다.</p>
      </section>
      {cleanupFolder&&<YearEndCleanup folder={cleanupFolder} schoolName={session.schoolName||session.schoolId}
        token={session.googleCredential||''} connect={connect} onClose={()=>setCleanupFolder(null)}
        refresh={async()=>{setFolderDiagnostic({});setFolderContents({});await refresh();}}/>}
      {reviewPaper&&<p className="desk-card">신문 편집 화면을 닫은 뒤 학급 자료를 관리할 수 있습니다.</p>}
      {area==='class'&&!!selectedPapers.length&&<details className="desk-card mt-3"><summary className="cursor-pointer font-bold">선택한 학급의 신문사 보관·삭제</summary>
        {selectedPapers.map(p=><div key={p.id} className="mt-2 flex flex-wrap gap-2 items-center text-sm"><strong>{p.title}</strong>
            <button type="button" disabled={!!managementBusy||!!reviewPaper||busy} onClick={()=>void manage(p,'ARCHIVE')}
              className="rounded-lg bg-amber-50 border border-amber-300 text-amber-950 px-2 py-1 text-xs font-bold disabled:opacity-40">
              보관
            </button>
            <button type="button" disabled={!!managementBusy||!!reviewPaper||busy} onClick={()=>void manage(p,'DELETE')}
              className="rounded-lg bg-rose-50 border border-rose-300 text-rose-800 px-2 py-1 text-xs font-bold disabled:opacity-40">
              삭제
            </button>
        </div>)}
      </details>}
      </>}
      {!area&&!editing&&(!active||closed&&tab!=='archive')&&<div className="desk-card">
        <h2>{closed?'수업을 종료한 학급입니다.':'먼저 학급 보관함을 추가해 주세요.'}</h2>
        <button type="button" className="desk-primary" onClick={()=>closed?choose('archive'):settings('class')}>
          {closed?'지난 신문 보기':'학급 보관함 관리'} →</button>
      </div>}
      {active&&!closed&&<>
        {(showing('setup')||showing('students'))&&<div className="desk-banner">
          <div><h2>{tab==='setup'?'우리 반 신문사(모둠)':'학생 관리'}</h2>
            <p>{tab==='setup'?'모둠 수만큼 신문사를 만들고 학생들에게 입장 코드를 안내하세요.':'학생을 승인하면 각자 4자리 코드로 신문사에 들어올 수 있습니다.'}</p>
          </div>
          <div className="flex gap-2 flex-wrap">
            {selectedPapers.some(p=>p.status!=='PUBLISHED')&&<button type="button" className="desk-action" onClick={showCodes}>학생용 코드 화면 열기 ↗</button>}
            <button type="button" className="desk-primary" onClick={()=>choose(tab==='setup'?'students':'news')}>
              {tab==='setup'?'학생 관리':'신문 제작'}로 이동 →</button>
          </div>
        </div>}
        {showing('setup')&&<div className="space-y-3">
          {selectedPapers.length>0&&<div className="desk-codes">
            {selectedPapers.map(p=><div key={p.id}><strong>{p.title}</strong>
              <b>{p.status==='PUBLISHED'?'발간 완료':p.code}</b>
              <div className="desk-code-actions">
                <span>{current?.ready?'입장 '+(current.members[p.id]??0)+'명':'입장 확인 중'}</span>
                <button type="button" aria-label={p.title+' 삭제'} disabled={busy||!!managementBusy||!!previewBusy||reviewPaper?.id===p.id}
                  title={reviewPaper?.id===p.id?'열어 둔 신문을 먼저 닫아 주세요.':p.title+' 삭제'}
                  onClick={()=>void manage(p,'DELETE')}>
                  <Trash2 size={15}/>{managementBusy===p.id?'처리 중…':'삭제'}
                </button>
              </div>
            </div>)}
          </div>}
          <details className="desk-card" open={!selectedPapers.length}>
            <summary className="cursor-pointer font-bold">{selectedPapers.length?'신문사 추가하기':'모둠 신문 만들기'}</summary>
                  <form onSubmit={event=>{event.preventDefault();void create();}}
        className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-sm text-slate-900">
            {selectedPapers.length?'신문사 추가':'신문사 처음 만들기'}
          </div>
          <span className="text-xs font-bold text-indigo-900 bg-white border border-indigo-200 rounded-full px-3 py-1">
            현재 신문사 {selectedPapers.length}개
          </span>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1.5 min-w-[136px] text-xs text-slate-700 font-bold">
            <span>{selectedPapers.length?'추가할 신문사 수':'운영할 신문사 총수'}</span>
            <input type="number" min="1" max={Math.max(1,20-selectedPapers.length)}
              step="1" inputMode="numeric" placeholder="예: 4" value={count}
              disabled={busy||!selectedFolder} required
              onChange={e=>{setCount(e.target.value);pendingRef.current=null;}}
              className="w-32 min-w-0 border border-slate-300 bg-white rounded-lg px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-500"/>
          </label>
          <button type="submit" disabled={busy||!!managementBusy||!selectedFolder||!count.trim()||!Number.isInteger(Number(count))||Number(count)<1||Number(count)>20-selectedPapers.length}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-indigo-800 text-white px-5 py-2.5 text-sm font-bold disabled:opacity-40">
            {selectedPapers.length?<><Plus className="w-4 h-4"/> 신문사 추가</>:'신문사 만들기'}
          </button>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed" aria-live="polite">
          {count.trim()&&Number.isInteger(Number(count))&&Number(count)>0&&Number(count)<=20-selectedPapers.length
            ? (selectedPapers.length
              ? <>기존 <strong>{selectedPapers.length}개</strong> + 추가 <strong>{Number(count)}개</strong> → 총 <strong>{selectedPapers.length+Number(count)}개</strong> 운영</>
              : <>처음 <strong>{Number(count)}개</strong> 만들기 → 총 <strong>{Number(count)}개</strong> 운영</>)
            : selectedPapers.length?'기존 신문사는 그대로 두고 입력한 수만큼 추가합니다. (최대 20개 운영)':'처음 만들 신문사의 전체 개수를 입력하세요. (최대 20개)'}
        </p>
      </form>
          </details>
          <p className="text-sm text-slate-600">1인 1신문 수업은 [학생 관리]에서 학생을 승인한 뒤 일괄 생성할 수 있습니다.</p>
        </div>}
        <div hidden={!showing('students')}>
          <TeacherClassLobby key={selectedFolder} session={session} folder={active} papers={selectedPapers} report={setSummary} visit={studentVisit} refreshPapers={refresh} showToast={showToast}/>
        </div>
      </>}
      {reviewPaper&&<div hidden={!editing}>
        <PersonalNewspaperReview key={reviewPaper.id} session={session} onSummary={updatePaper}
          paper={reviewPaper.status==='DELETED'||folders.some(f=>f.id===reviewPaper.classFolderId&&f.yearEndClosed)?{...reviewPaper,status:'ARCHIVED'}:reviewPaper}
          showToast={showToast} onClose={closeReview} output={reviewTab==='archive'}/>
      </div>}
      {showing('news')&&active&&!closed&&<>
        <div className="desk-banner">
          <div><h2>신문사별 제작 현황</h2><p>제출 수에는 교사 복제본도 포함됩니다. 필요할 때만 새로 확인하세요.</p></div>
          <div className="flex gap-2 flex-wrap">
            <button type="button" disabled={busy||!!reviewPaper} className="desk-action" onClick={refresh}><RefreshCw size={15}/>목록 갱신</button>
            <button type="button" disabled={countBusy||!selectedPapers.length} className="desk-action" onClick={refreshCounts}>{countBusy?'확인 중…':'제출 수 확인'}</button>
            <button type="button" className="desk-primary" onClick={()=>choose('archive')}>발간·보관 →</button>
          </div>
        </div>
        {countError&&<p role="alert">제출 수를 확인하지 못했습니다. 연결을 확인해 주세요.</p>}
        {!selectedPapers.length?<button type="button" className="desk-primary" onClick={()=>choose('setup')}>수업 준비에서 신문사 만들기 →</button>:
        <div className="desk-table"><table>
          <thead><tr><th>신문사</th><th>입장 학생</th><th>제출 원고</th><th>제작 상태</th><th>작업</th></tr></thead>
          <tbody>{selectedPapers.map(p=><tr key={p.id}>
            <th>{p.title}</th><td>{current?.members[p.id]??'–'}명</td><td>{counts[p.id]===undefined?'–':counts[p.id]+'건'}</td>
            <td><span className={'desk-status '+p.status}>{statusLabels[p.status]}</span></td>
            <td><button type="button" className="desk-primary" onClick={()=>openReview(p)}>
              {p.status==='PUBLISHED'?'신문 보기':requests.includes(p.id)?'발간 요청 확인':'원고 검토·발간'}</button></td>
          </tr>)}</tbody>
        </table></div>}
        {!!selectedPapers.length&&<details className="desk-card mt-3"><summary className="cursor-pointer font-bold">신문사별 입장 점검 및 기본 지면 공유</summary>
          {selectedPapers.filter(p=>p.status!=='PUBLISHED').map(p=><div key={p.id} className="mt-3 flex items-center gap-2 flex-wrap text-sm">
            <strong>{p.title}</strong>
                        <button type="button" disabled={busy||!!previewBusy}
              onClick={()=>void prepareStudentEditor(p)}
              title="편집장이 처음 편집할 수 있도록 기본 지면을 공유합니다. 기존 편집본은 덮어쓰지 않습니다."
              className="rounded-lg bg-amber-100 border border-amber-300 text-amber-950 px-2 py-1 text-xs font-bold disabled:opacity-40">
              {previewBusy===p.id?'기본 지면 준비 중…':'편집장 기본 지면 공유'}
            </button>
            <button type="button" disabled={!!joinCheckBusy} onClick={()=>void verifyJoin(p)}
              className="rounded-lg bg-white border border-indigo-200 px-2 py-1 text-xs font-bold disabled:opacity-40">
              {joinCheckBusy===p.id?'점검 중…':'입장 설정 점검'}
            </button>

                        {joinCheckResult[p.id]&&<span role="status" className="text-[11px] text-indigo-900">{joinCheckResult[p.id]}</span>}
          </div>)}
        </details>}
      </>}
      {showing('archive')&&active&&<div className="space-y-3">
        <div className="desk-banner"><div><h2>발간·보관</h2><p>발간한 신문을 열어 인쇄하거나 파일로 저장하세요. 보관하거나 삭제한 신문은 아래 목록에서 읽을 수 있습니다.</p></div>
          {!closed&&<button type="button" className="desk-action" onClick={()=>choose('news')}>신문 제작으로 이동</button>}</div>
        {!issued.length&&!archivedPapers.length&&<p className="desk-card">아직 발간하거나 보관한 신문이 없습니다.</p>}
        <div className="desk-covers">{issued.map(p=><article className="desk-card" key={p.id}>
          <h3 className="font-bold">{p.title}</h3>
          <PaperThumbnail paper={p} connect={connect}/>
          <button type="button" className="desk-primary" onClick={()=>openReview(p)}>인쇄·저장·Drive 백업</button>
        </article>)}</div>
                {archivedPapers.length>0&&<div className="pt-2 border-t border-slate-200">
          <button type="button" onClick={()=>setShowArchived(v=>!v)}
            className="text-xs font-bold text-slate-700 underline">
            {closed?'지난 신문사':'보관·삭제된 신문사'} {archivedPapers.length}개 {showArchived?'접기':'보기'}
          </button>
          {showArchived&&<div className="mt-2 flex flex-wrap gap-2">
            {archivedPapers.map(p=><div key={p.id} className="flex items-center gap-2 rounded-lg border bg-stone-100 px-3 py-2 text-xs text-stone-700">
              <span>{p.title} · {p.status==='DELETED'?'삭제 처리됨':p.status==='PUBLISHED'?'발간 완료':'보관됨'}</span>
              <button type="button" onClick={()=>openReview(p)}
                className="rounded-md bg-white border border-indigo-200 px-2 py-1 font-bold text-indigo-900">지난 신문 보기</button>
            </div>)}
          </div>}
        </div>}
      </div>}
    </section>
  );
}

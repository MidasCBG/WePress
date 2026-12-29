import {CopyEditor} from './CopyEditor';
import {withEdit} from './lib/storyEdit';
import {RightImage,PaperProof} from './PaperProof';
import {cleanCommittedDesign} from './lib/personalEditorWorkspace';
import React,{useCallback,useEffect,useMemo,useState} from 'react';
import {flushSync} from 'react-dom';
import {toJpeg,toPng} from 'html-to-image';
import {authorizePersonalArchive,createEditorialDriveBackup,saveEditorialBackupToDrive,savePublishedImageToDrive,listPersonalDriveArchives,loadPersonalEditorialBackup,downloadPersonalDriveFile,type DriveArchiveFile} from './lib/personalPublicationDrive';
import {collection,doc,getDoc,getDocs,deleteDoc,onSnapshot,updateDoc,serverTimestamp} from 'firebase/firestore';
import {ArrowDown,ArrowUp,CheckCircle2,Printer,RefreshCcw,RotateCcw} from 'lucide-react';
import {connectTeacherFirestore,type PersonalNewspaper} from './lib/personalFirestore';
import {getFirebaseConnection} from './lib/firebaseProvisioning';
import {listStudentInvitations,revokeStudentInvitation,type TeacherInvitationRecord} from './lib/personalInvitations';
import type {ArticleChart} from './lib/personalArticleCharts';
import type {ArticleImagePosition} from './lib/articleImagePositions';
import PersonalPageCanvas from './PersonalPageCanvas';
import ArticleVisualBody from './ArticleVisualBody';
import {mapPositions} from './lib/articleImagePositions';
import {displayTypoPatches} from './lib/editorProofs';
import NewspaperEditToolbar from './NewspaperEditToolbar';
import ArticleInlineFormattingPanel from './ArticleInlineFormattingPanel';
import NewspaperObjectInspector from './NewspaperObjectInspector';
import {useEditorialHistory} from './lib/useEditorialHistory';
import {designForPlacedArticles} from './lib/editorLayoutDesign';
import type {ArticleFormatting} from './lib/personalDesign';
import PersonalPrintablePage,{personalPrintableCss,PAPER_DIMENSIONS,PAPER_EXPORT_DPI,type NewspaperPaperSize} from './PersonalPrintablePage';
import {preparePrintableNewspaper} from './lib/personalPrint';
import {readyForOutput,inspectRenderedNewspaper,printOverflowMessage,type PrintOverflowReport} from './lib/personalPrintPreflight';
import {defaultDesign,compressMastheadLogo,validateDesign,type NewspaperDesign} from './lib/personalDesign';
import {type NewspaperSlot,createNewspaperSlots,migrateToSlots,slotArticles,assignArticle,vacateSlot,restoreReserved,resizeSlotEdge,validateSlots} from './lib/personalSlots';
import {snapLayout,placeArticle,removeArticle,fontSizeForArticle} from './lib/personalMagneticLayout';
import {buildSharedPreview} from './lib/personalSharedPreview';
import {readTeacherLayoutDraft,writeTeacherLayoutDraft,clearTeacherLayoutDraft,
  teacherDraftFilename,type TeacherLayoutDraft,type TeacherDraftIdentity}
  from './lib/classroomRecovery';
import ClassroomConnectivityBanner from './ClassroomConnectivityBanner';
import {type EditorAssignment,type EditorCommittedDesign,normalizeSharedView,editingIsActive} from './lib/personalEditorWorkspace';
import {
  editorialArticle,loadEditorialSnapshot,saveEditorialLayout,publishEditorial,initialLayout,correctEditorialArticle,requestArticleRevision,
  duplicateEditorialArticle,deleteDuplicatedEditorialArticle,
  type EditorialSnapshot,type PaperLayoutItem,
} from './lib/personalEditorial';

export default function PersonalNewspaperReview({session,paper,showToast,onClose,output=false,onSummary}:{
  output?:boolean;
  onSummary?:(id:string,status:PersonalNewspaper['status'],submitted:number)=>void;
  session:{userId:string;googleCredential?:string;googleEmail?:string};
  paper:PersonalNewspaper;
  showToast:(message:string,kind:string)=>void;
  onClose:()=>void;
}){
  const modeKey='wp-editor-step:'+session.userId+':'+paper.id;
  const [mode,setMode]=useState(()=>{
    if(output||paper.status==='PUBLISHED')return 'proof';
    try{const saved=sessionStorage.getItem(modeKey);if(saved==='layout'||saved==='proof')return saved;}catch{}
    return 'articles';
  });
  const switchMode=(step:string)=>{
    setMode(step);try{sessionStorage.setItem(modeKey,step);}catch{}
    window.scrollTo(0,0);
  };
  const [data,setData]=useState<EditorialSnapshot|null>(null);
  const [photos,setPhotos]=useState<Record<string,string>>({});
  const [reporterNames,setReporterNames]=useState<Record<string,string>>({});
  const [charts,setCharts]=useState<Record<string,ArticleChart[]>>({});
  const [imagePositions,setImagePositions]=useState<Record<string,ArticleImagePosition[]>>({});
  const [printMode,setPrintMode]=useState<'page'|'articles'>('page');
  const [paperSize,setPaperSize]=useState<NewspaperPaperSize>('A4');
  const [printBusy,setPrintBusy]=useState(false);
  const [driveBusy,setDriveBusy]=useState(false);
  const [driveOpen,setDriveOpen]=useState(false);
  const [driveFiles,setDriveFiles]=useState<DriveArchiveFile[]>([]);
  const [driveToken,setDriveToken]=useState('');
  const [measuringPrint,setMeasuringPrint]=useState(false);
  const [exportingImage,setExportingImage]=useState(false);
  const [printReport,setPrintReport]=useState<PrintOverflowReport|null>(null);
  const [items,setItems]=useState<PaperLayoutItem[]>([]);
  const [slots,setSlots]=useState<NewspaperSlot[]>([]);
  const [slotCount,setSlotCount]=useState(4);
  const [currentPage,setCurrentPage]=useState(1);
  const [zoom,setZoom]=useState(100);
  const [logoBusy,setLogoBusy]=useState(false);
  const [design,setDesign]=useState<NewspaperDesign|null>(null);
  const [selectedArticle,setSelectedArticle]=useState<string|null>(null);
  const [preflight,setPreflight]=useState<EditorialSnapshot|null>(null);
  const [copyId,setCopyId]=useState<string|null>(null);
  const handoff=React.useRef('');
  const frozen=data?.status==='REVIEW'||data?.status==='PUBLISHED';
  const [sharing,setSharing]=useState(false);
  const [shareBusy,setShareBusy]=useState(false);
  const [busy,setBusy]=useState(false);
  const [sessions,setSessions]=useState<Array<{uid:string;active:boolean;role:string}>>([]);
  const [studentEditor,setStudentEditor]=useState<EditorAssignment|null>(null);
  const [studentDesign,setStudentDesign]=useState<EditorCommittedDesign|null>(null);
  const [publicationRequest,setPublicationRequest]=useState<{editorUid:string;baseVersion:number;revision:number}|null>(null);
  const [invitations,setInvitations]=useState<TeacherInvitationRecord[]>([]);
  const [error,setError]=useState('');
  const [recoverableTeacher,setRecoverableTeacher]=useState<TeacherLayoutDraft|null>(null);
  const [staleTeacher,setStaleTeacher]=useState<TeacherLayoutDraft|null>(null);
  const [teacherDraftWarning,setTeacherDraftWarning]=useState('');
  const teacherDraftIdentity=useMemo<TeacherDraftIdentity|null>(()=>{
    const connection=getFirebaseConnection(session.userId);
    if(!connection?.projectId)return null;
    return {ownerSub:session.userId,projectId:connection.projectId,paperId:paper.id};
  },[session.userId,paper.id]);
  const [remoteUpdate,setRemoteUpdate]=useState(false);
  const [editingId,setEditingId]=useState<string|null>(null);
  const [editTitle,setEditTitle]=useState('');
  const [editBody,setEditBody]=useState('');
  const [feedbackId,setFeedbackId]=useState<string|null>(null);
  const [feedbackText,setFeedbackText]=useState('');
  const editable=!!data&&!frozen&&mode==='layout'&&!busy&&!remoteUpdate;
  const history=useEditorialHistory(design?{slots,design}:null,editable);
  const undoLocal=()=>{
    if(!editable)return;
    const restored=history.undo();
    if(restored){setSlots(restored.slots);setItems(slotArticles(restored.slots));setDesign(restored.design);}
  };
  const redoLocal=()=>{
    if(!editable)return;
    const restored=history.redo();
    if(restored){setSlots(restored.slots);setItems(slotArticles(restored.slots));setDesign(restored.design);}
  };
  const changeArticleStyle=(patch:Partial<ArticleFormatting>)=>{
    if(!selectedArticle||!editable||!slots.some(slot=>slot.articleId===selectedArticle))return;
    setDesign(previous=>previous?{...previous,articleStyles:{...(previous.articleStyles||{}),
      [selectedArticle]:{...(previous.articleStyles?.[selectedArticle]||{}),...patch}}}:previous);
  };
  const connect=useCallback(async()=>{
    const connection=getFirebaseConnection(session.userId);
    if(!connection||connection.status!=='READY'||!session.googleCredential)
      throw Error('개인 저장 공간의 보안 설정을 완료해야 합니다.');
    return connectTeacherFirestore(connection,session.googleCredential,session.googleEmail);
  },[session.userId,session.googleCredential,session.googleEmail]);
  const refresh=useCallback(async()=>{
    setBusy(true);setError('');
    try{
      const ctx=await connect();
      const [snapshot,access,invitationList,publicDoc]=await Promise.all([
        loadEditorialSnapshot(ctx,paper.id),
        getDocs(collection(ctx.db,'teachers',ctx.uid,'studentAccess')),
        listStudentInvitations(ctx,paper.id),
        getDoc(doc(ctx.db,'teachers',ctx.uid,'publicPapers',paper.id)),
      ]);
      handoff.current='';setLoadedRequest('');
      if(snapshot.status==='REVIEW'||snapshot.status==='PUBLISHED')setMode('proof');
      if(teacherDraftIdentity){
        const local=readTeacherLayoutDraft(teacherDraftIdentity,snapshot.version);
        setRecoverableTeacher(['PUBLISHED','REVIEW'].includes(snapshot.status)?null:local.reason==='ok'?local.draft:null);
        setStaleTeacher(local.reason==='outdated'?local.draft:null);
        if(local.reason==='invalid')setTeacherDraftWarning('이 기기에 남은 지면 작업본이 손상되었거나 오래되어 자동 복원할 수 없습니다.');
      }
      history.reset({slots:snapshot.slots,design:snapshot.design});
      setData(snapshot);setItems(snapshot.items);setDesign(snapshot.design);setRemoteUpdate(false);
      setSlots(snapshot.slots);setSlotCount(snapshot.slots.length||Math.max(2,snapshot.items.length));
      setInvitations(invitationList);
      setSharing(publicDoc.data()?.sharePreview===true);
      const names:Record<string,string>={};
      if(paper.classFolderId){
        try{
          const roster=await getDocs(collection(ctx.db,'teachers',ctx.uid,'classLobbies',
            paper.classFolderId,'students'));
          roster.docs.forEach(entry=>{
            const name=String(entry.data().name||'').trim();
            if(name)names[entry.id]=name.replace(/^[1-9]\d?번 /,'').slice(0,40);
          });
        }catch{/* Older invitation-only newspapers may not have a classroom roster. */}
      }
      setReporterNames(names);
      setEditingId(null);setFeedbackId(null);
      setSessions(access.docs.filter(d=>d.data().newspaperId===paper.id)
        .map(d=>({uid:d.id,active:d.data().active===true,role:String(d.data().role||'WRITER')})));
    }catch(e:any){setError(e.message||'자료를 불러오지 못했습니다.');}
    finally{setBusy(false);}
  },[paper.id,connect,teacherDraftIdentity]);
  useEffect(()=>{void refresh();},[refresh]);
  const [incoming,setIncoming]=useState<EditorialSnapshot['articles']|null>(null);
  const [mediaReady,setMediaReady]=useState(false);
  const [retryStream,setRetryStream]=useState(0);
  const published=data?.status==='PUBLISHED';
  // Keep the proof in memory. On a fresh visit wait for all four server snapshots.
  const proofLoaded=published&&mediaReady;
  useEffect(()=>{
    let stopped=false;
    if(proofLoaded)return;
    const stops:Array<()=>void>=[];
    setIncoming(null);setMediaReady(false);
    setPhotos({});setCharts({});setImagePositions({});
    void connect().then(ctx=>{
      if(stopped)return;
      const ref=doc(ctx.db,'teachers',ctx.uid,'newspapers',paper.id);
      let initial=true;
      let failed=false;
      const loaded=new Set<string>();
      const fail=()=>{
        if(stopped)return;
        failed=true;setMediaReady(false);
        setError('최신 원고와 사진을 확인하지 못했어요. 연결을 확인하고 새로고침을 눌러 주세요.');
      };
      const ready=(name:string)=>{
        loaded.add(name);
        if(!failed&&loaded.size===4)setMediaReady(true);
      };
      stops.push(
        onSnapshot(ref,snap=>{
          if(!initial&&!snap.metadata.hasPendingWrites)setRemoteUpdate(true);
          initial=false;
        },fail),
        onSnapshot(collection(ref,'articles'),{includeMetadataChanges:true},snap=>{
          if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
          setIncoming(snap.docs.map(editorialArticle));ready('articles');
        },fail),
        onSnapshot(collection(ref,'articleImages'),{includeMetadataChanges:true},snap=>{
          if(snap.metadata.fromCache)return;
          setPhotos(Object.fromEntries(snap.docs.map(d=>[d.id,d.data().dataUrl||''])));
          ready('photos');
        },fail),
        onSnapshot(collection(ref,'articleCharts'),{includeMetadataChanges:true},snap=>{
          if(snap.metadata.fromCache)return;
          setCharts(Object.fromEntries(snap.docs.map(d=>[d.id,d.data().charts||[]])));
          ready('charts');
        },fail),
        onSnapshot(collection(ref,'articleMedia'),{includeMetadataChanges:true},snap=>{
          if(snap.metadata.fromCache)return;
          setImagePositions(Object.fromEntries(snap.docs.map(d=>[d.id,d.data().items||[]])));
          ready('positions');
        },fail)
      );
    }).catch(()=>{if(!stopped)setError('신문사 연결을 확인하세요.');});
    return ()=>{stopped=true;stops.forEach(stop=>stop());};
  },[connect,paper.id,retryStream,proofLoaded]);

  useEffect(()=>{
    if(published)return;
    let stops:Array<()=>void>=[];
    let stopped=false;
    void connect().then(ctx=>{
      if(stopped)return;
      stops=[
        onSnapshot(doc(ctx.db,'teachers',ctx.uid,'editorAssignments',paper.id),snapshot=>{
          setStudentEditor(snapshot.exists()?snapshot.data() as EditorAssignment:null);
        }),
        onSnapshot(doc(ctx.db,'teachers',ctx.uid,'editorViews',paper.id),snapshot=>{
          setStudentDesign(snapshot.exists()?snapshot.data() as EditorCommittedDesign:null);
        }),
        onSnapshot(doc(ctx.db,'teachers',ctx.uid,'publicationRequests',paper.id),snapshot=>{
          setPublicationRequest(snapshot.exists()?snapshot.data() as {editorUid:string;baseVersion:number;revision:number}:null);
        }),
      ];
    }).catch(()=>{});
    return ()=>{stopped=true;stops.forEach(stop=>stop());};
  },[connect,paper.id,published]);
  const applyStudentDesign=async()=>{
    if(!data||!studentDesign||busy||changed||remoteUpdate)return;
    if(!window.confirm('학생 편집장이 마지막으로 저장한 지면을 공식 신문에 적용하시겠습니까?'))return;
    setBusy(true);setError('');
    try{
      const baseline=buildSharedPreview(data.articles,data.items,data.design,data.slots,data.version,reporterNames);
      if(studentDesign.baseVersion!==data.version)
        throw Error('신문 원고가 바뀌었습니다. 편집장에게 새 지면을 저장하도록 요청해 주세요.');
      const merged=normalizeSharedView(baseline,studentDesign);
      if(!merged.slots?.length)throw Error('저장된 지면 영역이 없습니다.');
      const updatedSlots=merged.slots.map(s=>({...s,reservedArticleId:null}));
      const updatedDesign={edits:merged.edits||{},masthead:merged.masthead,fonts:merged.fonts,media:merged.media||{},
        faces:merged.faces||{},ink:merged.ink||{},proofs:merged.proofs||{},
        articleStyles:merged.articleStyles||{},inlineMarks:merged.inlineMarks||{}};
      const ctx=await connect();
      const updatedItems=slotArticles(updatedSlots);
      await saveEditorialLayout(ctx,paper.id,updatedItems,data.version,updatedDesign,updatedSlots,
        sharing?buildSharedPreview(data.articles,updatedItems,updatedDesign,updatedSlots,data.version,reporterNames):undefined);
      await refresh();
      showToast('학생 편집장의 저장본을 공식 신문에 적용했습니다.','success');
    }catch(e:any){setError(e?.message||'편집장 저장본 적용에 실패했습니다.');}
    finally{setBusy(false);}
  };

  const toggleShare=async(enabled:boolean)=>{
    if(!data||!design||shareBusy||busy||remoteUpdate||changed||(enabled&&outputBlocked))return;
    setShareBusy(true);setError('');
    try{
      const ctx=await connect();
      await updateDoc(doc(ctx.db,'teachers',ctx.uid,'publicPapers',paper.id),{
        sharePreview:enabled,
        editorPreview:enabled?buildSharedPreview(data.articles,items,design,slots,data.version,reporterNames):null,
        previewUpdatedAt:serverTimestamp()
      });
      setSharing(enabled);
      showToast(enabled?'제출한 기사의 원문을 모둠에 보냈어요.':'지면 공유를 종료했습니다.','success');
    }catch(e:any){setError(e.message||'공유 설정에 실패했습니다.');}
    finally{setShareBusy(false);}
  };
  const toggle=(id:string)=>{
    try{
      const next=slots.some(slot=>slot.articleId===id)
        ?vacateSlot(slots,id,false)
        :assignArticle(slots,id,(slots.find(slot=>slot.reservedArticleId===id&&slot.articleId===null)
          ||slots.find(slot=>slot.articleId===null))?.slotId||'');
      setSlots(next);setItems(slotArticles(next));setSelectedArticle(id);
    }catch(e:any){setError(e?.message||'빈 지면 영역이 없습니다.');}
  };
  const initializeSlots=(count:number)=>{
    if(data?.status==='PUBLISHED')return;
    if(slots.length&&!window.confirm('신문 영역을 다시 나누면 기존 위치·크기 조절 결과가 초기화됩니다. 계속할까요?'))return;
    if(data?.items.length && count<data.items.length){setError('기존 기사 수보다 적은 영역으로 줄일 수 없습니다.');return;}
    const next=migrateToSlots(items,count);
    setSlots(next);setItems(slotArticles(next));setSelectedArticle(null);setError('');
  };
  const maxPage=Math.max(1,...slots.map(slot=>slot.page||1));
  const addPage=()=>{
    if(busy||remoteUpdate||data?.status==='PUBLISHED'||maxPage>=3)return;
    const next=maxPage+1;
    const updated=[...slots,...createNewspaperSlots(2,next)];
    setSlots(updated);
    setItems(slotArticles(updated));
    setCurrentPage(next);
    setSelectedArticle(null);
  };
  const setSlotPlacement=(next:NewspaperSlot[])=>{
    setSlots(next);setItems(slotArticles(next));
  };
  const uploadMark=async(file:File|null)=>{
    if(!file||busy||logoBusy||data?.status==='PUBLISHED')return;
    setLogoBusy(true);setError('');
    try{
      const logoDataUrl=await compressMastheadLogo(file);
      updateMasthead('logoDataUrl',logoDataUrl);
    }catch(e:any){setError(e?.message||'신문 마크를 읽을 수 없습니다.');}
    finally{setLogoBusy(false);}
  };
  const updateMasthead=(field:keyof NewspaperDesign['masthead'],value:string|number)=>{
    setDesign(previous=>{
      const old=previous||defaultDesign(data?.title||paper.title);
      return {...old,masthead:{...old.masthead,[field]:value}};
    });
  };
  const updateMedia=(articleId:string,key:string,placement:{width:number;align:'left'|'right';order:number})=>{
    setDesign(previous=>{
      const old=previous||defaultDesign(data?.title||paper.title);
      return {...old,media:{...(old.media||{}),
        [articleId]:{...(old.media?.[articleId]||{}),[key]:placement}}};
    });
  };
  const updateFont=(id:string,size:number)=>{
    setDesign(previous=>{
      const old=previous||defaultDesign(data?.title||paper.title);
      return {...old,fonts:{...old.fonts,[id]:size}};
    });
  };
  const saveLayout=async(final=false)=>{
    if(!data||busy||frozen||outputBlocked||(!final&&!changed))return;
    if(final&&(!items.length||(studentEditor&&!publicationRequest)))return;
    if(final&&!window.confirm('최종 저장하면 모든 학생에게 읽기 전용 지면이 공유됩니다. 빈 기사 칸은 제외됩니다. 계속할까요?'))return;
    setBusy(true);setError('');
    try{
      const ctx=await connect();
      const cleanDesign=designForPlacedArticles(design||data.design,items);
      if(!slots.length)throw Error('신문 지면 영역 수를 먼저 설정해 주세요.');
      const savedSlots=final?slots.filter(s=>s.articleId):slots;
      const preview=final||sharing?buildSharedPreview(final?data.articles.filter(a=>items.some(i=>i.articleId===a.id)):data.articles,items,cleanDesign,savedSlots,data.version,reporterNames):undefined;
      if(final){
        flushSync(()=>setPreflight({...data,items,slots:savedSlots,design:cleanDesign}));
        const proof=document.getElementById('wp-before-lock');
        if(!proof)throw Error('인쇄 지면을 확인할 수 없습니다.');
        await readyForOutput(proof);
        const report=inspectRenderedNewspaper(proof);
        if(printOverflowMessage(report))throw Error(printOverflowMessage(report)+' 지면 편집에서 먼저 크기를 조절해 주세요.');
      }
      const version=await saveEditorialLayout(ctx,paper.id,items,data.version,cleanDesign,savedSlots,preview,
        final?{request:publicationRequest,articles:data.articles}:undefined);
      setDesign(cleanDesign);setSlots(savedSlots);
      setData({...data,items,slots:savedSlots,design:cleanDesign,status:final?'REVIEW':'EDITING',version});
      history.reset({slots:savedSlots,design:cleanDesign});
      if(teacherDraftIdentity){clearTeacherLayoutDraft(teacherDraftIdentity);
        setRecoverableTeacher(null);setStaleTeacher(null);setTeacherDraftWarning('');}
      setPrintReport(null);
      if(final){setSharing(true);setCurrentPage(1);switchMode('proof');}
      showToast(final?'최종 지면을 학생들과 공유했습니다. 잘림을 확인하고 발간을 확정하세요.':'배치를 저장했습니다.','success');
    }catch(e:any){setError(e.message||'저장하지 못했습니다.');}
    finally{setPreflight(null);setBusy(false);}
  };
  const checkProof=async()=>{
    if(outputBlocked||changed||printBusy||busy)return;
    setPrintBusy(true);setError('');
    try{
      flushSync(()=>{setPrintMode('page');setMeasuringPrint(true);setPrintReport(null);});
      const root=document.getElementById('wepress-personal-print');
      if(!root)throw Error('인쇄용 지면을 표시하지 못했습니다.');
      await readyForOutput(root);
      if(!root.getClientRects().length)throw Error('발간 전 확인 화면에서 다시 검사하세요.');
      const result=inspectRenderedNewspaper(root);
      setPrintReport(result);
      if(!result.mastheadOverflow&&!result.articleIds.length)showToast('현재 인쇄 지면에서 잘림이 발견되지 않았습니다.','success');
    }catch(e:any){setError(e.message);}
    finally{setMeasuringPrint(false);setPrintBusy(false);}
  };
  const publish=async()=>{
    if(!data||data.status!=='REVIEW'||!printReport||printOverflowMessage(printReport)||outputBlocked||changed)return;
    if(studentEditor&&!publicationRequest){setError('편집장 학생이 저장 및 공유 후 발간 요청을 보내야 합니다.');return;}
    if(studentDesign&&publicationRequest&&studentDesign.baseVersion===data.version){
      setError('편집장 저장본을 공식 신문에 적용한 뒤 최종 지면을 확인하세요.');return;
    }
    if(!window.confirm('배치된 기사를 최종 발간하시겠습니까? 발간 후 학생 원고 수정이 차단됩니다.'))return;
    setBusy(true);setError('');
    try{
      const ctx=await connect();
      await publishEditorial(ctx,paper.id,data.version,{
        articles:data.articles,request:publicationRequest,
        preview:buildSharedPreview(data.articles.filter(a=>items.some(i=>i.articleId===a.id)),items,data.design,slots,data.version,reporterNames)
      });
      setData({...data,status:'PUBLISHED',version:data.version+1});
      showToast('신문 발간이 완료되었으며 학생 원고 수정이 차단됩니다.','success');
    }catch(e:any){setError(e.message||'발간에 실패했습니다.');}
    finally{setBusy(false);}
  };
  const returnToEditor=async()=>{
    if(!publicationRequest||busy)return;
    if(!window.confirm('발간 요청을 반려하고 편집장 학생에게 다시 편집 권한을 넘기시겠습니까?'))return;
    setBusy(true);setError('');
    try{
      const ctx=await connect();
      await deleteDoc(doc(ctx.db,'teachers',ctx.uid,'publicationRequests',paper.id));
      setPublicationRequest(null);
      showToast('학생 편집장에게 편집 권한을 다시 열었습니다.','success');
    }catch(e:any){setError('반려 처리 실패: '+(e?.message||'권한을 확인하세요.'));}
    finally{setBusy(false);}
  };
    const correct=async()=>{
    if(!data||!editingId||busy)return;
    setBusy(true);setError('');
    try{
      const ctx=await connect();
      await correctEditorialArticle(ctx,paper.id,editingId,editTitle,editBody,data.version,
        data.articles.find(article=>article.id===editingId)?.updatedAtToken??null);
      const refreshed=await loadEditorialSnapshot(ctx,paper.id);
      setData(refreshed);setItems(refreshed.items);setSlots(refreshed.slots);setDesign(refreshed.design);
      setEditingId(null);
      showToast('교사가 수정한 기사 내용이 개인 저장 공간에 반영되었습니다.','success');
    }catch(e:any){setError(e.message||'수정에 실패했습니다.');}
    finally{setBusy(false);}
  };
  const copySubmittedArticle=async(article:EditorialSnapshot['articles'][number])=>{
    if(!data||busy||remoteUpdate||changed||data.status==='PUBLISHED')return;
    if(!window.confirm('이 기사를 교사 편집용 복제본으로 만드시겠습니까? 학생의 원본·권한·사진·설문 결과는 그대로 유지됩니다.'))return;
    setBusy(true);setError('');
    try{
      const ctx=await connect();
      await duplicateEditorialArticle(ctx,paper.id,article.id,data.version,article.updatedAtToken);
      await refresh();
      showToast('편집용 기사 복제본을 만들었습니다. 별도 기사로 배치하거나 교정할 수 있습니다.','success');
    }catch(e:any){setError(e?.message||'기사 복제에 실패했습니다.');}
    finally{setBusy(false);}
  };
  const removeUnplacedCopy=async(article:EditorialSnapshot['articles'][number])=>{
    if(!data||!article.teacherCopy||busy||remoteUpdate||changed||data.status==='PUBLISHED')return;
    if(!window.confirm('이 교사 편집용 복제본만 삭제하시겠습니까? 학생의 원본 기사는 보존됩니다.'))return;
    setBusy(true);setError('');
    try{
      const ctx=await connect();
      await deleteDuplicatedEditorialArticle(ctx,paper.id,article.id,
        data.version,article.updatedAtToken);
      await refresh();
      showToast('배치되지 않은 복제본을 삭제했습니다. 학생 원본은 유지됩니다.','success');
    }catch(e:any){setError(e?.message||'복제본을 삭제할 수 없습니다.');}
    finally{setBusy(false);}
  };
  const requestRevision=async()=>{
    if(!data||!feedbackId||busy)return;
    setBusy(true);setError('');
    try{
      const ctx=await connect();
      await requestArticleRevision(ctx,paper.id,feedbackId,feedbackText,data.version,
        data.articles.find(article=>article.id===feedbackId)?.updatedAtToken??null);
      const refreshed=await loadEditorialSnapshot(ctx,paper.id);
      setData(refreshed);
      setItems(refreshed.items);
      setSlots(refreshed.slots);
      setDesign(refreshed.design);
      setSelectedArticle(null);
      setFeedbackId(null);setFeedbackText('');
      showToast('학생 기사에 수정 요청을 전달했습니다.','success');
    }catch(e:any){setError(e.message||'수정 요청에 실패했습니다.');}
    finally{setBusy(false);}
  };
  const revokeInvite=async(invitation:TeacherInvitationRecord)=>{
    if(!window.confirm('이 학생 초대 링크를 무효화하시겠습니까? 이미 입장한 학생이면 접속 권한도 해제됩니다.'))return;
    setBusy(true);setError('');
    try{
      const ctx=await connect();
      await revokeStudentInvitation(ctx,paper.id,invitation.id);
      setInvitations(await listStudentInvitations(ctx,paper.id));
      if(invitation.studentUid)setSessions(previous=>previous.map(item=>
        item.uid===invitation.studentUid?{...item,active:false}:item));
      showToast('학생 초대 링크와 연결된 접속 권한을 해제했습니다.','success');
    }catch(e:any){setError(e?.message||'초대 취소에 실패했습니다.');}
    finally{setBusy(false);}
  };
  const revoke=async(uid:string)=>{
    if(!window.confirm('이 학생의 신문사 접근을 종료하시겠습니까? 작성한 원고는 보존됩니다.'))return;
    setBusy(true);setError('');
    try{
      const ctx=await connect();
      const ref=doc(ctx.db,'teachers',ctx.uid,'studentAccess',uid);
      const record=await getDoc(ref);
      if(!record.exists()||record.data().newspaperId!==paper.id)
        throw Error('이 신문사에 속한 학생이 아닙니다.');
      await updateDoc(ref,{active:false});
      setSessions(previous=>previous.map(v=>v.uid===uid?{...v,active:false}:v));
      showToast('학생의 접근 권한을 해제했습니다.','success');
    }catch(e:any){setError(e.message||'권한을 해제할 수 없습니다.');}
    finally{setBusy(false);}
  };
  const requestPrint=async(mode:'page'|'articles')=>{
    if(!data||busy||changed||remoteUpdate||printBusy)return;
    setPrintBusy(true);setError('');
    try{
      // Mount the saved page off-screen at its A4 layout size, optionally
      // scaled to A3 without changing story slots or line wrapping.
      flushSync(()=>{
        setPrintMode(mode);
        setMeasuringPrint(mode==='page');
        setPrintReport(null);
      });
      if(mode==='page'){
        const root=document.getElementById('wepress-personal-print');
        if(!root)throw Error('인쇄용 지면을 표시하지 못했습니다.');
        await readyForOutput(root);
        const report=inspectRenderedNewspaper(root);
        setPrintReport(report);
        flushSync(()=>setMeasuringPrint(false));
        if(report.mastheadOverflow||report.articleIds.length){
          const warning=printOverflowMessage(report);
          if(!window.confirm(warning+
            '\n\n기사 크기·글자 크기 또는 원고를 조정하는 것을 권장합니다. 그래도 인쇄 미리보기를 여시겠습니까?'))return;
        }
      }
      window.print();
    }catch(e:any){setError(e?.message||'인쇄 지면을 확인하지 못했습니다.');}
    finally{
      setMeasuringPrint(false);
      setPrintBusy(false);
    }
  };

  const savePageImage=async(format:'jpg'|'png')=>{
    if(!data||busy||changed||remoteUpdate||printBusy)return;
    setPrintBusy(true);setError('');
    try{
      flushSync(()=>{
        setPrintMode('page');
        setMeasuringPrint(true);
        setExportingImage(true);
        setPrintReport(null);
      });
      const root=document.getElementById('wepress-personal-print');
      const sheet=root?.querySelector<HTMLElement>('.wepress-print-sheet[data-sheet-page="'+currentPage+'"]');
      if(!root||!sheet)throw Error('신문 지면을 이미지로 변환할 수 없습니다.');
      await readyForOutput(root);
      const report=inspectRenderedNewspaper(root);
      setPrintReport(report);
      if(report.mastheadOverflow||report.articleIds.length){
        if(!window.confirm(printOverflowMessage(report)+
          '\\n\\n잘린 글자는 이미지에도 포함되지 않습니다. 그래도 저장하시겠습니까?'))return;
      }
      // 300 dpi at the real paper size: A4 ≈ 2480×3508 px;
      // A3 ≈ 3508×4961 px. Browser-only export; no cloud upload.
      const options={pixelRatio:PAPER_EXPORT_DPI/96,backgroundColor:'#ffffff',cacheBust:false,skipAutoScale:true};
      const url=format==='jpg'?await toJpeg(sheet,{...options,quality:0.94}):await toPng(sheet,options);
      const link=document.createElement('a');
      const safeName=(data.design.masthead.paperTitle||data.title||paper.title||'WePress-신문')
        .replace(/[\\/:*?"<>|\\u0000-\\u001f]/g,'_').slice(0,80);
      link.href=url;
      link.download=safeName+'-'+currentPage+'면-'+paperSize+'-300dpi.'+format;
      document.body.appendChild(link);
      link.click();
      link.remove();
      showToast(currentPage+'면 · '+paperSize+' · 300dpi '+format.toUpperCase()+' 이미지가 내 컴퓨터에 저장되었습니다.','success');
    }catch(e:any){setError('이미지 저장 실패: '+(e?.message||'브라우저 이미지 변환 오류'));}
    finally{
      setExportingImage(false);
      setMeasuringPrint(false);
      setPrintBusy(false);
    }
  };

  const saveAllPagesPdf=async()=>{
    if(!data||busy||changed||remoteUpdate||printBusy||!printModel?.stories.length)return;
    setPrintBusy(true);setError('');
    try{
      flushSync(()=>{
        setPrintMode('page');
        setMeasuringPrint(true);
        setExportingImage(true);
        setPrintReport(null);
      });
      const root=document.getElementById('wepress-personal-print');
      if(!root)throw Error('신문 인쇄 지면을 찾지 못했습니다.');
      await readyForOutput(root);
      const report=inspectRenderedNewspaper(root);
      setPrintReport(report);
      if((report.mastheadOverflow||report.articleIds.length)&&
        !window.confirm(printOverflowMessage(report)+
          '\n\nPDF에서도 같은 위치에 글자·사진이 잘릴 수 있습니다. 그래도 모든 면을 저장하시겠습니까?'))return;
      const {exportNewspaperSheetsPdf}=await import('./lib/personalMultiPagePdf');
      const count=await exportNewspaperSheetsPdf(root,paperSize,
        data.design.masthead.paperTitle||data.title||paper.title);
      showToast(count+'면을 하나의 '+paperSize+' PDF 파일로 저장했습니다.','success');
    }catch(e:any){setError('전체 PDF 저장 실패: '+(e?.message||String(e)));}
    finally{setExportingImage(false);setMeasuringPrint(false);setPrintBusy(false);}
  };

  const archiveIdentity=()=>{
    const connection=getFirebaseConnection(session.userId);
    if(!connection||connection.status!=='READY')throw Error('개인 Firebase 연결이 준비되지 않았습니다.');
    return {ownerSub:session.userId,projectId:connection.projectId,schoolId:paper.schoolId,paperId:paper.id};
  };
  const currentDriveBackup=()=>{
    if(!data||!design||changed||remoteUpdate)
      throw Error('신문 지면에 저장하지 않은 변경 사항이 있습니다. [배치 저장]을 먼저 눌러 주세요.');
    return createEditorialDriveBackup({...archiveIdentity(),title:paper.title,
      snapshot:data,photos,charts,imagePositions});
  };
  const withDrive=async(operation:(token:string)=>Promise<void>)=>{
    if(driveBusy||busy||printBusy||remoteUpdate)return;
    setDriveBusy(true);setError('');
    try{
      const token=await authorizePersonalArchive(session.userId);
      setDriveToken(token);
      await operation(token);
    }catch(e:any){setError('Google Drive 처리 실패: '+(e?.message||String(e)));}
    finally{setDriveBusy(false);}
  };
  const openArchives=()=>void withDrive(async token=>{
    const files=await listPersonalDriveArchives(token,archiveIdentity());
    setDriveFiles(files);setDriveOpen(true);
  });
  const saveEditableArchive=()=>void withDrive(async token=>{
    const backup=currentDriveBackup();
    await saveEditorialBackupToDrive(token,backup);
    showToast('교사 Google Drive에 편집 가능한 신문사 JSON 파일을 저장했습니다.','success');
  });
  const savePublicationArchive=()=>void withDrive(async token=>{
    if(!data||data.status!=='PUBLISHED')
      throw Error('교사 최종 발간 후에 발간본 이미지와 편집본을 함께 저장할 수 있습니다.');
    const backup=currentDriveBackup();
    // Render exactly the same A4/A3 printable sheet used for local image export.
    flushSync(()=>{setPrintMode('page');setMeasuringPrint(true);setExportingImage(true);});
    try{
      const root=document.getElementById('wepress-personal-print');
      const sheets=root?Array.from(root.querySelectorAll<HTMLElement>('.wepress-print-sheet')):[];
      if(!root||!sheets.length)throw Error('인쇄용 지면을 찾지 못했습니다.');
      await readyForOutput(root);
      const report=inspectRenderedNewspaper(root);
      if((report.mastheadOverflow||report.articleIds.length)&&
        !window.confirm(printOverflowMessage(report)+'\\n\\nDrive 발간본 이미지에도 같은 잘림 현상이 발생할 수 있습니다. 그래도 저장하시겠습니까?'))return;
      // Save the editable edition plus every printable sheet (1–3).
      // Incomplete uploads surface an error; never report partial success.
      await saveEditorialBackupToDrive(token,backup);
      let pageCount=0;
      for(const sheet of sheets){
        const page=Number(sheet.dataset.sheetPage);
        if(!Number.isInteger(page)||page<1||page>3)
          throw Error('인쇄 지면 번호를 확인할 수 없습니다.');
        const png=await toPng(sheet,{pixelRatio:PAPER_EXPORT_DPI/96,
          backgroundColor:'#ffffff',cacheBust:false,skipAutoScale:true});
        const image=await (await fetch(png)).blob();
        await savePublishedImageToDrive(token,backup,image,paperSize,page);
        pageCount++;
      }
      showToast('Drive에 총 '+pageCount+'면의 최종 발간본 PNG와 편집본 JSON을 저장했습니다.','success');
    }finally{setExportingImage(false);setMeasuringPrint(false);}
  });
  const restoreDriveLayout=(file:DriveArchiveFile)=>void withDrive(async token=>{
    if(!data||data.status==='PUBLISHED')
      throw Error('발간된 신문은 수정하지 않습니다. 보관본을 다운로드해 참고해 주세요.');
    if(changed||remoteUpdate)throw Error('먼저 배치 변경 사항을 저장하고 다시 시도해 주세요.');
    const backup=await loadPersonalEditorialBackup(token,file.id,archiveIdentity());
    const currentArticleIds=new Set(data.articles.filter(article=>article.submitted).map(article=>article.id));
    if(backup.snapshot.items.some(item=>!currentArticleIds.has(item.articleId)))
      throw Error('일부 원고가 더는 제출 상태가 아닙니다. 원고를 확인한 뒤 다시 배치해 주세요.');
    if(!window.confirm('이 신문사의 현재 지면 배치를 Drive 편집본으로 바꾸시겠습니까? 원고·학생 권한·발간 기록은 변경하지 않습니다.'))return;
    const ctx=await connect();
    await saveEditorialLayout(ctx,paper.id,backup.snapshot.items,data.version,
      backup.snapshot.design,backup.snapshot.slots);
    await refresh();
    setDriveOpen(false);
    showToast('Drive 편집본에서 지면 배치와 디자인을 안전하게 복원했습니다.','success');
  });
  const downloadDriveArchive=(file:DriveArchiveFile)=>void withDrive(async token=>{
    await downloadPersonalDriveFile(token,file.id,file.name);
    showToast('Google Drive 보관 파일을 다운로드했습니다.','success');
  });

  const outputBlocked=!mediaReady||remoteUpdate||!!incoming||shareBusy;
  const submitted=data?.articles.filter(a=>a.submitted)||[];
  const changed=!!data&&(JSON.stringify(items)!==JSON.stringify(data.items)||
    JSON.stringify(slots)!==JSON.stringify(data.slots)||
    JSON.stringify(design)!==JSON.stringify(data.design));
  // Keep edits in progress intact. Apply the latest article list without reloading
  const awaiting=!!publicationRequest&&!!data&&publicationRequest.baseVersion===data.version&&!frozen;
  const [loadedRequest,setLoadedRequest]=useState('');
  const requestKey=publicationRequest?[publicationRequest.editorUid,publicationRequest.baseVersion,publicationRequest.revision].join(':'):'';
  useEffect(()=>{
    if(!awaiting||!publicationRequest||!data||!studentDesign||!mediaReady||incoming||busy||changed||remoteUpdate||
       handoff.current===requestKey||studentDesign.revision!==publicationRequest.revision||
       studentDesign.baseVersion!==data.version||studentDesign.editorUid!==publicationRequest.editorUid)return;
    try{
      const baseline=buildSharedPreview(data.articles,data.items,data.design,data.slots,data.version,reporterNames);
      const checked=cleanCommittedDesign(baseline,studentDesign.slots,studentDesign.design);
      handoff.current=requestKey;setLoadedRequest(requestKey);
      setDesign(checked.design);setSlots(checked.slots);setSlotCount(checked.slots.length);
      setItems(slotArticles(checked.slots));history.reset(checked);setMode('layout');
      setSharing(true);setCurrentPage(1);
    }catch(e:any){setError('발간 요청 지면을 확인할 수 없습니다. '+e.message);}
  },[data,studentDesign,publicationRequest,awaiting,mediaReady,incoming,busy,changed,remoteUpdate,requestKey]);
  const waitingForLayout=awaiting&&loadedRequest!==requestKey;
  // the entire roster, layout and every attachment on each reporter autosave.
  useEffect(()=>{
    if(!incoming||!data||busy||changed||editingId||feedbackId||shareBusy||printBusy||driveBusy)return;
    setData(previous=>previous?{...previous,articles:incoming}:previous);
    setIncoming(null);
  },[incoming,data,busy,changed,editingId,feedbackId,shareBusy,printBusy,driveBusy]);
  // No Firestore writes, and a new server version always blocks automatic restoration.
  useEffect(()=>{
    if(!changed||!data||!design||!teacherDraftIdentity||data.status==='PUBLISHED')return;
    const handle=window.setTimeout(()=>{
      if(!writeTeacherLayoutDraft(teacherDraftIdentity,data.version,slots,design))
        setTeacherDraftWarning('이 기기에 지면 작업본을 저장하지 못했습니다. 변경 내용을 [배치 저장]으로 확정하세요.');
      else setTeacherDraftWarning('');
    },600);
    return()=>window.clearTimeout(handle);
  },[changed,data?.version,data?.status,slots,design,teacherDraftIdentity]);
  useEffect(()=>{
    if(!changed||!data||!design||!teacherDraftIdentity||data.status==='PUBLISHED')return;
    const saveLocal=()=>writeTeacherLayoutDraft(teacherDraftIdentity,data.version,slots,design);
    const warn=(event:BeforeUnloadEvent)=>{
      saveLocal();event.preventDefault();event.returnValue='';
    };
    const hide=()=>{if(document.visibilityState==='hidden')saveLocal();};
    window.addEventListener('beforeunload',warn);
    window.addEventListener('pagehide',saveLocal);
    document.addEventListener('visibilitychange',hide);
    return()=>{
      window.removeEventListener('beforeunload',warn);
      window.removeEventListener('pagehide',saveLocal);
      document.removeEventListener('visibilitychange',hide);
    };
  },[changed,data?.version,data?.status,slots,design,teacherDraftIdentity]);
  const restoreTeacherLayout=()=>{
    if(!data||!teacherDraftIdentity||!recoverableTeacher||busy||remoteUpdate||data.status==='PUBLISHED')return;
    if(changed&&!window.confirm('지금 화면의 미저장 배치를 이 기기의 이전 작업본으로 바꾸시겠습니까?'))return;
    try{
      if(recoverableTeacher.baseVersion!==data.version)
        throw Error('서버 신문 버전이 달라져 이 작업본을 바로 적용할 수 없습니다.');
      const allowed=new Set(data.articles.filter(a=>a.submitted).map(a=>a.id));
      const checked=validateSlots(recoverableTeacher.slots,allowed);
      const safe=validateDesign(recoverableTeacher.design,allowed);
      setSlots(checked);setItems(slotArticles(checked));setDesign(safe);
      setSlotCount(checked.length);setCurrentPage(1);
      history.reset({slots:checked,design:safe});
      setRecoverableTeacher(null);setTeacherDraftWarning('');
      showToast('이 기기의 지면 작업본을 복원했습니다. 친구들과 공유하려면 [배치 저장]을 누르세요.','success');
    }catch(e:any){setTeacherDraftWarning(e?.message||'이전 작업본을 안전하게 복원하지 못했습니다.');}
  };
  const downloadTeacherDraft=(draft:TeacherLayoutDraft)=>{
    if(!teacherDraftIdentity)return;
    const blob=new Blob([JSON.stringify(draft,null,2)],{type:'application/json'});
    const uri=URL.createObjectURL(blob);
    const a=document.createElement('a');a.href=uri;a.download=teacherDraftFilename(teacherDraftIdentity,draft.savedAt);
    a.click();window.setTimeout(()=>URL.revokeObjectURL(uri),3000);
  };
  const discardTeacherDraft=()=>{
    if(!teacherDraftIdentity)return;
    if(!window.confirm('이 기기에만 남은 지면 작업본을 버리시겠습니까? 서버에 저장된 지면은 그대로입니다.'))return;
    clearTeacherLayoutDraft(teacherDraftIdentity);
    setRecoverableTeacher(null);setStaleTeacher(null);setTeacherDraftWarning('');
  };

  // Stage 4: keep the teacher's read-only review in sync with auto-saved
  // student articles. Never discard unsaved page layout, corrections or
  // feedback. Delay the reload so a burst of writes costs just one read.
  useEffect(()=>{
    if(!remoteUpdate||!data||busy||shareBusy||printBusy||changed||
      editingId!==null||feedbackId!==null)return;
    const timer=window.setTimeout(()=>{void refresh();},900);
    return ()=>window.clearTimeout(timer);
  },[remoteUpdate,data,busy,shareBusy,printBusy,changed,editingId,feedbackId,refresh]);
  const printModel=data?preparePrintableNewspaper(data,photos):null;
  const printArticles=data?.status==='PUBLISHED' && data.items.length>0
    ? data.items.map(item=>data.articles.find(article=>article.id===item.articleId)).filter((article):article is NonNullable<typeof article>=>!!article&&article.submitted)
    : data?.articles.filter(article=>article.submitted)||[];
  useEffect(()=>{if(data&&paper.status!=='ARCHIVED')onSummary?.(paper.id,data.status,submitted.length);},
    [data?.status,submitted.length,paper.id,paper.status,onSummary]);
  const back=()=>{
    if((changed||editingId||feedbackId)&&!window.confirm('저장하지 않은 편집 내용이 있습니다. 저장하지 않고 신문사 목록으로 돌아갈까요?'))return;
    onClose();
  };
  if(paper.status==='ARCHIVED'){
    const pages=Math.max(1,...slots.map(slot=>slot.page||1));
    return <section className="rounded-xl border-2 border-indigo-200 bg-white p-4 space-y-4" aria-label="보관된 신문 읽기">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="font-extrabold text-indigo-950">{paper.title} · 지난 신문 보기</h4>
          <p className="text-xs text-slate-600">교사 전용 · 보관된 신문은 읽기 전용이며 학생 입장 코드가 무효화되었습니다.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={()=>void refresh()}
            className="rounded-lg border px-3 py-2 text-xs">새로고침</button>
          <button type="button" onClick={onClose} className="desk-action">← 신문사 목록으로</button>

        </div>
      </div>
      {error&&<p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs text-rose-900">{error}</p>}
      {!data&&<p role="status" className="text-xs text-slate-500">보관된 지면과 원고를 읽어오는 중입니다.</p>}
      {data&&<>
        <div className="flex flex-wrap gap-2">
          {Array.from({length:pages},(_,index)=>index+1).map(page=>
            <button type="button" key={page} onClick={()=>setCurrentPage(page)}
              className={'rounded-lg border px-3 py-2 text-xs '+(page===currentPage?'bg-indigo-900 text-white':'bg-white')}>
              {page}면
            </button>)}
        </div>
        <div className="max-w-4xl mx-auto">
          <PersonalPageCanvas mediaReady={mediaReady&&!incoming} articles={data.articles} slots={slots} page={currentPage}
            photos={photos} charts={charts} imagePositions={imagePositions} reporterNames={reporterNames}
            disabled={true} onChange={()=>{}} selected={null} onSelect={()=>{}}
            design={design||defaultDesign(data.title)}/>
        </div>
        <details className="rounded-lg border p-3">
          <summary className="cursor-pointer font-bold text-xs">저장된 기사 원문 {data.articles.length}개 확인</summary>
          <div className="space-y-3 mt-3">
            {data.articles.map(article=><article key={article.id} className="border-b pb-3">
              <h5 className="text-sm font-bold">{article.title}</h5>
              {article.subtitle&&<p className="text-xs text-slate-600">{article.subtitle}</p>}
              <p className="text-xs whitespace-pre-wrap mt-2">{article.content}</p>
            </article>)}
          </div>
        </details>
      </>}
    </section>;
  }
  return <section className="wp-workspace wp-teacher rounded-lg bg-white border p-4 space-y-4" aria-label="교사 신문 편집실"
    onKeyDown={event=>{
      if(!(event.ctrlKey||event.metaKey))return;
      const target=event.target as HTMLElement;
      if(target.closest('input,textarea,select,[contenteditable="true"]'))return;
      const key=event.key.toLowerCase();
      if(key==='z'&&!event.shiftKey){event.preventDefault();undoLocal();}
      else if(key==='y'||(key==='z'&&event.shiftKey)){event.preventDefault();redoLocal();}
    }}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <span className="wp-role">교사 · 신문 편집실</span>
        <h4 className="text-lg font-bold text-indigo-950">{paper.title} · 원고·지면 편집</h4>
        <p className="text-xs text-slate-500">
          상태 {data?.status==='PUBLISHED'?'발간 완료':data?.status==='EDITING'?'편집 중':data?.status==='REVISION'?'수정 중':data?.status==='WRITING'?'기사 작성 중':'조회 중'} · 원고 {data?.articles.length||0}개 · 제출 {submitted.length}개
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy||changed} onClick={()=>{if(!mediaReady)setRetryStream(n=>n+1);void refresh();}} className="rounded-lg border px-3 py-2 text-xs font-bold flex items-center gap-1">
          <RefreshCcw className="w-4 h-4"/> 새로고침
        </button>
        {!frozen&&!studentEditor&&<>
        <button type="button" disabled={!data||!mediaReady||busy||shareBusy||remoteUpdate||changed||!submitted.length||!!incoming}
          onClick={()=>void toggleShare(true)} className="rounded-lg bg-indigo-900 text-white px-3 py-2 text-xs font-bold disabled:opacity-50">
          {shareBusy?'처리 중…':'제출 원고 모둠에 보내기'}
        </button>
        {sharing&&<button type="button" disabled={busy||shareBusy||remoteUpdate||changed}
          onClick={()=>void toggleShare(false)} className="rounded-lg border px-3 py-2 text-xs">공유 종료</button>}
        </>}
        <button type="button" disabled={busy||driveBusy||printBusy} onClick={back} className="wp-secondary">← 신문사 목록으로</button>
      </div>
    </div>
    <div className="desk-choices">
      {[['articles','기사 검토'],['layout','지면 편집'],['proof',data?.status==='PUBLISHED'?'인쇄·저장':'발간 전 확인']].map(([id,label])=>
        <button type="button" key={id} disabled={(frozen&&id!=='proof')||(!!publicationRequest&&id==='articles')} aria-pressed={mode===id} onClick={()=>switchMode(id)}>{label}</button>)}
    </div>
    {copyId&&design&&submitted.filter(a=>a.id===copyId).map(article=><CopyEditor key={article.id} article={article}
      design={design} disabled={!editable||!!incoming} close={()=>setCopyId(null)}
      apply={edit=>{setDesign(withEdit(design,article.id,edit));setCopyId(null);}}/>)}
    {mode==='layout'&&!frozen&&<div className="wp-new-stories">
      <strong>{publicationRequest?'편집장 발간 요청 · 교사 최종 검토':studentEditor?'편집장 발간 요청 대기':'교사 편집'}</strong>
      <button type="button" disabled={!!(waitingForLayout||busy||outputBlocked||!items.length||(studentEditor&&!publicationRequest))}
        onClick={()=>void saveLayout(true)}>최종 저장 · 학생에게 공유</button>
    </div>}
    <p role="status" className={'wp-status '+(error?'wp-warning':changed?'wp-warning':'')}>
      {busy?'처리 중…':error?'작업 결과를 확인해 주세요.':remoteUpdate?'최신 자료 확인 필요':changed?'저장하지 않은 지면 변경 사항이 있습니다.':data?'저장된 지면을 표시하고 있습니다.':'지면 불러오는 중…'}
    </p>
    <ClassroomConnectivityBanner
      label="교사 신문 편집실" onRetry={()=>{if(changed){
        setError('미저장 지면이 있습니다. [배치 저장]을 누르거나 작업본을 별도로 백업한 뒤 다시 조회해 주세요.');
        return;
      }void refresh();}}/>
    {(recoverableTeacher||staleTeacher||teacherDraftWarning)&&<div
      className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2" role="status">
      <h4 className="text-sm font-extrabold text-amber-950">이 기기의 지면 작업본</h4>
      {recoverableTeacher&&<p className="text-xs text-amber-950">
        저장하지 않은 지면 변경 사항이 남아 있습니다. 불러오기 전 서버 버전과 기사를 검사합니다.</p>}
      {staleTeacher&&<p className="text-xs text-amber-950">
        서버에 더 최신 신문이 있어 이 작업본을 자동 적용하지 않습니다. 이전 작업본은 파일로 내려받아 확인할 수 있습니다.</p>}
      {teacherDraftWarning&&<p className="text-xs text-rose-900">{teacherDraftWarning}</p>}
      <div className="flex flex-wrap gap-2">
        {recoverableTeacher&&<button type="button" disabled={busy||remoteUpdate}
          onClick={restoreTeacherLayout}
          className="rounded-lg bg-amber-800 text-white px-3 py-2 text-xs font-bold disabled:opacity-40">
          미저장 지면 복원</button>}
        {(recoverableTeacher||staleTeacher)&&<button type="button"
          onClick={()=>downloadTeacherDraft((recoverableTeacher||staleTeacher)!)}
          className="rounded-lg border border-amber-400 px-3 py-2 text-xs font-bold">
          작업본 JSON 다운로드</button>}
        <button type="button" onClick={discardTeacherDraft}
          className="rounded-lg border border-amber-400 px-3 py-2 text-xs font-bold">
          기기 작업본 정리</button>
      </div>
    </div>}
    {mode==='proof'&&<div className="desk-banner">
      <p>{data?.status==='PUBLISHED'?'발간 확정 · 인쇄물에는 도장이 표시되지 않습니다.':!frozen?'지면 편집에서 최종 저장을 눌러 학생에게 공유하세요.':printReport&&!printOverflowMessage(printReport)?'잘림 검사 통과 · 최종 발간을 확정할 수 있어요.':'읽기 전용 · 지면 잘림 검사를 진행하세요.'}</p>
      {data?.status==='REVIEW'&&<button type="button" className="desk-primary" disabled={outputBlocked||busy||printBusy||!printReport||!!printOverflowMessage(printReport)} onClick={publish}>발간 확정</button>}
      <button type="button" className="desk-action" disabled={!data||outputBlocked||busy||changed||printBusy||!items.length}
        onClick={checkProof}>지면 잘림 검사</button>
    </div>}
    {mode==='proof'&&<details className="wp-disclosure" open={output||data?.status==='PUBLISHED'}>
      <summary>인쇄 및 Drive 보관</summary>
      <div className="flex flex-wrap items-center gap-2 mt-3">
        <label className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs font-bold text-indigo-950">
          인쇄·저장 용지
          <select aria-label="신문 인쇄 및 저장 용지 크기" value={paperSize}
            disabled={printBusy} onChange={e=>setPaperSize(e.target.value as NewspaperPaperSize)}
            className="bg-white text-xs font-bold focus:outline-none">
            <option value="A4">A4 · 210×297mm</option>
            <option value="A3">A3 · 297×420mm</option>
          </select>
        </label>
        <button type="button" disabled={outputBlocked||!data||busy||changed||printBusy||!printModel?.stories.length}
          onClick={()=>void requestPrint('page')}
          className="rounded-lg border border-indigo-200 px-3 py-2 text-xs font-bold flex items-center gap-1 disabled:opacity-40">
          <Printer className="w-4 h-4"/> 신문 지면 인쇄·PDF
        </button>
        <button type="button" disabled={outputBlocked||!data||busy||changed||printBusy||!printModel?.stories.length}
          onClick={()=>void saveAllPagesPdf()}
          className="rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-900 disabled:opacity-40">
          전체 {Math.max(1,...(data?.slots||[]).map(slot=>slot.page||1))}면 PDF 한 파일로 저장
        </button>
        <button type="button" disabled={outputBlocked||!data||busy||changed||printBusy||!printModel?.stories.length}
          onClick={()=>void savePageImage('jpg')}
          className="rounded-lg border border-indigo-200 px-3 py-2 text-xs font-bold disabled:opacity-40">
          {currentPage}면 JPG 저장
        </button>
        <button type="button" disabled={outputBlocked||!data||busy||changed||printBusy||!printModel?.stories.length}
          onClick={()=>void savePageImage('png')}
          className="rounded-lg border border-indigo-200 px-3 py-2 text-xs font-bold disabled:opacity-40">
          {currentPage}면 PNG 저장
        </button>
        <button type="button" disabled={outputBlocked||!data||busy||changed||printBusy||!printArticles.length}
          onClick={()=>void requestPrint('articles')}
          className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold flex items-center gap-1 disabled:opacity-40">
          원고 모음 인쇄
        </button>
        <button type="button" disabled={outputBlocked||!data||busy||driveBusy||printBusy||changed}
          onClick={saveEditableArchive} className="rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-950 px-3 py-2 text-xs font-bold disabled:opacity-40">
          Drive 편집본 저장
        </button>
        {data?.status==='PUBLISHED'&&<button type="button"
          disabled={outputBlocked||busy||driveBusy||printBusy||changed||!printModel?.stories.length}
          onClick={savePublicationArchive}
          className="rounded-lg bg-emerald-800 px-3 py-2 text-xs text-white font-bold disabled:opacity-40">
          Drive 발간본+편집본 저장
        </button>}
        <button type="button" disabled={busy||driveBusy||printBusy} onClick={openArchives}
          className="rounded-lg border border-emerald-700 text-emerald-800 px-3 py-2 text-xs font-bold disabled:opacity-40">
          Drive 보관본 보기·불러오기
        </button>
      </div>
    <p className="mt-3 text-xs text-slate-600">A4/A3 용지를 선택한 뒤 PDF는 인쇄 화면에서 PDF 저장을 선택하세요. JPG·PNG는 내 컴퓨터에 저장됩니다. Drive 저장 버튼은 교사가 직접 승인할 때만 사용하며, 발간본 PNG와 재편집용 JSON이 교사 Drive에 별도 파일로 저장됩니다. 발간된 원본은 덮어쓰지 않습니다.</p>
    </details>}
    {driveBusy&&<p role="status" className="text-xs font-semibold text-indigo-800">Google Drive에 연결·처리 중입니다. 중복 실행하지 마세요.</p>}
    {driveOpen&&<div role="dialog" aria-modal="true" aria-label="Google Drive 신문사 보관본"
      className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/60 p-4">
      <div className="w-full max-w-xl rounded-2xl bg-white p-5 shadow-2xl max-h-[80vh] overflow-y-auto space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h4 className="font-extrabold text-base text-indigo-950">Google Drive · 이 신문사 보관본</h4>
          <button type="button" className="rounded-lg border px-3 py-1.5 text-xs font-bold"
            onClick={()=>setDriveOpen(false)}>닫기</button>
        </div>
        <p className="text-xs text-slate-600">현재 교사 계정과 Firebase 프로젝트·신문사에 속한 WePress 보관 파일만 표시합니다. 다운로드는 원본을 변경하지 않습니다.</p>
        {driveFiles.length===0&&<p className="text-xs text-slate-600">Drive에 저장된 파일이 없습니다.</p>}
        {driveFiles.map(file=><div key={file.id} className="rounded-xl border p-3 space-y-2">
          <p className="text-xs font-bold break-all">{file.name}</p>
          <p className="text-[11px] text-slate-500">{file.createdTime?new Date(file.createdTime).toLocaleString('ko-KR'):''}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={driveBusy} onClick={()=>downloadDriveArchive(file)}
              className="rounded-lg border px-3 py-1.5 text-xs font-bold disabled:opacity-40">파일 다운로드</button>
            {file.appProperties?.wepressType==='editable'&&data?.status!=='PUBLISHED'&&
              <button type="button" disabled={outputBlocked||driveBusy||busy||changed}
                onClick={()=>restoreDriveLayout(file)}
                className="rounded-lg bg-indigo-900 px-3 py-1.5 text-white text-xs font-bold disabled:opacity-40">
                지면 배치·디자인 복원
              </button>}
          </div>
        </div>)}
        {data?.status==='PUBLISHED'&&<p className="text-xs text-amber-800">발간된 신문은 수정할 수 없습니다. 편집본 JSON은 내려받아 보관할 수 있습니다.</p>}
      </div>
    </div>}
    {error&&<p role="alert" className="p-3 text-xs rounded-lg bg-red-50 text-red-800">{error} 필요하면 새로고침 후 다시 확인해 주세요.</p>}
    {printModel&&!printModel.stories.length&&<p className="text-xs text-slate-600">신문 지면을 인쇄하려면 기사를 배치하고 저장해 주세요.</p>}
    {printReport&&(printReport.mastheadOverflow||printReport.articleIds.length>0)&&
      <p role="alert" className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900">
        실제 A4 인쇄 레이아웃 검사: {printOverflowMessage(printReport)}
        글자와 사진이 잘리지 않도록 크기나 원고를 조정하고 저장해 주세요.
      </p>}
    {sharing&&<p role="status" className="rounded-lg bg-emerald-50 text-emerald-900 p-3 text-xs">모둠에 지면을 공유하고 있어요. 새 기사나 수정본이 도착하면 [제출 원고 모둠에 보내기]를 누르세요. 예전에 1,500자까지만 공유된 원고도 다시 보내면 끝까지 읽을 수 있어요.</p>}
    {!mediaReady&&<p role="status" className="text-xs text-amber-900">원고와 첨부 자료가 모두 연결되면 인쇄와 저장을 할 수 있어요.</p>}
    {remoteUpdate&&<div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 border border-amber-200 p-3">
      <p className="text-xs font-semibold text-amber-900">신문사 또는 학생 원고가 다른 화면에서 변경되었습니다. 작업을 저장하기 전 최신 자료를 확인하세요.</p>
      <button type="button" disabled={busy} onClick={()=>{
        if((JSON.stringify(items)!==JSON.stringify(data?.items)||JSON.stringify(slots)!==JSON.stringify(data?.slots)||editingId||feedbackId) &&
          !window.confirm('현재 저장되지 않은 교사 편집 내용을 버리고 최신 자료를 불러오시겠습니까?'))return;
        void refresh();
      }} className="rounded-lg bg-amber-900 text-white px-3 py-2 text-xs font-bold disabled:opacity-40">최신 내용 불러오기</button>
    </div>}

    {data&&<>
      <div className={'desk-review '+mode}>
        <aside className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-3 xl:sticky xl:top-4">
          <h5 className="text-sm font-extrabold text-slate-900">디자인 도구</h5>
          <p className="text-[11px] text-slate-600">신문 헤드의 이름·날짜·발간자 외 장식과 스타일을 선택할 수 있습니다.</p>
          {design&&<>
            {([
              ['paperTitle','신문 제목',80],
              ['kicker','상단 장식 글귀',100],
              ['tagline','신문 소개 문구',140],
              ['publishers','발간한 사람들',160],
            ] as const).map(([key,label,max])=><label key={key} className="block text-[11px] font-bold text-slate-700">{label}
              <input className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-xs"
                value={design.masthead[key]} maxLength={max} disabled={busy||data.status==='PUBLISHED'}
                onChange={e=>updateMasthead(key,e.target.value)}/>
            </label>)}
            <label className="block text-[11px] font-bold text-slate-700">발간일
              <input type="date" className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-xs"
                value={design.masthead.date} disabled={busy||data.status==='PUBLISHED'}
                onChange={e=>updateMasthead('date',e.target.value)}/>
            </label>
            <label className="block text-[11px] font-bold text-slate-700">제목 정렬
              <select value={design.masthead.align}
                disabled={busy||data.status==='PUBLISHED'}
                onChange={e=>updateMasthead('align',e.target.value)}
                className="mt-1 w-full rounded-lg border bg-white p-2 text-xs">
                <option value="left">왼쪽</option><option value="center">가운데</option><option value="right">오른쪽</option>
              </select>
            </label>
            <label className="block text-[11px] font-bold text-slate-700">헤드 제목 크기 · {design.masthead.titleSize}pt
              <input type="range" min="18" max="144" step="1" value={design.masthead.titleSize}
                disabled={busy||data.status==='PUBLISHED'} className="w-full"
                onChange={e=>updateMasthead('titleSize',Number(e.target.value))}/>
            </label>
            <label className="block text-[11px] font-bold text-slate-700">헤드 강조 색상
              <select value={design.masthead.accent} className="mt-1 w-full rounded-lg border bg-white p-2 text-xs"
                disabled={busy||data.status==='PUBLISHED'} onChange={e=>updateMasthead('accent',e.target.value)}>
                {[
                  ['#1c1917','먹색'],['#1e3a8a','남색'],['#7c2d12','갈색'],
                  ['#14532d','초록'],['#6b21a8','보라'],['#be123c','분홍']
                ].map(([value,label])=><option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <div className="border-t border-slate-200 pt-3 space-y-2">
              <h6 className="text-xs font-extrabold">신문 제목 왼쪽 마크</h6>
              {design.masthead.logoDataUrl&&<img alt="신문 마크 미리보기" src={design.masthead.logoDataUrl}
                className="w-16 h-16 object-contain rounded border bg-white"/>}
              <label className="block text-[11px]">
                <span className="sr-only">신문 마크 이미지 선택</span>
                <input type="file" accept="image/png,image/jpeg,image/webp"
                  disabled={busy||logoBusy||data.status==='PUBLISHED'}
                  className="w-full text-[11px]"
                  onChange={e=>void uploadMark(e.target.files?.[0]||null)}/>
              </label>
              {design.masthead.logoDataUrl&&<button type="button" onClick={()=>updateMasthead('logoDataUrl','')}
                disabled={busy||data.status==='PUBLISHED'}
                className="rounded border bg-white px-2 py-1 text-xs">마크 삭제</button>}
              <p className="text-[11px] text-slate-500">이미지 파일을 작은 PNG 마크로 변환해 제목 왼쪽에 배치합니다.</p>
            </div>
            <RightImage header={design.masthead} change={v=>updateMasthead('rightImage',v)} disabled={!editable}/>
            <label className="block text-[11px] font-bold text-slate-700">신문 바탕
              <select value={design.masthead.background} className="mt-1 w-full rounded-lg border bg-white p-2 text-xs"
                disabled={busy||data.status==='PUBLISHED'} onChange={e=>updateMasthead('background',e.target.value)}>
                {[
                  ['#f8f3e8','신문지'],['#ffffff','흰색'],['#f1f5f9','연회색'],
                  ['#fff7ed','아이보리'],['#f0fdf4','연초록']
                ].map(([value,label])=><option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            {selectedArticle&&slots.some(slot=>slot.articleId===selectedArticle)&&<div className="rounded-lg border border-indigo-200 bg-white p-3 space-y-2">
              <h6 className="font-extrabold text-xs">선택 기사 글자 크기</h6>
              <p className="text-[11px] break-all">{data.articles.find(a=>a.id===selectedArticle)?.title}</p>
              <input type="range" min="8" max="18" step="1"
                disabled={busy||data.status==='PUBLISHED'}
                value={fontSizeForArticle(design.fonts,selectedArticle)}
                onChange={e=>updateFont(selectedArticle,Number(e.target.value))}
                className="w-full"/>
              <span className="text-[11px]">{fontSizeForArticle(design.fonts,selectedArticle)}pt</span>
            </div>}
          </>}
          <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3 space-y-2">
            <h6 className="text-xs font-extrabold">처음 신문 지면 나누기</h6>
            <p className="text-[11px]">처음 설정한 영역은 기사 수정 요청이 발생해도 자리를 유지합니다.</p>
            <label className="block text-xs">기사 영역 수 (1~12개)
              <select className="w-full rounded border p-2 mt-1" value={slotCount}
                disabled={busy||data.status==='PUBLISHED'}
                onChange={e=>setSlotCount(Number(e.target.value))}>
                {Array.from({length:12},(_,i)=>i+1).map(n=><option key={n} value={n}>{n}개 영역</option>)}
              </select>
            </label>
            <button type="button" disabled={busy||data.status==='PUBLISHED'}
              onClick={()=>initializeSlots(slotCount)}
              className="rounded-lg bg-indigo-900 text-white p-2 w-full text-xs font-bold disabled:opacity-40">
              {slots.length?'영역 수 다시 설정':'이 영역 수로 편집 시작'}
            </button>
            <p className="text-[11px] text-slate-600">현재 {slots.length||0}개 영역 · 기사 {items.length}개 배치</p>
          </div>
        </aside>
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap gap-2 items-center mb-2">
            {Array.from({length:maxPage},(_,index)=>index+1).map(page=>
              <button key={page} type="button" onClick={()=>setCurrentPage(page)}
                className={'rounded-lg px-3 py-1.5 text-xs font-bold border '+(page===currentPage?'bg-stone-900 text-white':'bg-white')}>
                {page}면
              </button>)}
            {mode==='layout'&&maxPage<3&&data.status!=='PUBLISHED'&&<button type="button" onClick={addPage}
              disabled={busy||remoteUpdate}
              className="rounded-lg bg-amber-200 px-3 py-1.5 text-xs font-bold disabled:opacity-40">
              + 지면 추가
            </button>}
          </div>
          {mode==='layout'&&<>
          <NewspaperEditToolbar zoom={zoom} onZoom={setZoom} onUndo={undoLocal} onRedo={redoLocal}
            canUndo={history.canUndo} canRedo={history.canRedo} disabled={!editable}
            selectedTitle={data.articles.find(a=>a.id===selectedArticle)?.title}
            formatting={selectedArticle?design?.articleStyles?.[selectedArticle]:undefined}
            onFormat={changeArticleStyle}/>
          <ArticleInlineFormattingPanel
            article={data.articles.find(a=>a.id===selectedArticle)||null}
            marks={selectedArticle?design?.inlineMarks?.[selectedArticle]:undefined}
            disabled={!editable}
            onChange={marks=>{
              if(!selectedArticle)return;
              setDesign(previous=>previous?{...previous,
                inlineMarks:{...(previous.inlineMarks||{}),[selectedArticle]:marks}}:previous);
            }}/>
          <NewspaperObjectInspector selected={selectedArticle} selectedTitle={data.articles.find(a=>a.id===selectedArticle)?.title}
            slots={slots} design={design||defaultDesign(data.title)} disabled={!editable}
            onSlotsChange={setSlotPlacement} onDesignChange={setDesign}/>
          </>}
          {mode==='proof'?<PaperProof input={{data,photos,charts,imagePositions,reporterNames}} stamp={data.status==='PUBLISHED'} page={currentPage}/>:(
          <div className="overflow-auto max-h-[75vh] rounded-lg border border-slate-200 bg-slate-100 p-2"
            aria-label="신문 편집 지면 확대 보기">
            <div style={{zoom:zoom/100}}>
          <PersonalPageCanvas mediaReady={mediaReady&&!incoming} articles={data.articles} slots={slots} page={currentPage}
            photos={photos} charts={charts} imagePositions={imagePositions} reporterNames={reporterNames} design={design||defaultDesign(data.title)} onMediaChange={updateMedia}
            onColumn={updateMasthead} onMastheadHeightChange={height=>updateMasthead('headerHeightPct',height)}
            onChange={setSlotPlacement} selected={selectedArticle} onSelect={setSelectedArticle}
              disabled={!editable}/>
            </div>
          </div>
          )}
        </div>
        <aside className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2 xl:sticky xl:top-4">
          <h5 className="text-sm font-extrabold text-slate-900">제출 기사 보관함</h5>
          <p className="text-xs text-slate-600">{mode==='articles'?'원문을 확인하고 교정하거나 학생에게 수정을 요청하세요.':'제목을 잡아 가운데 신문으로 옮기거나 기사 위에 놓아 위치를 바꿉니다.'}</p>
          {submitted.length===0&&<p className="text-xs text-slate-500">제출된 기사가 없습니다.</p>}
          {submitted.map(article=><div key={article.id} draggable={!busy&&data.status!=='PUBLISHED'}
            onDragStart={e=>{
              e.dataTransfer.setData('application/x-wepress-article',article.id);
              e.dataTransfer.effectAllowed='move';
            }}
            className="rounded-lg border border-slate-200 bg-white p-2 space-y-2 cursor-grab">
            <div className="flex items-start gap-2">
              <span className="text-xs font-semibold flex-1 break-words">{article.title}{article.teacherCopy&&<small className="block text-indigo-700">교사 편집용 복제본</small>}</span>
              <input aria-label={article.title+' 지면 배치'} type="checkbox"
                checked={items.some(x=>x.articleId===article.id)}
                disabled={busy||data.status==='PUBLISHED'}
                onChange={()=>toggle(article.id)}/>
            </div>
            <p className={mode==='articles'?'whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800':'text-[11px] line-clamp-3 text-slate-500'}>{article.content}</p>
            {mode==='layout'&&<button className="desk-action" type="button" disabled={!editable} onClick={()=>setCopyId(article.id)}>기사 직접 수정</button>}
            {slots.some(slot=>slot.articleId===null&&slot.reservedArticleId===article.id)&&
              <button type="button" disabled={busy||data.status==='PUBLISHED'}
                onClick={()=>setSlotPlacement(restoreReserved(slots,article.id))}
                className="rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-900 px-2 py-1 text-[11px] font-bold disabled:opacity-40">
                재제출 기사 원래 칸에 복원
              </button>}
            {photos[article.id]&&<img src={photos[article.id]} alt="" className="w-full max-h-24 object-contain"/>}
            {article.teacherFeedback&&<p className="text-[11px] text-amber-800">{article.teacherFeedback}</p>}
            {!frozen&&!publicationRequest&&mode==='articles'&&<div className="flex flex-wrap gap-1">
              <button type="button" disabled={busy||changed} onClick={()=>{
                setEditingId(article.id);setFeedbackId(null);
                setEditTitle(article.title);setEditBody(article.content);
              }} className="rounded border px-2 py-1 text-[11px] disabled:opacity-40">교정</button>
              <button type="button" disabled={busy||changed||remoteUpdate||data.articles.length>=36}
                onClick={()=>void copySubmittedArticle(article)}
                className="rounded border border-indigo-200 text-indigo-800 px-2 py-1 text-[11px] disabled:opacity-40">기사 복제</button>
              {article.teacherCopy&&<button type="button" onClick={()=>void removeUnplacedCopy(article)}
                disabled={busy||changed||remoteUpdate||
                  slots.some(slot=>slot.articleId===article.id||slot.reservedArticleId===article.id)}
                title="배치된 복제본은 지면에서 해제하고 먼저 저장해야 삭제할 수 있습니다."
                className="rounded border border-rose-200 text-rose-800 px-2 py-1 text-[11px] disabled:opacity-40">
                복제본 삭제</button>}
              {!article.teacherCopy&&<button type="button" disabled={busy||changed} onClick={()=>{
                setFeedbackId(article.id);setEditingId(null);
                setFeedbackText(article.teacherFeedback||'기사 내용을 지면 크기에 맞게 줄여 다시 제출해 주세요.');
              }} className="rounded border border-amber-300 text-amber-900 px-2 py-1 text-[11px] disabled:opacity-40">수정 요청</button>}
            </div>}
          </div>)}
          {feedbackId&&<div className="rounded-lg border border-amber-300 bg-amber-50 p-2 space-y-2">
            <h6 className="text-xs font-bold">수정 요청 메시지</h6>
            <textarea value={feedbackText} maxLength={2000}
              onChange={e=>setFeedbackText(e.target.value)} rows={4}
              className="rounded-lg border w-full p-2 text-xs"/>
            <div className="flex gap-2">
              <button type="button" disabled={busy||!feedbackText.trim()}
                onClick={requestRevision} className="rounded-lg bg-amber-800 text-white px-2 py-1 text-xs disabled:opacity-40">수정 요청</button>
              <button type="button" onClick={()=>setFeedbackId(null)} className="rounded-lg border px-2 py-1 text-xs">취소</button>
            </div>
          </div>}
          {editingId&&<div className="rounded-lg border border-indigo-200 bg-indigo-50 p-2 space-y-2">
            <h6 className="text-xs font-bold">교사 기사 교정</h6>
            <input value={editTitle} onChange={e=>setEditTitle(e.target.value)} maxLength={200}
              className="w-full border rounded p-2 text-xs"/>
            <textarea value={editBody} onChange={e=>setEditBody(e.target.value)}
              rows={5} className="w-full border rounded p-2 text-xs"/>
            <button type="button" disabled={busy} onClick={correct}
              className="rounded-lg bg-indigo-800 px-3 py-2 text-white text-xs">교정 저장</button>
            <button type="button" onClick={()=>setEditingId(null)} className="ml-2 text-xs underline">취소</button>
          </div>}
        </aside>
      </div>
      <div className="flex flex-wrap gap-2 items-center border-t pt-3">
        {mode==='articles'&&<button type="button" className="desk-primary" onClick={()=>switchMode('layout')}>지면 편집 →</button>}
        {!frozen&&<button type="button" onClick={()=>void saveLayout(false)}
          disabled={outputBlocked||busy||!changed||waitingForLayout}
          className="desk-action">배치 저장</button>}
        {changed&&<p className="text-xs text-amber-800">최종 저장하면 읽기 전용 지면을 공유합니다.</p>}
        {publicationRequest&&!frozen&&<button type="button" disabled={busy}
          onClick={()=>void returnToEditor()}
          className="rounded-lg border border-amber-300 bg-amber-50 text-amber-900 px-3 py-2 text-xs font-bold disabled:opacity-40">
          수정 요청 · 학생 편집 다시 열기
        </button>}
        {!frozen&&(publicationRequest
          ?<p role="status" className="text-xs text-emerald-800 font-semibold">편집장 발간 요청 접수 완료 · 학생 편집 잠금 · 교사 최종 검토 중</p>
          :studentEditor&&<p role="status" className="text-xs text-amber-800">편집장이 저장 및 공유 후 발간 요청을 보내면 최종 발간을 선택할 수 있습니다.</p>)}

      </div>
      {!frozen&&<details className="wp-disclosure">
        <summary>신문사 관리 · 학생 초대 및 편집장</summary>
        <div className="mt-3 space-y-3">
      <p className="text-xs rounded-lg border border-indigo-100 bg-indigo-50 p-3 text-indigo-950">
        설문은 기사를 작성하는 학생이 만들고 학급에 배포합니다. 확정한 결과 이미지는 기자의 기사에 연결되어 편집 지면과 인쇄본에 표시됩니다.
      </p>
      <div className="rounded-lg bg-indigo-50 border border-indigo-100 p-3 space-y-2">
        <h5 className="text-xs font-bold text-indigo-950">학생 초대 관리 · {invitations.length}개</h5>
        {invitations.length===0&&<p className="text-xs text-slate-500">발급한 초대 링크가 없습니다.</p>}
        {invitations.map(invitation=><div key={invitation.id}
          className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-lg border border-indigo-100 p-2 text-xs">
          <div className="space-y-1">
            <div className="font-semibold">{invitation.status==='revoked'?'취소됨':invitation.status==='claimed'?'학생 입장 완료':'발급됨'}</div>
            <p className="text-slate-500">
              {invitation.status==='open'?'링크 만료': '최초 링크 만료'}:
              {' '}{invitation.expiresAt?.toDate?.().toLocaleString('ko-KR')||'확인 필요'}
            </p>
          </div>
          {invitation.status!=='revoked'&&
            <button type="button" disabled={busy} onClick={()=>void revokeInvite(invitation)}
              className="rounded border border-rose-300 text-rose-900 px-2 py-1 disabled:opacity-40">
              초대·접속 취소
            </button>}
        </div>)}
      </div>
      <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 space-y-2">
        <h5 className="font-extrabold text-sm text-indigo-950">모둠 자율 편집장</h5>
        <p className="text-xs text-indigo-900">
          기사를 제출한 학생 중 희망자가 편집장을 맡습니다. 모둠에서 정한 후 학생 화면에서 신청하고, 필요하면 다른 제출 학생에게 넘길 수 있습니다.
        </p>
        <p className="text-xs">
          {studentEditor?'현재 편집장이 있습니다.':'아직 편집장이 없습니다.'}
          {editingIsActive(studentEditor)&&' · 신문 편집 중'}
        </p>
        {studentDesign&&<div className="rounded-lg border bg-white p-3 space-y-2">
          <p className="font-bold text-xs">편집장이 저장 및 공유한 지면 버전 {studentDesign.revision}</p>
          <p className="text-xs text-slate-600">학생들은 저장된 결과를 즉시 확인합니다. 교사는 인쇄·발간에 사용할 공식 지면에 적용할 수 있습니다.</p>
          <button type="button" disabled={busy||changed||remoteUpdate||data?.status==='PUBLISHED'}
            onClick={()=>void applyStudentDesign()}
            className="rounded-lg bg-indigo-900 px-3 py-2 text-white text-xs font-bold disabled:opacity-40">
            편집장 저장본 공식 신문에 적용
          </button>
        </div>}
      </div>
      <div className="rounded-lg bg-slate-50 border p-3 space-y-2">
        <h5 className="text-xs font-bold">학생 접속 {sessions.length}개</h5>
        {sessions.map(student=><div key={student.uid} className="flex gap-2 items-center text-xs">
          <span className="font-mono">{student.uid.slice(0,10)}…</span>
          <span>{student.active?'허용 중':'해제됨'}</span>

          {student.active&&<button type="button" disabled={busy} onClick={()=>revoke(student.uid)}
            className="rounded border border-rose-300 bg-white text-rose-800 px-2 py-1 disabled:opacity-40">접속 해제</button>}
        </div>)}
      </div>
        </div>
      </details>}
    </>}
    <style>{`${personalPrintableCss}
      @page { size: ${paperSize} portrait; margin: 0; }
      @media screen {
        #wepress-personal-print { display: none !important; }
        #wepress-personal-print.wepress-print-measure {
          display: block !important; visibility: hidden !important;
          position: fixed !important; width: ${PAPER_DIMENSIONS[paperSize].widthMm}mm !important;
          top: 0 !important; left: -15000px !important;
          pointer-events: none !important; opacity: 0 !important;
        }
        #wepress-personal-print.wepress-print-export {
          visibility: visible !important; opacity: 1 !important;
        }
      }
      @media print {
        body * { visibility: hidden !important; }
        #wepress-personal-print, #wepress-personal-print * {
          visibility: visible !important;
        }
        #wepress-personal-print {
          display: block !important; position: absolute; top: 0; left: 0;
          width: ${PAPER_DIMENSIONS[paperSize].widthMm}mm; color: #111; background: white;
        }
        #wepress-personal-print .paper-articles {
          padding: 0 16mm 16mm; display: block;
          column-count: 2; column-gap: 10mm;
          column-rule: 1px solid #ccc;
        }
        #wepress-personal-print .paper-story {
          break-inside: avoid-column; page-break-inside: avoid;
          margin: 0 0 7mm;
        }
        #wepress-personal-print .article-print-header {
          padding: 16mm 16mm 8mm;
        }
      }
    `}</style>
    {preflight&&<div id="wp-before-lock" aria-hidden style={{position:'fixed',left:0,top:0,visibility:'hidden',pointerEvents:'none'}}>
      <PersonalPrintablePage data={preflight} photos={photos} charts={charts} imagePositions={imagePositions} reporterNames={reporterNames}/>
    </div>}
    {data&&<div id="wepress-personal-print" aria-hidden="true"
      className={'text-stone-950 '+(measuringPrint?'wepress-print-measure':'')+(exportingImage?' wepress-print-export':'')}>
      {printMode==='page'?<PersonalPrintablePage data={data} photos={photos} charts={charts} imagePositions={imagePositions} reporterNames={reporterNames} paperSize={paperSize}/>:<>
      <header className="article-print-header border-b-4 border-stone-800 pb-3 mb-5">
        <div className="flex items-center justify-center gap-3">
          {data.design.masthead.logoDataUrl&&<img src={data.design.masthead.logoDataUrl} alt="신문 마크"
            style={{width:'18mm',height:'18mm',objectFit:'contain'}}/>}
          <h1 className="font-serif font-black text-3xl text-center">{data.design.masthead.paperTitle||data.title}</h1>
        </div>
        <p className="text-center text-xs mt-2">발간일 {data.design.masthead.date||new Date().toLocaleDateString('ko-KR')}
          {data.design.masthead.publishers&&' · 발간 '+data.design.masthead.publishers}</p>
      </header>
      <div className="paper-articles">
        {printArticles.map(a=><article key={a.id} className="paper-story">
          <h2 className="font-serif font-black text-lg mb-2">{a.title}</h2>
          {a.subtitle&&<p className="text-sm font-semibold italic mb-2">{a.subtitle}</p>}
          <div style={{
            fontSize:(data.design.fonts?.[a.id]||11)+'pt',
            fontFamily:data.design.faces?.[a.id]||'serif',
            color:data.design.ink?.[a.id]||'#111827',
            fontWeight:data.design.articleStyles?.[a.id]?.bold?'bold':undefined,
            fontStyle:data.design.articleStyles?.[a.id]?.italic?'italic':undefined,
            textDecoration:data.design.articleStyles?.[a.id]?.underline?'underline':undefined,
            textAlign:data.design.articleStyles?.[a.id]?.align||'left',
            lineHeight:data.design.articleStyles?.[a.id]?.lineHeight||1.35
          }}>
            <ArticleVisualBody body={displayTypoPatches(a.content,data.design.proofs?.[a.id])}
              inlineMarks={data.design.inlineMarks?.[a.id]} printMode printMaxHeight="70mm"
              visuals={[
                ...(photos[a.id]?[{key:'photo',src:photos[a.id],title:a.title+' 사진'}]:[]),
                ...(charts[a.id]||[]).map(chart=>({key:chart.id,src:chart.imageData,title:chart.title}))
              ]}
              positions={mapPositions(imagePositions[a.id]||[])}
              widthStyles={data.design.media?.[a.id]||{}}/>
          </div>
        </article>)}
      </div>
      {printArticles.length===0&&<p>인쇄할 제출 원고가 없습니다.</p>}
      </>}
    </div>}
  </section>;
}

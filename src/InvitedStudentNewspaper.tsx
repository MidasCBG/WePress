import React,{useCallback,useEffect,useRef,useState} from 'react';
import { BookOpen, CheckCircle2, Download, LogIn, RefreshCcw, Save, Upload, Bell } from 'lucide-react';
import {collection,doc,onSnapshot} from 'firebase/firestore';
import {classSurveyFolder} from './lib/studentClassSurveys';
import {requestEditorTransfer,answerEditorTransfer,type EditorTransferRequest} from './lib/editorTransferRequests';
import {articleRevisionToken} from './lib/personalStudent';
import {
  claimPersonalInvitation,getMyPersonalArticle,saveMyPersonalArticle,
  type StudentPersonalContext, type MyPersonalArticle
} from './lib/personalStudent';
import {draftKey,loadStudentDraft,saveStudentDraft,clearStudentDraft,downloadStudentDraft,parseStudentBackup} from './lib/studentDraft';
import InvitedStudentSurveys from './InvitedStudentSurveys';
import StudentClassSurveys from './StudentClassSurveys';
import {confirmStudentNewspaperCode,matchesInvitedClass} from './lib/personalJoinCode';
import InvitedStudentSharedPreview from './InvitedStudentSharedPreview';
import InvitedStudentEditor from './InvitedStudentEditor';
import {electSelfAsEditor,editingIsActive,normalizeSharedView,type EditorAssignment,type EditorCommittedDesign} from './lib/personalEditorWorkspace';
import type {SharedPreview} from './lib/personalSharedPreview';
import {compressArticlePhoto,getMyArticlePhoto,saveMyArticlePhoto,deleteMyArticlePhoto} from './lib/personalPhotos';
import {saveMyArticleChart,listMyArticleCharts,type ArticleChart} from './lib/personalArticleCharts';
import type {ArticleImagePosition} from './lib/articleImagePositions';
import {loadMyImagePositions,saveMyImagePositions,mapPositions,
  defaultImagePosition} from './lib/articleImagePositions';
import ArticleVisualBody from './ArticleVisualBody';
import {articleFonts,articleColors,articleSizes,articleAlignments,defaultArticleAppearance,normalizeArticleAppearance,articleAppearanceStyle,type ArticleAppearance} from './lib/articleAppearance';
import ClassroomConnectivityBanner from './ClassroomConnectivityBanner';
import {activeInlineMarks,type ArticleInlineMark} from './lib/articleInlineFormatting';
import {normalizeParagraphAlignments,setWriterTextStyle,setParagraphAlignment,rebaseWriterMarks,rebaseParagraphAlignments,type ParagraphAlignment,type ArticleTextSelection} from './lib/reporterFormatting';
import {watchMyEditorRevision,resolveMyEditorRevision,type EditorRevisionRequest} from './lib/editorRevisionRequests';
import {watchMyArticleUnlock,watchArticleUnlockRequests,requestArticleUnlock,approveArticleUnlock,type ArticleUnlockRequest} from './lib/articleUnlockRequests';

export default function InvitedStudentNewspaper({encoded,classroomSession}:{encoded?:string;classroomSession?:StudentPersonalContext}){
  const [ctx,setCtx]=useState<StudentPersonalContext|null>(null);
  const [title,setTitle]=useState('');
  const [subtitle,setSubtitle]=useState('');
  const [appearance,setAppearance]=useState<ArticleAppearance>({...defaultArticleAppearance});
  const [appearanceCustomized,setAppearanceCustomized]=useState(false);
  const [content,setContent]=useState('');
  const [inlineMarks,setInlineMarks]=useState<ArticleInlineMark[]>([]);
  const [paragraphAlignments,setParagraphAlignments]=useState<ParagraphAlignment[]>([]);
  const selectionRef=useRef<ArticleTextSelection>({start:0,end:0,paragraph:0});
  const [pendingSurveys,setPendingSurveys]=useState(0);
  const [notificationsOpen,setNotificationsOpen]=useState(false);
  const handlePendingSurveys=useCallback((count:number)=>setPendingSurveys(count),[]);
  const updateBody=(next:string)=>{
    setInlineMarks(previous=>rebaseWriterMarks(content,next,previous));
    setParagraphAlignments(previous=>rebaseParagraphAlignments(content,next,previous));
    setContent(next);markDirty();
  };
  const captureTextSelection=(selection:ArticleTextSelection)=>{
    selectionRef.current=selection;
    cursorParagraphRef.current=selection.paragraph;
  };
  const scopedAppearance=(patch:Partial<ArticleAppearance>)=>{
    try{
      if(patch.textAlign){
        setParagraphAlignments(old=>setParagraphAlignment(content,old,selectionRef.current,patch.textAlign!));
      }else{
        setInlineMarks(setWriterTextStyle(content,inlineMarks,selectionRef.current,patch));
      }
      markDirty();setError('');
    }catch(e:any){setError(e?.message||'서식을 적용할 본문 글자를 먼저 선택해 주세요.');}
  };
  const [submitted,setSubmitted]=useState(false);
  const [hasSubmittedOnce,setHasSubmittedOnce]=useState(false);
  const [teacherFeedback,setTeacherFeedback]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [enteredCode,setEnteredCode]=useState('');
  const [enteredGrade,setEnteredGrade]=useState('');
  const [enteredClass,setEnteredClass]=useState('');
  const [schoolConfirmed,setSchoolConfirmed]=useState(false);
  const [codeVerified,setCodeVerified]=useState(false);
  const [codeBusy,setCodeBusy]=useState(false);
  const [codeError,setCodeError]=useState('');
  const [codeFailures,setCodeFailures]=useState(0);
  const [published,setPublished]=useState(false);
  const [publicationRequested,setPublicationRequested]=useState(false);
  // Confirmed revocation and missing paper are separate from network errors.
  const [accessRevoked,setAccessRevoked]=useState(false);
  const [paperMissing,setPaperMissing]=useState(false);
  const revoked=accessRevoked||paperMissing;
  const [accessSyncError,setAccessSyncError]=useState('');
  const [paperSyncError,setPaperSyncError]=useState('');
  const [connectionEpoch,setConnectionEpoch]=useState(0);
  const [deviceOnline,setDeviceOnline]=useState(()=>typeof navigator==='undefined'||navigator.onLine);
  const connectionIssue=accessSyncError||paperSyncError;
  const [accessReady,setAccessReady]=useState(false);
  const [accessExpiresAt,setAccessExpiresAt]=useState<number|null>(null);
  const [revision,setRevision]=useState<string|null>(null);
  const [hydrated,setHydrated]=useState(false);
  const [dirty,setDirty]=useState(false);
  const [localRecovery,setLocalRecovery]=useState<any|null>(null);
  const [saveMessage,setSaveMessage]=useState('');
  const [remoteNotice,setRemoteNotice]=useState('');
  const [autoRetryPaused,setAutoRetryPaused]=useState(false);
  const dirtyRef=useRef(false);
  const busyRef=useRef(false);
  const revisionRef=useRef<string|null>(null);
  const recoveryRef=useRef(false);
  const [photo,setPhoto]=useState<string|null>(null);
  const [photoBusy,setPhotoBusy]=useState(false);
  const [myCharts,setMyCharts]=useState<ArticleChart[]>([]);
  const [imagePositions,setImagePositions]=useState<ArticleImagePosition[]>([]);
  const cursorParagraphRef=useRef<number|null>(null);
  const positionImageAtCursor=async(key:string)=>{
    if(!ctx||reporterLocked||published||publicationRequested||revoked)return;
    const anchor=cursorParagraphRef.current;
    if(anchor===null){setSaveMessage('본문에서 위치를 먼저 선택한 뒤 이미지를 넣어 주세요.');return;}
    const previous=imagePositions.find(item=>item.key===key)||defaultImagePosition(key,content);
    await updateImagePosition({...previous,afterParagraph:Math.max(0,Math.min(anchor+1,content.split('\n').length))});
  };
  const [imagePositionBusy,setImagePositionBusy]=useState(false);
  const [editorRevision,setEditorRevision]=useState<EditorRevisionRequest|null>(null);
  const [unlockRequest,setUnlockRequest]=useState<ArticleUnlockRequest|null>(null);
  const [pendingUnlocks,setPendingUnlocks]=useState<ArticleUnlockRequest[]>([]);
  const [unlockReason,setUnlockReason]=useState('');
  const [unlockBusy,setUnlockBusy]=useState(false);
  const [allCharts,setAllCharts]=useState<Record<string,ArticleChart[]>>({});
  const [allPhotos,setAllPhotos]=useState<Record<string,string>>({});
  const [allImagePositions,setAllImagePositions]=useState<Record<string,ArticleImagePosition[]>>({});
  const [sharedPreview,setSharedPreview]=useState<SharedPreview|null>(null);
  const [assignment,setAssignment]=useState<EditorAssignment|null>(null);
  const [committedView,setCommittedView]=useState<EditorCommittedDesign|null>(null);
  const [classmates,setClassmates]=useState<Array<{uid:string;name:string;paperId:string;status:string}>>([]);
  const [transferRequest,setTransferRequest]=useState<EditorTransferRequest|null>(null);
  const [transferChoice,setTransferChoice]=useState<{uid:string;name:string}|null>(null);
  const [workspaceMode,setWorkspaceMode]=useState<'REPORTER'|'EDITOR'>('REPORTER');
  const editorReturnRef=useRef<(()=>Promise<void>)|null>(null);
  const registerEditorReturn=useCallback((callback:(()=>Promise<void>)|null)=>{
    editorReturnRef.current=callback;
  },[]);
  const lastTransferStatus=useRef<string|null>(null);
  const [editorBusy,setEditorBusy]=useState(false);
  const [editorNotice,setEditorNotice]=useState('');
  const [editorError,setEditorError]=useState('');
  const [currentTime,setCurrentTime]=useState(Date.now());
  useEffect(()=>{
    if(!ctx||!accessReady||revoked)return;
    const ref=collection(ctx.db,'teachers',ctx.link.teacherUid,'newspapers',ctx.paperId,'articleCharts');
    return onSnapshot(ref,snap=>{
      setAllCharts(Object.fromEntries(snap.docs.map(d=>[d.id,Array.isArray(d.data().charts)?d.data().charts:[]])));
    },e=>setEditorError(e.code==='permission-denied'
      ?'설문 이미지 접근 권한이 없습니다. 교사 화면에서 Firebase 보안 규칙을 최신 버전으로 다시 적용해 주세요.'
      :'첨부 설문 이미지 불러오기 실패: '+e.message));
  },[ctx?.uid,ctx?.paperId,ctx?.link.teacherUid,accessReady,revoked]);
  useEffect(()=>{
    if(!ctx||!accessReady||revoked)return;
    const root=['teachers',ctx.link.teacherUid,'newspapers',ctx.paperId] as const;
    const unsubscribePhotos=onSnapshot(collection(ctx.db,...root,'articleImages'),snap=>{
      setAllPhotos(Object.fromEntries(snap.docs.filter(d=>typeof d.data().dataUrl==='string')
        .map(d=>[d.id,d.data().dataUrl as string])));
    },e=>setEditorError('기자 사진 공유 오류: '+e.message));
    const unsubscribePositions=onSnapshot(collection(ctx.db,...root,'articleMedia'),snap=>{
      setAllImagePositions(Object.fromEntries(snap.docs.map(d=>[d.id,
        Array.isArray(d.data().items)?d.data().items as ArticleImagePosition[]:[]])));
    },e=>setEditorError('기자 이미지 배치 동기화 오류: '+e.message));
    return ()=>{unsubscribePhotos();unsubscribePositions();};
  },[ctx?.uid,ctx?.paperId,ctx?.link.teacherUid,accessReady,revoked]);
  useEffect(()=>{
    if(!ctx||!accessReady||revoked)return;
    return watchMyEditorRevision(ctx,setEditorRevision,
      e=>setEditorError('편집장 수정 요청 동기화 실패: '+e.message));
  },[ctx?.uid,ctx?.paperId,ctx?.link.teacherUid,accessReady,revoked]);
  useEffect(()=>{
    if(!ctx?.classroom||!accessReady||revoked)return;
    const folderId=classSurveyFolder(ctx);
    return onSnapshot(collection(ctx.db,'teachers',ctx.link.teacherUid,'classLobbies',folderId,'students'),
      snap=>setClassmates(snap.docs.map(entry=>({
        uid:entry.id,name:String(entry.data().name||'').trim(),
        paperId:String(entry.data().assignedNewspaperId||''),
        status:String(entry.data().status||'')
      }))),error=>setEditorError('신문사 친구 목록을 불러오지 못했습니다: '+error.message));
  },[ctx?.uid,ctx?.paperId,ctx?.link.teacherUid,accessReady,revoked]);
  useEffect(()=>{
    if(!ctx||!accessReady||revoked)return;
    const ref=doc(ctx.db,'teachers',ctx.link.teacherUid,'editorTransferRequests',ctx.paperId);
    return onSnapshot(ref,snap=>{
      const value=snap.exists()?snap.data() as EditorTransferRequest:null;
      setTransferRequest(value);
      if(value?.status==='PENDING'&&value.toUid===ctx.uid)setWorkspaceMode('EDITOR');
      if(value?.fromUid===ctx.uid&&value.status!=='PENDING'){
        const signature=value.createdAt?.toMillis?.()+':'+value.status;
        if(lastTransferStatus.current!==signature){
          lastTransferStatus.current=signature;
          setEditorNotice(value.status==='DECLINED'
            ?value.toName+' 학생이 편집장 권한 받기를 거절했습니다. 현재 편집장 권한은 그대로 유지됩니다.'
            :value.toName+' 학생이 편집장 권한을 수락했습니다.');
        }
      }
    },error=>setEditorError('편집장 권한 요청 확인 실패: '+error.message));
  },[ctx?.uid,ctx?.paperId,ctx?.link.teacherUid,accessReady,revoked]);
  useEffect(()=>{
    if(!ctx||!accessReady||revoked)return;
    return watchMyArticleUnlock(ctx,setUnlockRequest,
      e=>setEditorError('기사 수정 허가 상태 동기화 실패: '+e.message));
  },[ctx?.uid,ctx?.paperId,ctx?.link.teacherUid,accessReady,revoked]);
  useEffect(()=>{
    if(!ctx||!isEditor||!accessReady||revoked)return;
    return watchArticleUnlockRequests(ctx,setPendingUnlocks,
      e=>setEditorError('기자 수정 요청 목록 확인 실패: '+e.message));
  },[ctx?.uid,ctx?.paperId,ctx?.link.teacherUid,assignment?.editorUid,accessReady,revoked]);
  useEffect(()=>{
    if(!hydrated||!ctx||published||publicationRequested)return;
    if(unlockRequest?.status==='APPROVED'){
      setWorkspaceMode('REPORTER');
    }else if(submitted){
      setWorkspaceMode('EDITOR');
    }
  },[submitted,unlockRequest?.status,hydrated,ctx?.uid,published,publicationRequested]);
    const photoInput=useRef<HTMLInputElement|null>(null);
  const importRef=useRef<HTMLInputElement|null>(null);
  const localKey=ctx?draftKey(ctx.link.projectId,ctx.paperId,ctx.uid):'';
  useEffect(()=>{
    let disposed=false;
    (async()=>{
      try{
        if(!classroomSession&&!encoded)throw Error('학생의 학급 또는 초대 연결이 없습니다.');
        const result=classroomSession||await claimPersonalInvitation(encoded!);
        const [article,photoUrl,placements]=await Promise.all([
          getMyPersonalArticle(result),getMyArticlePhoto(result),loadMyImagePositions(result)
        ]);
        if(disposed)return;
        setCtx(result);
        setCodeVerified(Boolean(classroomSession));setEnteredCode('');
        setEnteredGrade('');setEnteredClass('');setSchoolConfirmed(false);
        setAccessReady(false);setAccessExpiresAt(null);
        setAccessRevoked(false);setPaperMissing(false);
        setAccessSyncError('');setPaperSyncError('');
        setPhoto(photoUrl);
        setImagePositions(placements);
        void listMyArticleCharts(result).then(value=>{if(!disposed)setMyCharts(value);}).catch(()=>{});
        setTitle(article?.title||'');
        setSubtitle(article?.subtitle||'');
        setAppearance(normalizeArticleAppearance(article?.appearance));setAppearanceCustomized(!!article?.appearance);
        setContent(article?.content||'');
        setInlineMarks(activeInlineMarks(article?.content||'',article?.inlineMarks));
        setParagraphAlignments(normalizeParagraphAlignments(article?.paragraphAlignments));
        setSubmitted(article?.submitted||false);
        setTeacherFeedback(article?.teacherFeedback||'');
        setRevision(article?.revisionToken||null);
        revisionRef.current=article?.revisionToken||null;
        dirtyRef.current=false;busyRef.current=false;
        const key=draftKey(result.link.projectId,result.paperId,result.uid);
        const local=loadStudentDraft(key);
        if(local && (local.title!==article?.title || local.subtitle!==article?.subtitle || local.content!==article?.content || JSON.stringify(local.appearance||null)!==JSON.stringify(article?.appearance||null)||
          JSON.stringify(local.inlineMarks||[])!==JSON.stringify(article?.inlineMarks||[])||
          JSON.stringify(local.paragraphAlignments||[])!==JSON.stringify(article?.paragraphAlignments||[]))){
          recoveryRef.current=true;
          setLocalRecovery(local);
        }else recoveryRef.current=false;
        setHydrated(true);
      }catch(e:any){if(!disposed)setError(e?.message||'학생 접속에 실패했습니다.');}
      finally{if(!disposed)setLoading(false);}
    })();
    return ()=>{disposed=true;};
  },[encoded,classroomSession?.paperId]);
  useEffect(()=>{
    if(!ctx)return;
    const paperRef=doc(ctx.db,'teachers',ctx.link.teacherUid,'publicPapers',ctx.paperId);
    const accessRef=doc(ctx.db,'teachers',ctx.link.teacherUid,'studentAccess',ctx.uid);
    const articleRef=doc(ctx.db,'teachers',ctx.link.teacherUid,'newspapers',ctx.paperId,'articles',ctx.uid);
    const assignmentRef=doc(ctx.db,'teachers',ctx.link.teacherUid,'editorAssignments',ctx.paperId);
    const publicationRef=doc(ctx.db,'teachers',ctx.link.teacherUid,'publicationRequests',ctx.paperId);
    const viewRef=doc(ctx.db,'teachers',ctx.link.teacherUid,'editorViews',ctx.paperId);
    const unsubscribePublication=onSnapshot(publicationRef,snapshot=>{
      setPublicationRequested(snapshot.exists());
    },e=>setEditorError('발간 요청 확인 실패: '+e.message));
    const unsubscribePaper=onSnapshot(paperRef,snapshot=>{
      // Cached empty snapshots on a disconnected Chromebook do not prove deletion.
      if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)return;
      setPaperSyncError('');
      if(!snapshot.exists()){setPaperMissing(true);return;}
      setPaperMissing(false);
      setPublished(snapshot.data().status==='PUBLISHED');
      setSharedPreview(snapshot.data().sharePreview===true
        ?(snapshot.data().editorPreview||null) as SharedPreview:null);
    },e=>{
      setPaperSyncError('신문 정보를 서버에서 확인하지 못했습니다. 연결을 점검한 뒤 다시 확인하세요. '+(e?.message||''));
    });
    const unsubscribeAccess=onSnapshot(accessRef,snapshot=>{
      if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)return;
      setAccessSyncError('');
      const record=snapshot.data();
      const expiresAt=record?.expiresAt?.toMillis?.();
      if(!snapshot.exists()||record?.active!==true||record?.newspaperId!==ctx.paperId||
        !Number.isFinite(expiresAt)||expiresAt<=Date.now()){
        setAccessRevoked(true);setAccessReady(false);return;
      }
      setAccessRevoked(false);
      setAccessExpiresAt(expiresAt);setAccessReady(true);
    },e=>{
      // A subscription error is not a confirmed teacher ejection.
      // Freeze writes and allow explicit reconnection verification.
      setAccessReady(false);
      setAccessSyncError('학생 접속 권한을 서버에서 확인하지 못했습니다. 연결 복원 후 다시 확인하세요. '+(e?.message||''));
    });
    const unsubscribeArticle=onSnapshot(articleRef,snapshot=>{
      // Never replace a server-confirmed article with an older local cache snapshot.
      if(snapshot.metadata.hasPendingWrites||snapshot.metadata.fromCache)return;
      const data=snapshot.exists()?snapshot.data():null;
      const remoteRevision=articleRevisionToken(data?.updatedAt);
      setTeacherFeedback(typeof data?.teacherFeedback==='string'?data.teacherFeedback:'');
      if(dirtyRef.current||busyRef.current||recoveryRef.current){
        if(remoteRevision!==revisionRef.current && !busyRef.current)
          setRemoteNotice('다른 기기 또는 선생님이 원고를 변경했습니다. 현재 작업본은 유지됩니다. 먼저 파일로 백업한 뒤 최신 원고를 확인해 주세요.');
        return;
      }
      setTitle(typeof data?.title==='string'?data.title:'');
      setSubtitle(typeof data?.subtitle==='string'?data.subtitle:'');
      setAppearance(normalizeArticleAppearance(data?.appearance));setAppearanceCustomized(!!data?.appearance);
      setContent(typeof data?.content==='string'?data.content:'');
      setSubmitted(data?.submitted===true);
      setRevision(remoteRevision);revisionRef.current=remoteRevision;
      setRemoteNotice('');
    },()=>setRemoteNotice('다른 기기 원고 변경 알림 연결을 확인할 수 없습니다.'));
    const unsubscribeAssignment=onSnapshot(assignmentRef,snapshot=>{
      setAssignment(snapshot.exists()?snapshot.data() as EditorAssignment:null);
    },()=>setAssignment(null));
    const unsubscribeView=onSnapshot(viewRef,snapshot=>{
      setCommittedView(snapshot.exists()?snapshot.data() as EditorCommittedDesign:null);
    },()=>setCommittedView(null));
    return ()=>{unsubscribePublication();unsubscribePaper();unsubscribeAccess();unsubscribeArticle();unsubscribeAssignment();unsubscribeView();};
  },[ctx,connectionEpoch]);
  useEffect(()=>{
    const offline=()=>setDeviceOnline(false);
    const online=()=>{setDeviceOnline(true);setConnectionEpoch(value=>value+1);};
    window.addEventListener('offline',offline);
    window.addEventListener('online',online);
    return()=>{window.removeEventListener('offline',offline);window.removeEventListener('online',online);};
  },[]);
  useEffect(()=>{
    if(!hydrated||!ctx||!dirty)return;
    const draft={schoolId:ctx.link.projectId,newspaperId:ctx.paperId,title,subtitle,content,
      inlineMarks,paragraphAlignments,appearance:appearanceCustomized?appearance:null};
    if(!saveStudentDraft(localKey,draft))setSaveMessage('기기에 임시 보관할 수 없습니다. 작업본 파일을 내려받아 주세요.');
  },[title,subtitle,content,appearance,appearanceCustomized,inlineMarks,paragraphAlignments,dirty,hydrated,ctx,localKey]);
  useEffect(()=>{
    const timer=window.setInterval(()=>setCurrentTime(Date.now()),30_000);
    return ()=>window.clearInterval(timer);
  },[]);
  const accessExpired=accessExpiresAt!==null&&currentTime>=accessExpiresAt;
  const accessBlocked=revoked||accessExpired;
  const isEditor=assignment?.editorUid===ctx?.uid;
  const unreadCount=pendingSurveys+(editorRevision?.status==='OPEN'?1:0)+
    (transferRequest?.status==='PENDING'&&transferRequest.toUid===ctx?.uid?1:0)+
    (isEditor?pendingUnlocks.filter(item=>item.status==='PENDING').length:0);
  const sharingView=sharedPreview?normalizeSharedView(sharedPreview,committedView):null;
  const editing=editingIsActive(assignment,currentTime);
  const nominate=async()=>{
    if(!ctx||!accessReady||accessBlocked||!submitted||editorBusy)return;
    setEditorBusy(true);setEditorError('');setEditorNotice('');
    try{
      await electSelfAsEditor(ctx);
      setEditorNotice('신문 편집장으로 등록되었습니다. [편집 시작]을 눌러 디자인을 시작할 수 있습니다.');
    }catch(e:any){setEditorError(e?.message||'편집장을 신청하지 못했습니다.');}
    finally{setEditorBusy(false);}
  };
  const handover=async()=>{
    if(!ctx||!accessReady||accessBlocked||!isEditor||editorBusy||!transferChoice||editing)return;
    setEditorBusy(true);setEditorError('');setEditorNotice('');
    try{
      const sender=classmates.find(item=>item.uid===ctx.uid);
      await requestEditorTransfer(ctx,transferChoice.uid,sender?.name||'현재 편집장',transferChoice.name);
      setTransferChoice(null);
      setEditorNotice(transferChoice.name+' 학생에게 편집장 권한 수락 요청을 보냈습니다.');
    }catch(e:any){setEditorError(e?.message||'편집장 권한 요청을 보내지 못했습니다.');}
    finally{setEditorBusy(false);}
  };
  const answerTransfer=async(accept:boolean)=>{
    if(!ctx||!accessReady||accessBlocked||editorBusy)return;
    setEditorBusy(true);setEditorError('');setEditorNotice('');
    try{
      await answerEditorTransfer(ctx,accept);
      setEditorNotice(accept?'편집장 권한을 수락했습니다. 이제 신문을 편집할 수 있습니다.':
        '편집장 권한을 거절했습니다. 요청한 학생에게 거절 사실이 전달됩니다.');
    }catch(e:any){setEditorError(e?.message||'요청 응답에 실패했습니다.');}
    finally{setEditorBusy(false);}
  };
  const changeAppearance=(patch:Partial<ArticleAppearance>)=>{setAppearance(p=>({...p,...patch}));setAppearanceCustomized(true);markDirty();};
  const markDirty=()=>{
    dirtyRef.current=true;
    setDirty(true);
    // Keep server-submitted state true while an approved reporter prepares
    // a local revision. The editor's shared newspaper stays on the last submission.
    setSaveMessage(submitted?'수정 작업본은 이 기기에 저장됩니다. 편집장 허가 후 [기사 다시 제출]로 확정하세요.':'편집 중 · 입력을 멈추면 5초 후 자동저장합니다.');
  };
  const restoreLatest=async()=>{
    if(!ctx)return;
    if(dirty&&!window.confirm('아직 제출하지 않은 변경 내용을 버리고 서버의 최신 원고를 불러올까요? 작업본 파일로 백업할 수도 있습니다.'))return;
    setBusy(true);
    try{
      const latest=await getMyPersonalArticle(ctx);
      setTitle(latest?.title||'');setSubtitle(latest?.subtitle||'');setContent(latest?.content||'');
      setAppearance(normalizeArticleAppearance(latest?.appearance));setAppearanceCustomized(!!latest?.appearance);
      setInlineMarks(activeInlineMarks(latest?.content||'',latest?.inlineMarks));
      setParagraphAlignments(normalizeParagraphAlignments(latest?.paragraphAlignments));
      setSubmitted(latest?.submitted||false);
      setTeacherFeedback(latest?.teacherFeedback||'');setRevision(latest?.revisionToken||null);
      dirtyRef.current=false;recoveryRef.current=false;revisionRef.current=latest?.revisionToken||null;
      setDirty(false);setLocalRecovery(null);setRemoteNotice('');setAutoRetryPaused(false);clearStudentDraft(localKey);
      setSaveMessage('서버 최신 원고를 불러왔습니다.');setError('');
    }catch(e:any){setError(e?.message||'다시 불러오지 못했습니다.');}
    finally{setBusy(false);}
  };
  const exportDraft=()=>{
    if(!ctx)return;
    downloadStudentDraft({schoolId:ctx.link.projectId,newspaperId:ctx.paperId,title,subtitle,content,
      appearance:appearanceCustomized?appearance:null,inlineMarks,paragraphAlignments});
  };
  const importDraft=async(file:File|null)=>{
    if(!ctx||!file||reporterLocked)return;
    try{
      const parsed=await parseStudentBackup(file,ctx.link.projectId);
      if(parsed.newspaperId!==ctx.paperId)throw Error('다른 신문사의 원고 작업본입니다.');
      if(!window.confirm('현재 편집 중인 내용을 파일 작업본으로 바꾸시겠습니까?'))return;
      setTitle(parsed.title);setSubtitle(parsed.subtitle||'');setContent(parsed.content);
      setAppearance(normalizeArticleAppearance(parsed.appearance));setAppearanceCustomized(!!parsed.appearance);
      setInlineMarks(activeInlineMarks(parsed.content||'',parsed.inlineMarks));
      setParagraphAlignments(normalizeParagraphAlignments(parsed.paragraphAlignments));
      dirtyRef.current=true;recoveryRef.current=false;
      setDirty(true);setLocalRecovery(null);setAutoRetryPaused(false);setSaveMessage('작업본을 불러왔습니다. 자동저장합니다.');
    }catch(e:any){setError(e?.message||'작업본을 불러오지 못했습니다.');}
    finally{if(importRef.current)importRef.current.value='';}
  };
  const articleVisuals=[
    ...(photo?[{key:'photo',src:photo,title:'기사 사진'}]:[]),
    ...myCharts.map(chart=>({key:chart.id,src:chart.imageData,title:chart.title}))
  ];
  const updateImagePosition=async(position:ArticleImagePosition,
    rewrite?:{body:string;allPositions:ArticleImagePosition[]})=>{
    if(!ctx||imagePositionBusy||reporterLocked||published||publicationRequested||revoked||busy)return;
    const next=rewrite?.allPositions||[...imagePositions.filter(item=>item.key!==position.key),position];
    const keys=articleVisuals.map(item=>item.key);
    setImagePositionBusy(true);setError('');
    try{
      await saveMyImagePositions(ctx,next,rewrite?.body??content,keys);
      setImagePositions(next);
      setSaveMessage('기자 지정 이미지 위치와 배치 방식이 저장되었습니다.');
    }catch(e:any){setError('이미지 위치 저장 실패: '+(e?.message||'다시 시도해 주세요.'));}
    finally{setImagePositionBusy(false);}
  };
  const uploadPhoto=async(file:File|null)=>{
    if(!ctx||!file||photoBusy||reporterLocked||published||publicationRequested||revoked)return;
    setPhotoBusy(true);setError('');
    try{
      const preview=await compressArticlePhoto(file);
      await saveMyArticlePhoto(ctx,preview);
      setPhoto(preview);
      // Newly attached photographs appear at the author's cursor rather than
      // being forced to the end of the article.
      const anchor=cursorParagraphRef.current;
      if(anchor!==null){
        const next=defaultImagePosition('photo',content);
        next.afterParagraph=Math.max(0,Math.min(anchor+1,content.split('\n').length));
        await saveMyImagePositions(ctx,[...imagePositions.filter(p=>p.key!=='photo'),next],
          content,['photo',...myCharts.map(c=>c.id)]);
        setImagePositions(old=>[...old.filter(p=>p.key!=='photo'),next]);
      }
      setSaveMessage('작은 사진 미리보기가 개인 저장 공간에 저장됐습니다.');
    }catch(e:any){setError(e?.message||'사진 저장에 실패했습니다.');}
    finally{setPhotoBusy(false);if(photoInput.current)photoInput.current.value='';}
  };
  const removePhoto=async()=>{
    if(!ctx||photoBusy||reporterLocked||published||publicationRequested||revoked)return;
    if(!window.confirm('이 기사에 첨부한 사진 미리보기를 삭제하시겠습니까?'))return;
    setPhotoBusy(true);setError('');
    try{
      await deleteMyArticlePhoto(ctx);
      setPhoto(null);
      const remaining=imagePositions.filter(item=>item.key!=='photo');
      await saveMyImagePositions(ctx,remaining,content,myCharts.map(chart=>chart.id));
      setImagePositions(remaining);
      setSaveMessage('사진과 해당 이미지의 문단 위치 정보를 삭제했습니다.');
    }catch(e:any){setError(e?.message||'사진 삭제에 실패했습니다.');}
    finally{setPhotoBusy(false);}
  };
  const verifyCode=async()=>{
    if(!ctx||!accessReady||accessBlocked||codeBusy||codeVerified||codeFailures>=5)return;
    if(!ctx.classroom||!schoolConfirmed||!matchesInvitedClass(ctx.classroom,enteredGrade,enteredClass)){
      setCodeError('초대받은 학교·학년·반 정보가 일치하는지 확인해 주세요.');return;
    }
    setCodeBusy(true);setCodeError('');
    try{
      const valid=await confirmStudentNewspaperCode(ctx,enteredCode);
      if(!valid){
        setCodeFailures(previous=>previous+1);
        setCodeError('신문사 코드가 일치하지 않습니다. 선생님께 받은 숫자 4자리를 확인해 주세요.');
        return;
      }
      setCodeVerified(true);setCodeFailures(0);
    }catch(e:any){setCodeError(e?.message||'코드를 확인할 수 없습니다. 연결을 확인해 주세요.');}
    finally{setCodeBusy(false);}
  };
  useEffect(()=>{if(submitted)setHasSubmittedOnce(true);},[submitted]);
  const reporterLocked=submitted&&unlockRequest?.status!=='APPROVED';
  const requestMyRevision=async()=>{
    if(!ctx||unlockBusy||!reporterLocked)return;
    setUnlockBusy(true);setEditorError('');
    try{
      await requestArticleUnlock(ctx,unlockReason);
      setUnlockReason('');
      setEditorNotice('편집장에게 기사 수정 허가를 요청했습니다. 수락되면 기사 작성 화면이 열립니다.');
    }catch(e:any){setEditorError(e?.message||'수정 허가 요청에 실패했습니다.');}
    finally{setUnlockBusy(false);}
  };
  const returnEditorArticle=async():Promise<boolean>=>{
    if(!ctx||!isEditor||editorBusy||busy||published||publicationRequested||revoked)return false;
    setEditorBusy(true);setEditorError('');
    try{
      // Reuse the existing rule-checked request and approval transaction.
      // The editor automatically approves their own revision with no input.
      if(unlockRequest?.status!=='APPROVED'){
        if(unlockRequest?.status!=='PENDING')
          await requestArticleUnlock(ctx,'편집장 본인 기사 수정');
        await approveArticleUnlock(ctx,ctx.uid);
      }
      setWorkspaceMode('REPORTER');
      setEditorNotice('내 기사 수정이 열렸습니다. 수정한 뒤 [기사 다시 제출]을 누르세요.');
      return true;
    }catch(e:any){
      setEditorError('내 기사 수정 전환 실패: '+(e?.message||String(e)));
      return false;
    }finally{setEditorBusy(false);}
  };
  const approveReporter=async(uid:string)=>{
    if(!ctx||!isEditor||unlockBusy)return;
    setUnlockBusy(true);setEditorError('');
    try{
      await approveArticleUnlock(ctx,uid);
      setEditorNotice('수정 요청을 허가했습니다. 해당 기자의 기사 작성 화면이 열립니다.');
    }catch(e:any){setEditorError(e?.message||'수정 허가에 실패했습니다.');}
    finally{setUnlockBusy(false);}
  };
  const save=async(final:boolean)=>{
    if(!ctx||!accessReady||busy||busyRef.current||published||accessBlocked)return;
    if(!deviceOnline||connectionIssue){
      setSaveMessage('서버 연결을 확인할 수 없어 원고를 기기에만 임시 보관합니다. 연결 복원 후 직접 저장해 주세요.');
      return;
    }
    if(reporterLocked)return;
    if(submitted&&!final){
      setSaveMessage('이미 제출한 기사의 수정본은 현재 기기에 저장됩니다. [기사 다시 제출]로 확정해 주세요.');
      return;
    }
    busyRef.current=true;setBusy(true);setError('');
    try{
      const savedRevision=await saveMyPersonalArticle(ctx,{title,subtitle,content,submitted:final,
        inlineMarks:activeInlineMarks(content,inlineMarks),paragraphAlignments:normalizeParagraphAlignments(paragraphAlignments),
        ...(appearanceCustomized?{appearance}:{})},revision);
      revisionRef.current=savedRevision;
      dirtyRef.current=false;recoveryRef.current=false;
      setRevision(savedRevision);
      setSubmitted(final);setDirty(false);setLocalRecovery(null);setRemoteNotice('');setAutoRetryPaused(false);
      clearStudentDraft(localKey);
      if(final){
        try{await resolveMyEditorRevision(ctx);}
        catch{setEditorError('기사는 제출되었지만 편집장 수정 요청의 완료 표시가 반영되지 않았습니다.');}
      }
      if(final)setWorkspaceMode('EDITOR');
            setSaveMessage(final?'기사 제출이 저장되었습니다.':'원고가 개인 저장 공간에 저장되었습니다.');
    }catch(e:any){
      const securityError=appearanceCustomized&&(/permission-denied|missing or insufficient permissions/i.test(e?.code||'')||/permission-denied|missing or insufficient permissions/i.test(e?.message||''));
      setError(securityError?'기사 글꼴 설정을 저장할 권한이 없습니다. 선생님께 개인 Firebase 설정 → 보안 규칙·저장 확인 → 학생 승인 보안 규칙 업데이트·점검을 부탁하세요. 기기에 작업본을 유지합니다.':e?.message||'저장에 실패했습니다.');
      setAutoRetryPaused(true);
      setSaveMessage('자동저장을 중지했습니다. 연결과 원고 충돌을 확인한 뒤 [임시 저장]을 다시 눌러 주세요.');
    }
    finally{busyRef.current=false;setBusy(false);}
  };
  useEffect(()=>{
    if(!ctx||!hydrated||!codeVerified||!accessReady||!deviceOnline||connectionIssue||accessBlocked||published||
      busy||submitted||autoRetryPaused||!dirty||!title.trim()||title.trim().length>200||
      subtitle.trim().length>250||content.length>100000||localRecovery||remoteNotice)return;
    const timer=window.setTimeout(()=>{void save(false);},5000);
    return ()=>window.clearTimeout(timer);
  },[ctx,hydrated,codeVerified,accessReady,accessBlocked,published,busy,dirty,
    title,subtitle,content,revision,localRecovery,remoteNotice,autoRetryPaused,deviceOnline,connectionIssue]);
  return <main className="wp-workspace wp-student min-h-screen p-4 sm:p-8">
    <div className="mx-auto max-w-[1480px] rounded-3xl bg-white shadow-lg border border-stone-200 overflow-hidden">
      <header className="bg-stone-900 text-white p-6 flex items-center gap-3">
        <BookOpen className="w-7 h-7 text-amber-400"/>
        <div className="min-w-0">
          <h1 className="text-xl font-bold">WePress · {codeVerified&&isEditor?'학생 편집장':'학생 기자'}</h1>
          {!codeVerified&&<p className="text-xs text-stone-300 mt-1">신문사에 입장하려면 안내받은 학교·학급과 입장 코드를 확인해 주세요.</p>}
        </div>
        {codeVerified&&ctx&&<div className="relative ml-auto shrink-0">
          <button type="button" aria-expanded={notificationsOpen}
            aria-label={'새 메시지 및 요청 '+unreadCount+'건'}
            onClick={()=>setNotificationsOpen(x=>!x)}
            title="새 설문 및 요청 확인"
            className="relative rounded-xl border border-slate-600 p-2.5 hover:bg-slate-800">
            <Bell className="w-5 h-5 text-amber-300"/>
            {unreadCount>0&&<span className="absolute -right-2 -top-2 min-w-5 h-5 rounded-full bg-rose-600 px-1 text-xs font-extrabold text-white flex items-center justify-center">{unreadCount>99?'99+':unreadCount}</span>}
          </button>
          {notificationsOpen&&<div role="region" aria-label="새 메시지 및 요청"
            className="absolute right-0 top-12 z-50 w-[min(80vw,330px)] rounded-xl border border-slate-200 bg-white p-3 shadow-xl text-slate-900 space-y-2">
            <p className="text-sm font-extrabold">새 메시지 및 요청</p>
            {pendingSurveys>0&&<button type="button" onClick={()=>{
              setWorkspaceMode('REPORTER');setNotificationsOpen(false);
              window.setTimeout(()=>document.getElementById('wepress-survey-inbox')?.scrollIntoView({behavior:'smooth',block:'start'}),0);
            }} className="block w-full rounded-lg bg-indigo-50 p-2 text-left text-xs text-indigo-900">미응답 설문 {pendingSurveys}건 · 응답하기</button>}
            {editorRevision?.status==='OPEN'&&<button type="button" onClick={()=>{
              setWorkspaceMode('REPORTER');setNotificationsOpen(false);
              window.setTimeout(()=>document.getElementById('wepress-editor-revision')?.scrollIntoView({behavior:'smooth',block:'start'}),0);
            }} className="block w-full rounded-lg bg-amber-50 p-2 text-left text-xs text-amber-900">편집장 수정 요청 1건</button>}
            {isEditor&&pendingUnlocks.filter(x=>x.status==='PENDING').length>0&&<button type="button" onClick={()=>{
              setWorkspaceMode('EDITOR');setNotificationsOpen(false);
              window.setTimeout(()=>document.getElementById('wepress-revision-approvals')?.scrollIntoView({behavior:'smooth',block:'start'}),0);
            }} className="block w-full rounded-lg bg-indigo-50 p-2 text-left text-xs text-indigo-900">기자 수정 허가 요청 {pendingUnlocks.filter(x=>x.status==='PENDING').length}건</button>}
            {transferRequest?.status==='PENDING'&&transferRequest.toUid===ctx.uid&&
              <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">편집장 권한 양도 요청 1건 · 확인 창에서 응답</p>}
            {unreadCount===0&&<p className="text-xs text-slate-500">새 요청이 없습니다.</p>}
          </div>}
        </div>}
      </header>
      <div className="p-6 space-y-4">
        {loading && <p role="status" className="text-slate-600">초대 확인 및 자료 불러오는 중…</p>}
        {error && <p role="alert" className="rounded-lg bg-rose-50 text-rose-800 p-3 text-sm">{error}</p>}
        <ClassroomConnectivityBanner label="학생 신문사 연결" issue={connectionIssue}
          onRetry={()=>setConnectionEpoch(value=>value+1)} busy={loading}/>
        {!deviceOnline&&dirty&&<p role="status" className="rounded-lg bg-amber-50 border border-amber-200 p-2 text-xs text-amber-900">
          인터넷이 끊겨도 원고는 이 기기에 임시 저장됩니다. 서버 제출은 연결 복구 후 다시 눌러 주세요.
        </p>}
        {ctx && accessReady && !codeVerified && !accessBlocked && <form className="rounded-xl border-2 border-indigo-200 bg-indigo-50 p-5 space-y-3"
          onSubmit={e=>{e.preventDefault();void verifyCode();}}>
          <h2 className="text-base font-extrabold text-indigo-950">학교·학급 및 신문사 코드 확인</h2>
          <p className="text-xs text-indigo-800">학생 개인 초대 확인이 완료됐습니다. 선생님이 안내한 학교·학년·반과 신문사 코드를 확인해 주세요. 코드만으로 다른 신문사에 입장할 수는 없습니다.</p>
          {ctx.classroom?<div className="space-y-2 rounded-lg bg-white border border-indigo-200 p-3">
            <p className="text-xs font-bold text-indigo-950">초대된 학교: {ctx.classroom.schoolName||ctx.classroom.schoolId} · {ctx.classroom.year}학년도</p>
            <label className="flex gap-2 items-center text-xs text-slate-800"><input type="checkbox" checked={schoolConfirmed} onChange={e=>setSchoolConfirmed(e.target.checked)}/> 위 학교가 내가 속한 학교입니다.</label>
            <div className="flex gap-3">
              <label className="text-xs font-bold text-slate-700">학년
                <select value={enteredGrade} onChange={e=>setEnteredGrade(e.target.value)} className="block mt-1 rounded border p-2 bg-white">
                  <option value="">학년 선택</option>{[1,2,3,4,5,6].map(n=><option key={n} value={n}>{n}학년</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-slate-700">반
                <select value={enteredClass} onChange={e=>setEnteredClass(e.target.value)} className="block mt-1 rounded border p-2 bg-white">
                  <option value="">반 선택</option>{Array.from({length:99},(_,n)=>n+1).map(n=><option key={n} value={n}>{n}반</option>)}
                </select>
              </label>
            </div>
          </div>:<p role="alert" className="text-xs text-amber-900">이전 시험 신문사는 학급 정보가 없어 새 입장 방식을 사용할 수 없습니다. 선생님께 새 신문사 초대를 요청하세요.</p>}
          <label className="block text-sm font-bold text-slate-800">신문사 코드 (4자리)
            <input inputMode="numeric" autoComplete="off" pattern="[0-9]{4}"
              maxLength={4} value={enteredCode} disabled={codeBusy||codeFailures>=5}
              onChange={e=>setEnteredCode(e.target.value.replace(/[^0-9]/g,'').slice(0,4))}
              className="mt-1 block w-full max-w-44 rounded-lg border border-indigo-300 bg-white px-4 py-3 text-xl font-mono tracking-widest"
              placeholder="0000"/>
          </label>
          <button type="submit" disabled={codeBusy||enteredCode.length!==4||codeFailures>=5||!ctx.classroom||!schoolConfirmed||!matchesInvitedClass(ctx.classroom,enteredGrade,enteredClass)}
            className="rounded-lg bg-indigo-900 px-4 py-2 text-white text-sm font-bold disabled:opacity-40">
            {codeBusy?'확인 중…':'신문사 입장'}
          </button>
          {codeError&&<p role="alert" className="text-sm text-red-800">{codeError}</p>}
          {codeFailures>=5&&<p className="text-xs text-amber-900">확인 횟수를 초과했습니다. 화면을 새로고침하거나 선생님께 코드를 다시 확인해 주세요.</p>}
        </form>}
        {ctx && accessBlocked && <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-bold text-amber-900">교사가 이 계정의 접속 권한을 종료했거나 이용 기한이 만료되었습니다. 다시 입장하려면 선생님께 문의해 주세요.</p>}
        {ctx && accessReady && codeVerified && !accessBlocked && <>
          <p className="text-xs flex items-center gap-2 text-emerald-700 font-bold">
            <CheckCircle2 className="w-4 h-4"/> 신문사 코드 및 초대 확인 완료
          </p>
          {(published||revoked)&&<p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 font-bold">
            {revoked?'교사가 이 계정의 접속 권한을 종료했거나 이용 기한이 만료되었습니다.':'신문이 최종 발간되어 기사 수정이 종료되었습니다.'}
          </p>}
          {teacherFeedback&&<div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-1">
            <p className="font-extrabold text-sm text-amber-950">선생님의 원고 피드백</p>
            <p className="text-sm text-amber-900 whitespace-pre-wrap break-words">{teacherFeedback}</p>
            {!submitted&&!published&&!revoked&&<p className="text-xs text-amber-800">원고를 수정한 뒤 다시 [기사 제출]을 누르세요.</p>}
          </div>}
          {localRecovery&&!published&&!revoked&&<div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 space-y-2">
            <p className="text-xs font-semibold text-indigo-950">이 기기에 저장된 미완료 작업본이 있습니다.</p>
            <div className="flex gap-2"><button type="button" onClick={()=>{
              setTitle(localRecovery.title||'');setSubtitle(localRecovery.subtitle||'');setContent(localRecovery.content||'');
              setAppearance(normalizeArticleAppearance(localRecovery.appearance));setAppearanceCustomized(!!localRecovery.appearance);
              setInlineMarks(activeInlineMarks(localRecovery.content||'',localRecovery.inlineMarks));
              setParagraphAlignments(normalizeParagraphAlignments(localRecovery.paragraphAlignments));
              dirtyRef.current=true;recoveryRef.current=false;
              setDirty(true);setSubmitted(false);setLocalRecovery(null);
            }} className="rounded-lg bg-indigo-900 text-white px-3 py-2 text-xs">기기 작업본 복원</button>
            <button type="button" onClick={()=>{setLocalRecovery(null);clearStudentDraft(localKey);}}
              className="rounded-lg border px-3 py-2 text-xs">사용하지 않기</button></div>
          </div>}
          <div className="flex flex-wrap gap-2 rounded-xl bg-indigo-50 border border-indigo-200 p-2" role="group" aria-label="기사 작성과 편집 작업 화면 전환">
            <button type="button" onClick={()=>{if(isEditor&&reporterLocked){void editorReturnRef.current?.();}else if(!reporterLocked)setWorkspaceMode('REPORTER');}}
              disabled={(reporterLocked&&!isEditor)||editorBusy}
              title={reporterLocked?(isEditor?'지면을 저장하고 내 기사 수정으로 돌아가기':'제출한 기사는 편집장의 수정 허가 후 다시 열립니다.'):'내 기사 작성'}
              aria-pressed={workspaceMode==='REPORTER'}
              className={'rounded-lg px-4 py-2 text-sm font-extrabold '+(reporterLocked&&!isEditor?'bg-slate-200 text-slate-500 cursor-not-allowed':workspaceMode==='REPORTER'?'bg-indigo-900 text-white':'bg-white text-indigo-900')}>
              <BookOpen className="w-4 h-4 inline mr-1"/> 내 기사 작성
            </button>
            <button type="button" onClick={()=>setWorkspaceMode('EDITOR')}
              aria-pressed={workspaceMode==='EDITOR'}
              className={'rounded-lg px-4 py-2 text-sm font-extrabold '+(workspaceMode==='EDITOR'?'bg-indigo-900 text-white':'bg-white text-indigo-900')}>
              {isEditor?'신문사 편집장':'편집 작업 확인'} {isEditor?'· 내가 편집장':''}
            </button>
          </div>
          <div style={{display:workspaceMode==='REPORTER'?'grid':'none'}}
            className="grid-cols-1 md:grid-cols-[minmax(250px,31%)_minmax(0,1fr)] xl:grid-cols-[minmax(290px,350px)_minmax(0,1fr)] gap-4 items-start">
            <aside className="min-w-0 space-y-3" aria-label="기자 도구 패널">
              <div className="sticky top-2 max-h-[88vh] overflow-y-auto rounded-2xl border border-indigo-200 bg-white p-3 sm:p-4 space-y-4">
                <h2 className="font-extrabold text-indigo-950 flex items-center gap-2"><BookOpen className="w-5 h-5"/> 기자 도구</h2>
                <p className="text-xs text-slate-600">사진·설문 결과를 첨부하면 오른쪽 기사 미리보기의 마지막에 자동으로 들어갑니다. 문단 사이로 드래그하거나 잘라내어 붙여넣을 수 있습니다.</p>
          <section className="border-t border-slate-200 pt-4 space-y-2" aria-label="기사 사진">
            <h2 className="text-sm font-extrabold">기사 사진 (작은 미리보기 1장)</h2>
            <p className="text-xs text-slate-600">이미지는 자동으로 작은 JPEG 미리보기로 줄여 저장합니다. 원본 화질·용량 그대로 보관하는 기능은 아닙니다. 사진에 다른 학생의 얼굴이나 개인정보가 있다면 동의를 먼저 확인해 주세요.</p>
            {!!articleVisuals.length&&<div className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50 p-2">
              <p className="text-xs font-semibold text-indigo-950">사진·설문 개체를 오른쪽 본문에 끌어 놓으세요.</p>
              <div className="flex flex-wrap gap-2">
                {articleVisuals.map(item=><div key={item.key} draggable={!reporterLocked&&!published&&!revoked}
                  onDragStart={event=>{
                    event.dataTransfer.setData('application/x-wepress-article-image',item.key);
                    event.dataTransfer.effectAllowed='move';
                  }}
                  className="w-[92px] cursor-grab rounded-md border border-indigo-300 bg-white p-1 shadow-sm"
                  title={item.title+' · 본문으로 끌어 넣기'}>
                  <img src={item.src} draggable={false} alt={item.title} className="h-14 w-full rounded object-contain"/>
                  <span className="block truncate text-[10px] text-indigo-900">{item.title}</span>
                </div>)}
              </div>
            </div>}
            <div className="flex gap-2 flex-wrap">
              <button type="button" disabled={photoBusy||reporterLocked||publicationRequested||published||revoked} onClick={()=>photoInput.current?.click()}
                className="rounded-lg border border-indigo-200 px-3 py-2 text-xs font-bold disabled:opacity-40">
                {photoBusy?'사진 처리 중…':photo?'사진 교체':'사진 추가'}
              </button>
              {photo&&<button type="button" disabled={photoBusy||reporterLocked||publicationRequested||published||revoked} onClick={()=>void removePhoto()}
                className="rounded-lg border border-rose-200 px-3 py-2 text-xs text-rose-800 disabled:opacity-40">사진 삭제</button>}
              <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp"
                className="hidden" onChange={e=>void uploadPhoto(e.target.files?.[0]||null)}/>
            </div>
          </section>

          {(ctx.classroom
            ? <StudentClassSurveys ctx={ctx} onPendingChange={handlePendingSurveys} disabled={busy||published||publicationRequested||revoked}
                onChartReady={async(survey,question,image)=>{
                  if(reporterLocked)throw Error('제출한 기사에 결과 이미지를 첨부하려면 편집장 수정 허가가 필요합니다.');
                  await saveMyArticleChart(ctx,survey.title+' · '+question.text,image);
                  setMyCharts(await listMyArticleCharts(ctx));
                }}/>
            : <InvitedStudentSurveys ctx={ctx} disabled={busy||published||publicationRequested||revoked}/> )}


                <section className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 space-y-3" aria-label="기사 저장 및 제출 도구">
                  <h3 className="text-sm font-extrabold text-indigo-950">기사 저장 · 제출</h3>
          <div className="flex flex-wrap gap-2 items-center">
            <button type="button" disabled={busy||reporterLocked||!title.trim()||published||publicationRequested||revoked||!hydrated}
              onClick={()=>save(false)}
              className="inline-flex items-center gap-2 rounded-xl border border-indigo-300 bg-white text-indigo-900 px-5 py-2.5 text-sm font-bold disabled:opacity-40">
              <Save className="w-4 h-4"/> 임시 저장
            </button>
            <button type="button" disabled={busy||reporterLocked||!title.trim()||published||publicationRequested||revoked||!hydrated}
              onClick={()=>save(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-900 text-white px-5 py-2.5 text-sm font-bold disabled:opacity-40">
              <LogIn className="w-4 h-4"/> {hasSubmittedOnce?'기사 다시 제출':'기사 제출'}
            </button>
            {submitted&&<span className="text-xs font-bold text-emerald-700">기사 제출 기록 있음</span>}
          </div>
          <div className="rounded-lg bg-slate-50 p-3 space-y-2">
            <p role="status" className={'wp-status '+(dirty||autoRetryPaused?'wp-warning':'')}>{busy?'처리 중…':saveMessage||'기사를 쓰면 기기에 즉시 백업하고, 입력을 멈춘 뒤 5초 후 개인 Firestore에 자동저장합니다. 기사 제출은 별도 버튼으로 확정합니다.'}</p>
            {remoteNotice&&<p role="alert" className="text-xs font-semibold text-amber-900">{remoteNotice}</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={restoreLatest}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs flex items-center gap-1 disabled:opacity-40">
                <RefreshCcw className="w-4 h-4"/> 서버 최신 원고
              </button>
              <button type="button" onClick={exportDraft}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs flex items-center gap-1">
                <Download className="w-4 h-4"/> 작업본 다운로드
              </button>
              <button type="button" disabled={busy||reporterLocked||published||publicationRequested||revoked} onClick={()=>importRef.current?.click()}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs flex items-center gap-1 disabled:opacity-40">
                <Upload className="w-4 h-4"/> 작업본 불러오기
              </button>
              <input ref={importRef} type="file" accept=".json,application/json" className="hidden"
                onChange={e=>void importDraft(e.target.files?.[0]||null)}/>
            </div>
          </div>


                </section>
                <p className="text-[11px] text-slate-500">첨부한 사진·설문 개체를 오른쪽 본문의 문단으로 드래그하세요. 모서리 손잡이로 크기를 조절할 수 있습니다.</p>
              </div>
            </aside>
            <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3" aria-label="내 기사 작성 및 미리보기">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-indigo-950">내 기사 작성</h2>
                {reporterLocked&&<span className="text-xs text-amber-700 font-bold">제출 완료 · 편집장 허가 전까지 수정 잠금</span>}
                {unlockRequest?.status==='APPROVED'&&<span className="text-xs text-emerald-800 font-bold">편집장 수정 허가 완료 · 수정 후 다시 제출하세요.</span>}
                {!reporterLocked&&hasSubmittedOnce&&<span className="text-xs text-emerald-700 font-bold">수정 허가됨 · 다시 제출 가능</span>}
              </div>
          <label className="block text-sm font-bold text-slate-800">기사 제목
            <input value={title} disabled={published||publicationRequested||reporterLocked||revoked||busy} onChange={e=>{setTitle(e.target.value);markDirty();}} maxLength={200}
              className="mt-1 block w-full rounded-xl border border-slate-300 p-3 text-base" placeholder="기사 제목을 입력하세요"/>
          </label>
          <label className="block text-sm font-bold text-slate-800">부제목 (선택)
            <input value={subtitle} disabled={published||publicationRequested||reporterLocked||revoked||busy} onChange={e=>{setSubtitle(e.target.value);markDirty();}}
              maxLength={250} className="mt-1 block w-full rounded-xl border border-slate-300 p-3 text-sm"
              placeholder="기사를 짧게 소개하는 부제목"/>
          </label>
          {editorRevision?.status==='OPEN'&&<div id="wepress-editor-revision" role="alert"
            className="rounded-xl border border-amber-400 bg-amber-50 p-4 space-y-1">
            <h3 className="font-bold text-amber-900 text-sm">편집장이 보낸 수정 요청</h3>
            <p className="whitespace-pre-wrap text-xs text-amber-950">{editorRevision.message}</p>
            <p className="text-xs text-stone-700">원고를 수정하거나 이미지 위치를 조정하고 기사를 다시 제출하면 요청이 완료로 표시됩니다.</p>
          </div>}
          <section aria-label="기사 글꼴과 문단 모양" className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 space-y-2">
            <h3 className="text-sm font-bold text-indigo-950">선택한 글자·문단 서식</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <label className="text-xs font-bold text-indigo-900">글꼴
                <select defaultValue={appearance.fontFamily} disabled={reporterLocked||busy||published||revoked}
                  onChange={e=>scopedAppearance({fontFamily:e.target.value as ArticleAppearance['fontFamily']})}
                  className="mt-1 block w-full rounded-lg border border-indigo-200 bg-white p-2">
                  {articleFonts.map(f=><option key={f} value={f}>{f==='serif'?'명조체':f==='sans-serif'?'고딕체':'고정폭'}</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-indigo-900">글자 크기
                <select defaultValue={appearance.fontSizePct} disabled={reporterLocked||busy||published||revoked}
                  onChange={e=>scopedAppearance({fontSizePct:Number(e.target.value) as ArticleAppearance['fontSizePct']})}
                  className="mt-1 block w-full rounded-lg border border-indigo-200 bg-white p-2">
                  {articleSizes.map(size=><option key={size} value={size}>{size}%</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-indigo-900">글자 색
                <select defaultValue={appearance.color} disabled={reporterLocked||busy||published||revoked}
                  onChange={e=>scopedAppearance({color:e.target.value as ArticleAppearance['color']})}
                  className="mt-1 block w-full rounded-lg border border-indigo-200 bg-white p-2">
                  {articleColors.map((color,i)=><option key={color} value={color}>{['검정','회색','파랑','진빨강','초록'][i]}</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-indigo-900">문단 정렬
                <select defaultValue={appearance.textAlign} disabled={reporterLocked||busy||published||revoked}
                  onChange={e=>scopedAppearance({textAlign:e.target.value as ArticleAppearance['textAlign']})}
                  className="mt-1 block w-full rounded-lg border border-indigo-200 bg-white p-2">
                  {articleAlignments.map(align=><option key={align} value={align}>
                    {align==='left'?'왼쪽':align==='center'?'가운데':align==='right'?'오른쪽':'양쪽 균등'}</option>)}
                </select>
              </label>
            </div>
            <p className="text-xs text-indigo-700">글자를 드래그해 선택하면 선택 부분에만 글꼴·크기·색을 적용합니다. 선택하지 않으면 커서가 놓인 문단에 적용합니다. 문단 정렬은 선택된 문단에만 적용됩니다.</p>
          </section>
          <section className="rounded-xl border border-amber-200 bg-[#f5eedb] p-3 sm:p-5 space-y-3 min-w-0" aria-label="기사 본문 직접 편집">
            <div>
              <h3 className="font-bold text-sm text-stone-900">기사 본문 · 실제 지면에서 바로 작성</h3>
              <p className="text-xs text-stone-700 mt-1">본문을 클릭해 작성하고, 왼쪽의 사진·설문 개체를 원하는 문단으로 끌어 놓으세요. 개체의 좌우 위치는 내려놓은 방향에 따라 정해지며 ↘ 손잡이로 크기를 조절합니다.</p>
            </div>
            <div className="bg-white rounded-xl border border-stone-300 p-4 sm:p-6 min-h-[34rem] text-[16px] leading-relaxed shadow-sm"
              style={articleAppearanceStyle(appearance)}>
              <h4 className="font-extrabold mb-1">{title||'기사 제목'}</h4>
              {subtitle.trim()&&<p className="font-semibold mb-4 whitespace-pre-wrap">{subtitle}</p>}
              <ArticleVisualBody body={content} visuals={articleVisuals}
                inlineMarks={inlineMarks} paragraphAlignments={paragraphAlignments}
                onTextSelection={captureTextSelection}
                simpleEditingControls
                positions={mapPositions(imagePositions)}
                editable={!published&&!publicationRequested&&!reporterLocked&&!revoked&&!busy&&!imagePositionBusy}
                onBodyChange={updateBody}
                onCaretParagraph={index=>{cursorParagraphRef.current=index;}}
                onPositionChange={(position,rewrite)=>void updateImagePosition(position,rewrite)}/>
            </div>
            {!!articleVisuals.length&&<div className="flex flex-wrap gap-2">
              {articleVisuals.map(item=><button key={item.key} type="button"
                disabled={reporterLocked||published||publicationRequested||imagePositionBusy}
                onClick={()=>void positionImageAtCursor(item.key)}
                className="rounded-lg border border-indigo-300 bg-white px-3 py-2 text-xs font-bold text-indigo-900 disabled:opacity-40">
                {item.title} · 선택 문단에 배치
              </button>)}
            </div>}
          </section>
            </section>
          </div>
          <div style={{display:workspaceMode==='EDITOR'?'block':'none'}}>
            <section className="min-w-0 space-y-4" aria-label="편집장 화면">
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3">
                <p className="text-sm font-bold text-indigo-950">신문사 편집 및 관리</p>
                <p className="text-xs text-indigo-700 mt-1">{isEditor
                  ?'편집 내용을 저장하고 내 기사 작성으로 바로 돌아갈 수 있습니다. 원고를 고친 뒤 다시 제출하면 편집장 화면으로 돌아옵니다.'
                  :'편집장이 저장 및 공유한 지면을 이곳에서 확인합니다. 제출한 기사는 수정 허가를 받은 뒤에만 다시 작성할 수 있습니다.'}</p>
              </div>
          {!revoked&&<section className="mt-5 rounded-xl border border-indigo-200 bg-white p-4 space-y-3">
            <h2 className="font-extrabold text-indigo-950">우리 신문사 편집장</h2>
            {assignment?<p className="text-xs text-slate-600">{isEditor?'현재 내가 편집장입니다.':'현재 다른 친구가 편집장을 맡고 있습니다.'}</p>:
              <p className="text-xs text-slate-600">기사를 제출한 학생 중 희망자가 편집장을 맡을 수 있습니다. 모둠 친구들과 상의한 뒤 신청해 주세요.</p>}
            {!assignment&&submitted&&!published&&
              <button type="button" disabled={editorBusy||busy} onClick={()=>void nominate()}
                className="rounded-lg bg-indigo-900 px-3 py-2 text-white text-xs font-bold disabled:opacity-40">
                내가 편집장 맡기
              </button>}
            {!assignment&&!submitted&&<p className="text-xs text-amber-800">기사를 먼저 제출한 뒤 편집장을 맡을 수 있습니다.</p>}
            {isEditor&&!published&&<details className="wp-disclosure space-y-2">
              <summary>다른 학생에게 편집장 권한 넘기기</summary>
              <p className="text-[11px] text-slate-500">같은 신문사에서 기사를 제출한 친구를 선택하세요. 친구가 수락해야 권한이 넘어갑니다.</p>
              {editing&&<p className="text-xs font-semibold text-amber-800">현재 편집 중입니다. 지면을 먼저 저장 및 공유한 뒤 권한을 넘겨 주세요.</p>}
              {transferRequest?.status==='PENDING'&&transferRequest.fromUid===ctx.uid&&
                <p role="status" className="bg-amber-50 p-2 rounded text-xs text-amber-900">
                  {transferRequest.toName} 학생의 응답을 기다리는 중입니다.
                </p>}
              <div className="flex flex-wrap gap-2">
                {classmates.filter(item=>item.uid!==ctx.uid && item.paperId===ctx.paperId &&
                  item.status==='APPROVED'&&item.name)
                  .sort((a,b)=>a.name.localeCompare(b.name,'ko'))
                  .map(item=><button type="button" key={item.uid}
                    disabled={editorBusy||editing||publicationRequested||transferRequest?.status==='PENDING'}
                    onClick={()=>setTransferChoice({uid:item.uid,name:item.name})}
                    className="border border-indigo-200 bg-indigo-50 text-indigo-900 rounded-lg px-3 py-2 text-sm font-bold disabled:opacity-40">
                    {item.name}
                  </button>)}
              </div>
              {!classmates.some(item=>item.uid!==ctx.uid&&item.paperId===ctx.paperId&&
                item.status==='APPROVED'&&item.name)&&
                <p className="text-xs text-slate-500">현재 같은 신문사에 승인된 다른 학생이 없습니다.</p>}
            </details>}
            {transferChoice&&isEditor&&!published&&<div role="dialog" aria-modal="true"
              aria-label="편집장 권한 넘기기 확인"
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
              <div className="w-full max-w-md rounded-2xl border-2 border-indigo-300 bg-white p-5 shadow-2xl space-y-3">
              <p className="font-bold text-sm">{transferChoice.name} 학생에게 편집장 권한을 넘기겠습니까?</p>
              <p className="text-xs">상대방이 수락하기 전까지 현재 편집장 권한은 유지됩니다.</p>
              <div className="flex gap-2">
                <button type="button" disabled={editorBusy} onClick={()=>void handover()}
                  className="rounded-lg bg-indigo-900 text-white px-4 py-2 text-sm">확인</button>
                <button type="button" onClick={()=>setTransferChoice(null)}
                  className="rounded-lg bg-white border px-4 py-2 text-sm">취소</button>
              </div>
              </div>
            </div>}
            {transferRequest?.status==='PENDING'&&transferRequest.toUid===ctx.uid&&
              !published&&!revoked&&<div role="dialog" aria-modal="true"
                aria-label="편집장 권한 요청"
                className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
                <div className="w-full max-w-md rounded-2xl border-2 border-amber-400 bg-white p-5 shadow-2xl space-y-3">
                <p className="font-bold text-sm">{transferRequest.fromName} 학생이 편집장 권한을 넘기려고 합니다.</p>
                <p className="text-xs">편집장 권한을 받으시겠습니까?</p>
                <div className="flex gap-2">
                  <button type="button" disabled={editorBusy} onClick={()=>void answerTransfer(true)}
                    className="rounded-lg bg-indigo-900 text-white px-4 py-2 text-sm disabled:opacity-40">확인 · 수락</button>
                  <button type="button" disabled={editorBusy} onClick={()=>void answerTransfer(false)}
                    className="rounded-lg bg-white border px-4 py-2 text-sm disabled:opacity-40">거절</button>
                </div>
                </div>
              </div>}
            {editing&&<p role="status" className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900 font-bold">
              편집장이 신문을 편집 중입니다. 마지막으로 저장된 신문을 보여드립니다.
            </p>}
            {editorNotice&&<p role="status" className="text-xs text-emerald-900">{editorNotice}</p>}
            {editorError&&<p role="alert" className="text-xs text-red-800">{editorError}</p>}
          </section>}
          {editorRevision?.status==='OPEN'&&reporterLocked&&!isEditor&&
            <div role="alert" className="rounded-xl border border-amber-400 bg-amber-50 p-3 space-y-1">
              <p className="text-xs font-bold text-amber-950">편집장이 요청한 기사 수정 사항</p>
              <p className="text-xs whitespace-pre-wrap text-amber-900">{editorRevision.message}</p>
              <p className="text-xs text-amber-900">수정 허가를 요청하고 승인을 받으면 기사 작성 화면이 다시 열립니다.</p>
            </div>}
          {ctx&&submitted&&!isEditor&&!published&&!publicationRequested&&!revoked&&
            <section className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3">
              <h3 className="font-extrabold text-sm text-amber-950">내 기사 수정 허가 요청</h3>
              {unlockRequest?.status==='PENDING'&&<p role="status" className="text-xs text-amber-900">편집장의 허가를 기다리고 있습니다.</p>}
              {unlockRequest?.status==='APPROVED'&&<p role="status" className="text-xs text-emerald-800">수정이 허가되었습니다. ‘내 기사 작성’ 탭에서 수정하고 다시 제출하세요.</p>}
              {reporterLocked&&unlockRequest?.status!=='PENDING'&&<div className="space-y-2">
                <textarea value={unlockReason} rows={2} maxLength={500}
                  onChange={e=>setUnlockReason(e.target.value)}
                  placeholder="수정이 필요한 부분과 이유를 편집장에게 알려주세요."
                  className="w-full rounded-lg border p-2 text-xs"/>
                <button type="button" disabled={unlockBusy||!unlockReason.trim()}
                  onClick={()=>void requestMyRevision()}
                  className="rounded-lg bg-amber-800 px-4 py-2 text-xs font-bold text-white disabled:opacity-40">편집장에게 수정 허가 요청</button>
              </div>}
            </section>}
          {ctx&&isEditor&&!published&&!publicationRequested&&!revoked&&
            <section className="rounded-xl border border-indigo-200 bg-white p-4 space-y-3">
              <h3 id="wepress-revision-approvals" className="font-extrabold text-sm text-indigo-950">기자 기사 수정 허가</h3>
              {pendingUnlocks.filter(item=>item.status==='PENDING').length===0&&
                <p className="text-xs text-slate-500">수정 허가를 요청한 기자가 없습니다.</p>}
              {pendingUnlocks.filter(item=>item.status==='PENDING').map(item=>{
                const student=classmates.find(c=>c.uid===item.reporterUid);
                return <div key={item.reporterUid} className="rounded-lg border bg-indigo-50 p-3 space-y-2">
                  <p className="text-sm font-bold">{student?.name||'기자'} · 기사 수정 요청</p>
                  <p className="whitespace-pre-wrap text-xs text-slate-700">{item.message}</p>
                  <button type="button" disabled={unlockBusy}
                    onClick={()=>void approveReporter(item.reporterUid)}
                    className="rounded-lg bg-indigo-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">수정 허가</button>
                </div>;
              })}
              {submitted&&reporterLocked&&<p className="border-t pt-3 text-xs text-slate-600">
                편집장 본인은 별도 수정 요청 없이 지면 저장 후 [저장하고 내 기사 수정]으로 돌아갈 수 있습니다.
              </p>}
            </section>}
          {ctx&&reporterLocked&&!revoked&&<div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-xs text-slate-600 mb-2">기사 작성은 잠겨 있어도 모둠 친구의 설문에는 응답할 수 있습니다.</p>
            {ctx.classroom
              ? <StudentClassSurveys ctx={ctx} disabled={busy||published||publicationRequested||revoked}/>
              : <InvitedStudentSurveys ctx={ctx} disabled={busy||published||publicationRequested||revoked}/>}
          </div>}
          {!revoked&&<InvitedStudentSharedPreview preview={sharingView} charts={allCharts} photos={allPhotos} imagePositions={allImagePositions} published={published}/>}
          {ctx&&isEditor&&submitted&&!revoked&&
            <InvitedStudentEditor ctx={ctx} preview={sharedPreview} committed={committedView} charts={allCharts} photos={allPhotos} imagePositions={allImagePositions} publicationRequested={publicationRequested}
              disabled={busy||editorBusy||published||publicationRequested||revoked||!deviceOnline||!!connectionIssue}
              onReturnToArticle={returnEditorArticle} onRegisterReturn={registerEditorReturn}/>}

            </section>
          </div>
          <p className="text-xs text-slate-500">기사 제출 후에는 작성 화면이 잠기고 편집 작업 확인 화면으로 이동합니다. 편집장 허가를 받으면 기자 화면이 다시 열리며, 수정 후 재제출하면 다시 잠깁니다. 편집장의 저장 및 공유 지면은 같은 신문사 학생들에게 표시됩니다.</p>

        </>}
      </div>
    </div>
  </main>;
}

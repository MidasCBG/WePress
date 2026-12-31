import FloatingTools from './FloatingTools';
import {APP_VERSION} from './version';
import {MediaOptions} from './MediaFrame';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import { BookOpen, Download, LogIn, RefreshCcw, Save, Upload } from 'lucide-react';
import {NewsroomProgress} from './NewsroomProgress';
import {collection,doc,onSnapshot,query,where,documentId} from 'firebase/firestore';
import {mediaSubscriptions} from './lib/newsroomMedia';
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
import {electSelfAsEditor,editingIsActive,readEditorView,normalizeSharedView,type EditorAssignment,type EditorCommittedDesign} from './lib/personalEditorWorkspace';
import type {SharedPreview} from './lib/personalSharedPreview';
import {compressArticlePhoto,getMyArticlePhoto} from './lib/personalPhotos';
import {changeAttachment,SECOND_PHOTO,surveyImage,listMyArticleCharts,type ArticleChart} from './lib/personalArticleCharts';
import type {ArticleImagePosition} from './lib/articleImagePositions';
import {loadMyImagePositions,saveMyImagePositions,mapPositions,
  defaultImagePosition} from './lib/articleImagePositions';
import ArticleVisualBody from './ArticleVisualBody';
import {defaultArticleAppearance,normalizeArticleAppearance,sectionStyle,rebaseText,type ArticleAppearance} from './lib/articleAppearance';
import {bodySelection,startSelection,StoryFormatting,styledText} from './StoryFormatting';
import {defaultDesign} from './lib/personalDesign';
import {editorialArticle} from './lib/personalEditorial';
import {type SharedArticle} from './lib/personalSharedPreview';
import ClassroomConnectivityBanner from './ClassroomConnectivityBanner';
import {watchMyEditorRevision,resolveMyEditorRevision,type EditorRevisionRequest} from './lib/editorRevisionRequests';
import {watchMyArticleUnlock,watchArticleUnlockRequests,requestArticleUnlock,approveArticleUnlock,type ArticleUnlockRequest} from './lib/articleUnlockRequests';

export default function InvitedStudentNewspaper({encoded,classroomSession}:{encoded?:string;classroomSession?:StudentPersonalContext}){
  const [ctx,setCtx]=useState<StudentPersonalContext|null>(null);
  const [title,setTitle]=useState('');
  const [subtitle,setSubtitle]=useState('');
  const [appearance,setAppearance]=useState<ArticleAppearance>({...defaultArticleAppearance});
  const [appearanceCustomized,setAppearanceCustomized]=useState(false);
  const [content,setContent]=useState('');
  const [selection,select]=useState(startSelection);
  const [focusKey,pickMedia]=useState<string|null>(null);
  const attachments=useRef<HTMLDetailsElement>(null);
  useEffect(()=>{
    const close=(e:Event)=>{
      const panel=attachments.current;
      if(panel?.open&&!panel.contains(e.target as Node))panel.open=false;
    };
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&attachments.current)attachments.current.open=false;};
    document.addEventListener('pointerdown',close);
    document.addEventListener('focusin',close);
    document.addEventListener('keydown',escape);
    return ()=>{
      document.removeEventListener('pointerdown',close);
      document.removeEventListener('focusin',close);
      document.removeEventListener('keydown',escape);
    };
  },[]);
  const inputSelection=(part:'title'|'subtitle',el:HTMLInputElement)=>{pickMedia(null);select({part,start:el.selectionStart||0,end:el.selectionEnd||0});};
  const selectBody=()=>{const s=bodySelection(content);if(s)select(s);};
  const updateText=(part:'title'|'subtitle'|'content',value:string)=>{
    setAppearance(style=>rebaseText(style,part,{title,subtitle,content}[part],value));
    ({title:setTitle,subtitle:setSubtitle,content:setContent})[part](value);markDirty();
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
  const [pendingPublication,setPublicationRequested]=useState(false);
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
  const [groupAccess,setGroupAccess]=useState(false);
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
    await updateImagePosition({...previous,line:0,afterParagraph:Math.max(0,Math.min(anchor+1,content.split('\n').length))});
  };
  const [imagePositionBusy,setImagePositionBusy]=useState(false);
  const [editorRevision,setEditorRevision]=useState<EditorRevisionRequest|null>(null);
  const [unlockRequest,setUnlockRequest]=useState<ArticleUnlockRequest|null>(null);
  const [pendingUnlocks,setPendingUnlocks]=useState<ArticleUnlockRequest[]>([]);
  const [unlockReason,setUnlockReason]=useState('');
  const [unlockBusy,setUnlockBusy]=useState(false);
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
  const isEditor=!!ctx&&assignment?.editorUid===ctx.uid;
  const attaching=photoBusy||imagePositionBusy;
  const paperMembers=React.useMemo(()=>classmates.filter(c=>c.paperId===ctx?.paperId),[classmates,ctx?.paperId]);
  const [desk,setDesk]=useState<'layout'|'team'|'survey'>('layout');
  const [final,setFinal]=useState(false);
  const publicationRequested=pendingPublication||final;
  const [live,setLive]=useState<SharedArticle[]|null>(null);
  const [feedRetry,setFeedRetry]=useState(0);
  const [feedError,setFeedError]=useState('');
  const [updates,setUpdates]=useState<string[]>([]);
  const [base,setBase]=useState<SharedPreview|null>(null);
  useEffect(()=>{
    setLive(null);setUpdates([]);setFeedError('');
    if(!ctx||!isEditor||!codeVerified||!accessReady||revoked||published||final)return;
    let active=true;
    let previous=new Map<string,string|null|undefined>();
    const source=query(collection(ctx.db,'teachers',ctx.link.teacherUid,'newspapers',ctx.paperId,'articles'),where('submitted','==',true));
    const unsubscribe=onSnapshot(source,{includeMetadataChanges:true},snap=>{
      if(!active||snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
      const entries=snap.docs.map(d=>{
        const {id,title,subtitle,content,appearance,updatedAtToken}=editorialArticle(d);
        return {id,title,subtitle,content,updatedAtToken,...(appearance?{appearance}:{})};
      });
      const added=entries.filter(a=>a.id!==ctx.uid&&(!previous.has(a.id)||previous.get(a.id)!==a.updatedAtToken)).map(a=>a.id);
      previous=new Map(entries.map(a=>[a.id,a.updatedAtToken]));
      setUpdates(old=>[...new Set([...old,...added])].filter(id=>previous.has(id)));
      setLive(entries.sort((a,b)=>String(b.updatedAtToken).localeCompare(String(a.updatedAtToken),'en',{numeric:true})));
    },e=>{if(active)setFeedError(e.code==='permission-denied'?'제출 기사를 불러올 권한이 없어요. 선생님께 제작실에서 보안 규칙을 확인해 달라고 하세요. 업데이트가 끝나면 잠시 후 다시 연결하세요.':'제출 기사 연결이 끊겼어요. 인터넷을 확인하고 다시 연결해 주세요.');});
    return ()=>{active=false;unsubscribe();};
  },[ctx,isEditor,codeVerified,accessReady,revoked,published,final,connectionEpoch,feedRetry]);
  const livePreview=React.useMemo(()=>base&&live?{...base,articles:live.map(a=>{
    const authorName=paperMembers.find(c=>c.uid===a.id)?.name.replace(/^[1-9]\d?번 /,'')||base.articles.find(b=>b.id===a.id)?.authorName;
    return {...a,...(authorName?{authorName}:{})};
  })}:base,[base,live,paperMembers]);
  const sharingView=React.useMemo(()=>{
    if(!base||final||published)return sharedPreview;
    const saved=committedView?.stories;
    if(!saved&&!sharedPreview)return null;
    try{
      const articles=saved?saved.filter(a=>a&&typeof a.title==='string'&&typeof a.subtitle==='string'&&typeof a.content==='string'&&typeof a.id==='string')
        .map(a=>({id:a.id,title:a.title,subtitle:a.subtitle,content:a.content,authorName:typeof a.authorName==='string'?a.authorName:'',
          updatedAtToken:a.updatedAtToken??null,...(a.appearance?{appearance:normalizeArticleAppearance(a.appearance)}:{})})):base.articles;
      if(committedView?.baseVersion!==base.baseVersion)return sharedPreview;
      return normalizeSharedView({...base,articles},committedView);
    }catch{return sharedPreview;}
  },[base,sharedPreview,committedView,final,published]);
  const panelPreview=isEditor&&!final&&!published?livePreview:sharingView;
  useEffect(()=>{if(published||final||publicationRequested)setWorkspaceMode('EDITOR');},[published,final,publicationRequested]);
  const mediaIds=workspaceMode==='EDITOR'&&accessReady&&codeVerified&&!revoked
    ?JSON.stringify(panelPreview?.articles.map(article=>article.id).sort()||[]):'[]';
  const mediaPool=useRef<ReturnType<typeof mediaSubscriptions>|null>(null);
  const activeIds=useRef('[]');
  const [media,setMedia]=useState({photos:{} as Record<string,string>,charts:{} as Record<string,ArticleChart[]>,
    positions:{} as Record<string,ArticleImagePosition[]>,readyIds:'',failed:false});
  const {photos:allPhotos,charts:allCharts,positions:allImagePositions,readyIds:loadedMedia}=media;
  const mediaWarning=media.failed?'사진이나 설문을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도하세요.':'';
  useEffect(()=>{
    setMedia({photos:{},charts:{},positions:{},readyIds:'',failed:false});
    if(!ctx)return;
    const root=['teachers',ctx.link.teacherUid,'newspapers',ctx.paperId] as const;
    const pool=mediaSubscriptions((path,batch,receive,fail)=>
      onSnapshot(query(collection(ctx.db,...root,path),where(documentId(),'in',batch)),{includeMetadataChanges:true},snap=>{
        if(snap.metadata.fromCache||snap.metadata.hasPendingWrites){receive(null);return;}
        receive(new Map(snap.docs.map(d=>{
          const item=d.data();
          return [d.id,path==='articleImages'?item.dataUrl||'':path==='articleCharts'?(Array.isArray(item.charts)?item.charts:[]):(Array.isArray(item.items)?item.items:[])];
        })));
      },fail),(data,ready,failed)=>setMedia({...data,readyIds:ready?activeIds.current:'',failed}));
    mediaPool.current=pool;
    return ()=>{pool.close();mediaPool.current=null;};
  },[ctx,connectionEpoch]);
  useEffect(()=>{
    activeIds.current=mediaIds;
    mediaPool.current?.update(JSON.parse(mediaIds),published);
  },[ctx,mediaIds,published,connectionEpoch]);
  useEffect(()=>{
    if(!ctx||!accessReady||final||published||revoked)return;
    return watchMyEditorRevision(ctx,setEditorRevision,
      e=>setEditorError('편집장 수정 요청 동기화 실패: '+e.message));
  },[ctx?.uid,ctx?.paperId,ctx?.link.teacherUid,accessReady,final,published,revoked]);
  useEffect(()=>{
    if(!ctx?.classroom||!isEditor||!accessReady||final||published||revoked||!codeVerified){setClassmates([]);return;}
    const folderId=classSurveyFolder(ctx);
    return onSnapshot(collection(ctx.db,'teachers',ctx.link.teacherUid,'classLobbies',folderId,'students'),
      snap=>setClassmates(snap.docs.map(entry=>({
        uid:entry.id,name:String(entry.data().name||'').trim(),
        paperId:String(entry.data().assignedNewspaperId||''),
        status:String(entry.data().status||'')
      }))),error=>setEditorError('신문사 친구 목록을 불러오지 못했습니다: '+error.message));
  },[ctx,isEditor,accessReady,final,published,revoked,codeVerified]);
  useEffect(()=>{
    if(!ctx||!accessReady||final||published||revoked)return;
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
  },[ctx?.uid,ctx?.paperId,ctx?.link.teacherUid,accessReady,final,published,revoked]);
  useEffect(()=>{
    if(!ctx||!accessReady||final||published||revoked)return;
    return watchMyArticleUnlock(ctx,setUnlockRequest,
      e=>setEditorError('기사 수정 허가 상태 동기화 실패: '+e.message));
  },[ctx?.uid,ctx?.paperId,ctx?.link.teacherUid,accessReady,final,published,revoked]);
  useEffect(()=>{
    if(!ctx||!isEditor||!accessReady||final||published||revoked)return;
    return watchArticleUnlockRequests(ctx,setPendingUnlocks,
      e=>setEditorError('기자 수정 요청 목록 확인 실패: '+e.message));
  },[ctx?.uid,ctx?.paperId,ctx?.link.teacherUid,assignment?.editorUid,accessReady,final,published,revoked]);
  useEffect(()=>{
    if(!hydrated||!ctx||published||publicationRequested)return;
    if(unlockRequest?.status==='APPROVED'){
      setWorkspaceMode('REPORTER');
    }else if(submitted){
      setWorkspaceMode('EDITOR');
    }
  },[submitted,unlockRequest?.status,hydrated,ctx?.uid,published,publicationRequested]);
  const importRef=useRef<HTMLInputElement|null>(null);
  const localKey=ctx?draftKey(ctx.link.projectId,ctx.paperId,ctx.uid):'';
  useEffect(()=>{
    let disposed=false;
    (async()=>{
      try{
        if(!classroomSession&&!encoded)throw Error('학생의 학급 또는 초대 연결이 없습니다.');
        const result=classroomSession||await claimPersonalInvitation(encoded!);
        const [article,photoUrl,placements,chartList]=await Promise.all([
          getMyPersonalArticle(result),getMyArticlePhoto(result),loadMyImagePositions(result),listMyArticleCharts(result)
        ]);
        if(disposed)return;
        setBase(null);setPublished(false);setFinal(false);setPublicationRequested(false);
        setAssignment(null);setCommittedView(null);setSharedPreview(null);
        setCtx(result);
        setCodeVerified(Boolean(classroomSession));setEnteredCode('');
        setEnteredGrade('');setEnteredClass('');setSchoolConfirmed(false);
        setAccessReady(false);setGroupAccess(false);setAccessExpiresAt(null);
        setAccessRevoked(false);setPaperMissing(false);
        setAccessSyncError('');setPaperSyncError('');
        setPhoto(photoUrl);
        setImagePositions(placements);
        setMyCharts(chartList);
        setTitle(article?.title||'');
        setSubtitle(article?.subtitle||'');
        setAppearance(normalizeArticleAppearance(article?.appearance));setAppearanceCustomized(!!article?.appearance);
        setContent(article?.content||'');
        setSubmitted(article?.submitted||false);
        setTeacherFeedback(article?.teacherFeedback||'');
        setRevision(article?.revisionToken||null);
        revisionRef.current=article?.revisionToken||null;
        dirtyRef.current=false;busyRef.current=false;
        const key=draftKey(result.link.projectId,result.paperId,result.uid);
        const local=loadStudentDraft(key);
        if(local && (local.title!==article?.title || local.subtitle!==article?.subtitle || local.content!==article?.content || JSON.stringify(local.appearance||null)!==JSON.stringify(article?.appearance||null))){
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
    const unsubscribePaper=onSnapshot(paperRef,{includeMetadataChanges:true},snapshot=>{
      // Cached empty snapshots on a disconnected Chromebook do not prove deletion.
      if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)return;
      setPaperSyncError('');
      if(!snapshot.exists()){setPaperMissing(true);return;}
      setPaperMissing(false);
      setPublished(snapshot.data().status==='PUBLISHED');
      const data=snapshot.data();
      setFinal(data.status==='REVIEW');
      const snapshotPreview=data.sharePreview===true?data.editorPreview as SharedPreview:null;
      setSharedPreview(snapshotPreview||null);
      setBase(snapshotPreview?{...snapshotPreview,baseVersion:data.layoutVersion??snapshotPreview.baseVersion}:{...defaultDesign(String(data.title||'우리 반 신문')),items:[],articles:[],baseVersion:data.layoutVersion||1});
    },e=>{
      setPaperSyncError('신문 정보를 서버에서 확인하지 못했습니다. 연결을 점검한 뒤 다시 확인하세요. '+(e?.message||''));
    });
    const unsubscribeAccess=onSnapshot(accessRef,{includeMetadataChanges:true},snapshot=>{
      if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)return;
      setAccessSyncError('');
      const record=snapshot.data();
      const expiresAt=record?.expiresAt?.toMillis?.();
      if(!snapshot.exists()||record?.active!==true||record?.newspaperId!==ctx.paperId||
        !Number.isFinite(expiresAt)||expiresAt<=Date.now()){
        setAccessRevoked(true);setAccessReady(false);return;
      }
      setAccessRevoked(false);
      setGroupAccess(typeof record?.code==='string'&&record?.mode!=='PERSONAL');
      setAccessExpiresAt(expiresAt);setAccessReady(true);
    },e=>{
      // A subscription error is not a confirmed teacher ejection.
      // Freeze writes and allow explicit reconnection verification.
      setAccessReady(false);
      setAccessSyncError('학생 접속 권한을 서버에서 확인하지 못했습니다. 연결 복원 후 다시 확인하세요. '+(e?.message||''));
    });
    return ()=>{unsubscribePaper();unsubscribeAccess();};
  },[ctx,connectionEpoch]);
  // Keep access revocation and the final stamp live, but close all editing feeds.
  const lockedEdition=published||final;
  useEffect(()=>{
    if(!ctx||!base||!accessReady||lockedEdition||revoked)return;
    const articleRef=doc(ctx.db,'teachers',ctx.link.teacherUid,'newspapers',ctx.paperId,'articles',ctx.uid);
    const assignmentRef=doc(ctx.db,'teachers',ctx.link.teacherUid,'editorAssignments',ctx.paperId);
    const publicationRef=doc(ctx.db,'teachers',ctx.link.teacherUid,'publicationRequests',ctx.paperId);
    const viewRef=doc(ctx.db,'teachers',ctx.link.teacherUid,'editorViews',ctx.paperId);
    const unsubscribePublication=onSnapshot(publicationRef,snapshot=>{
      setPublicationRequested(snapshot.exists());
    },e=>setEditorError('발간 요청 확인 실패: '+e.message));
    const unsubscribeArticle=onSnapshot(articleRef,{includeMetadataChanges:true},snapshot=>{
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
      setCommittedView(snapshot.exists()?readEditorView(snapshot.data()):null);
    },()=>setCommittedView(null));
    return ()=>{unsubscribePublication();unsubscribeArticle();unsubscribeAssignment();unsubscribeView();};
  },[ctx,connectionEpoch,!!base,accessReady,lockedEdition,revoked]);
  useEffect(()=>{
    const offline=()=>setDeviceOnline(false);
    const online=()=>{setDeviceOnline(true);setConnectionEpoch(value=>value+1);};
    window.addEventListener('offline',offline);
    window.addEventListener('online',online);
    return()=>{window.removeEventListener('offline',offline);window.removeEventListener('online',online);};
  },[]);
  useEffect(()=>{
    if(!hydrated||!ctx||!dirty)return;
    const draft={schoolId:ctx.link.projectId,newspaperId:ctx.paperId,title,subtitle,content,appearance:appearanceCustomized?appearance:null};
    if(!saveStudentDraft(localKey,draft))setSaveMessage('기기에 임시 보관할 수 없습니다. 작업본 파일을 내려받아 주세요.');
  },[title,subtitle,content,appearance,appearanceCustomized,dirty,hydrated,ctx,localKey]);
  useEffect(()=>{
    const timer=window.setInterval(()=>setCurrentTime(Date.now()),30_000);
    return ()=>window.clearInterval(timer);
  },[]);
  const accessExpired=accessExpiresAt!==null&&currentTime>=accessExpiresAt;
  const accessBlocked=revoked||accessExpired;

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
    downloadStudentDraft({schoolId:ctx.link.projectId,newspaperId:ctx.paperId,title,subtitle,content,appearance:appearanceCustomized?appearance:null});
  };
  const importDraft=async(file:File|null)=>{
    if(!ctx||!file||reporterLocked)return;
    try{
      const parsed=await parseStudentBackup(file,ctx.link.projectId);
      if(parsed.newspaperId!==ctx.paperId)throw Error('다른 신문사의 원고 작업본입니다.');
      if(!window.confirm('현재 편집 중인 내용을 파일 작업본으로 바꾸시겠습니까?'))return;
      setTitle(parsed.title);setSubtitle(parsed.subtitle||'');setContent(parsed.content);
      setAppearance(normalizeArticleAppearance(parsed.appearance));setAppearanceCustomized(!!parsed.appearance);
      dirtyRef.current=true;recoveryRef.current=false;
      setDirty(true);setLocalRecovery(null);setAutoRetryPaused(false);setSaveMessage('작업본을 불러왔습니다. 자동저장합니다.');
    }catch(e:any){setError(e?.message||'작업본을 불러오지 못했습니다.');}
    finally{if(importRef.current)importRef.current.value='';}
  };
  const reporterLocked=submitted&&unlockRequest?.status!=='APPROVED';
  const secondPhoto=myCharts.find(a=>a.id===SECOND_PHOTO);
  const graphs=myCharts.filter(a=>a.id!==SECOND_PHOTO);
  const photoCount=Number(!!photo)+Number(!!secondPhoto);
  const mediaDisabled=!!remoteNotice||!accessReady||accessBlocked||!!connectionIssue||!hydrated||attaching||busy||reporterLocked||publicationRequested||published||revoked||!deviceOnline;
  const articleVisuals=[
    ...(photo?[{key:'photo',src:photo,title:'기사 사진'}]:[]),
    ...myCharts.map(chart=>({key:chart.id,src:chart.imageData,title:chart.title}))
  ];
  const mediaItem=articleVisuals.find(a=>a.key===focusKey);
  const updateImagePosition=async(position:ArticleImagePosition|ArticleImagePosition[])=>{
    if(!ctx||attaching||reporterLocked||published||publicationRequested||revoked||busy)return;
    const changes=Array.isArray(position)?position:[position];
    const next=[...imagePositions.filter(item=>!changes.some(v=>v.key===item.key)),...changes]
      .map(p=>({...p,afterParagraph:Math.min(p.afterParagraph,content.split('\n').length)}));
    const keys=articleVisuals.map(item=>item.key);
    setImagePositionBusy(true);setError('');
    try{
      await saveMyImagePositions(ctx,next,content,keys);
      setImagePositions(next);
      setSaveMessage('기자 지정 이미지 위치와 배치 방식이 저장되었습니다.');
    }catch(e:any){setError('이미지 위치 저장 실패: '+(e?.message||'다시 시도해 주세요.'));}
    finally{setImagePositionBusy(false);}
  };
  const persistImage=async(key:string,image:ArticleChart|null)=>{
    if(!ctx||mediaDisabled)throw Error('지금은 첨부 자료를 바꿀 수 없습니다.');
    const {next,safe}=await changeAttachment(ctx,key,image,imagePositions,content,!!photo,cursorParagraphRef.current);
    if(key==='photo')setPhoto(image?.imageData||null);
    setMyCharts(next);setImagePositions(safe);
    setSaveMessage(image?'이미지와 위치를 저장했어요. 원본은 기기에 보관하세요.':'이미지와 위치를 삭제했어요.');
  };
  const changePhoto=async(key:string,file:File|null)=>{
    if(!ctx||mediaDisabled)return;
    if(!file&&!window.confirm('선택한 이미지와 배치 정보를 삭제할까요?'))return;
    setPhotoBusy(true);setError('');
    try{
      const image=file?await compressArticlePhoto(file):null;
      await persistImage(key,image?{id:key,title:key==='photo'?'사진 1':'사진 2',kind:'photo',imageData:image}:null);
    }catch(e:any){setError(e?.message||'이미지를 저장하지 못했어요. 다시 시도해 주세요.');}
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
  const requestMyRevision=async()=>{
    if(!ctx||unlockBusy||!reporterLocked)return;
    setUnlockBusy(true);setEditorError('');
    try{
      await requestArticleUnlock(ctx,unlockReason.trim()||'편집장이 요청한 내용을 수정하겠습니다.');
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
    if(!ctx||!accessReady||busy||busyRef.current||attaching||publicationRequested||published||accessBlocked)return;
    if(!deviceOnline||connectionIssue){
      setSaveMessage('서버 연결을 확인할 수 없어 원고를 기기에만 임시 보관합니다. 연결 복원 후 직접 저장해 주세요.');
      return;
    }
    if(reporterLocked)return;
    if(final&&!content.trim()&&!articleVisuals.length){setError('본문을 쓰거나 사진·그래프를 추가해 주세요.');return;}
    if(submitted&&!final){
      setSaveMessage('이미 제출한 기사의 수정본은 현재 기기에 저장됩니다. [기사 다시 제출]로 확정해 주세요.');
      return;
    }
    busyRef.current=true;setBusy(true);setError('');
    try{
      const savedRevision=await saveMyPersonalArticle(ctx,{title,subtitle,content,submitted:final,...(appearanceCustomized?{appearance}:{})},revision);
      revisionRef.current=savedRevision;
      dirtyRef.current=false;recoveryRef.current=false;
      setRevision(savedRevision);
      setSubmitted(final);setDirty(false);setLocalRecovery(null);setRemoteNotice('');setAutoRetryPaused(false);
      clearStudentDraft(localKey);
      if(final&&editorRevision?.status==='OPEN'){
        try{await resolveMyEditorRevision(ctx);}
        catch{setEditorError('기사는 제출되었지만 편집장 수정 요청의 완료 표시가 반영되지 않았습니다.');}
      }
      if(final){
        setWorkspaceMode('EDITOR');
        setDesk('layout');setEditorNotice('기사 제출 완료 · 사진 '+photoCount+'장, 설문 그래프 '+graphs.length+'개를 저장했어요.');
      }
      setSaveMessage(final?'기사 제출이 저장되었습니다.':'원고가 개인 저장 공간에 저장되었습니다.');
    }catch(e:any){
      const securityError=appearanceCustomized&&(/permission-denied|missing or insufficient permissions/i.test(e?.code||'')||/permission-denied|missing or insufficient permissions/i.test(e?.message||''));
      setError(securityError?'기사 글꼴 설정을 저장할 권한이 없습니다. 선생님께 제작실에서 [보안 규칙 확인·업데이트]를 부탁하세요. 이 창을 열어 두고 업데이트 후 다시 저장하세요.':e?.message||'저장에 실패했습니다.');
      setAutoRetryPaused(true);
      setSaveMessage('자동저장을 중지했습니다. 연결과 원고 충돌을 확인한 뒤 [임시 저장]을 다시 눌러 주세요.');
    }
    finally{busyRef.current=false;setBusy(false);}
  };
  useEffect(()=>{
    if(!ctx||!hydrated||!codeVerified||!accessReady||!deviceOnline||connectionIssue||accessBlocked||published||
      busy||attaching||publicationRequested||submitted||autoRetryPaused||!dirty||!title.trim()||title.trim().length>200||
      subtitle.trim().length>250||content.length>100000||localRecovery||remoteNotice)return;
    const timer=window.setTimeout(()=>{void save(false);},5000);
    return ()=>window.clearTimeout(timer);
  },[ctx,hydrated,codeVerified,accessReady,accessBlocked,published,busy,dirty,
    title,subtitle,content,appearance,appearanceCustomized,revision,localRecovery,remoteNotice,autoRetryPaused,deviceOnline,connectionIssue,attaching,publicationRequested]);
  return <main className="wp-workspace wp-student min-h-screen p-4 sm:p-8">
    <div className="mx-auto max-w-[1480px] rounded-3xl bg-white shadow-lg border border-stone-200 overflow-hidden">
      <header className="bg-stone-900 text-white p-6 flex flex-wrap items-center gap-3">
        <BookOpen className="w-7 h-7 text-amber-400"/>
        <div>
          <h1 className="text-xl font-bold">WePress · {codeVerified&&isEditor?'학생 편집장':'학생 기자'}</h1>
          {!codeVerified&&<p className="text-xs text-stone-300 mt-1">신문사에 입장하려면 안내받은 학교·학급과 입장 코드를 확인해 주세요.</p>}
        </div>
        <a href="?guide=1" target="_blank" rel="noopener noreferrer"
          className="ml-auto rounded-lg border border-stone-500 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-stone-800"
          aria-label="신문 제작 흐름과 사용법을 새 창에서 열기">제작 흐름·사용법 ↗</a>
        <span className="text-xs text-stone-200">{APP_VERSION}</span>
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
          {groupAccess&&accessExpiresAt&&!published&&<p className="text-xs text-slate-600">
            모둠 신문 입장 기간은 첫 배정부터 30일이에요. {new Date(accessExpiresAt).toLocaleString('ko-KR',{month:'long',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:'Asia/Seoul'})}까지 들어올 수 있어요.
          </p>}
          <NewsroomProgress submitted={submitted} requested={publicationRequested} published={published}
            isEditor={isEditor} editing={editing} revising={submitted&&!reporterLocked}
            shared={sharingView?.articles.some(a=>a.id===ctx.uid&&a.content===content&&a.title===title.trim()&&a.subtitle===subtitle.trim())}/>
          {attaching&&<p role="status" className="wp-status">첨부 자료를 저장하고 있어요. 끝나면 기사를 제출할 수 있어요.</p>}
          {mediaWarning&&<p role="alert" className="wp-status wp-warning">{mediaWarning} <button type="button" className="desk-action" onClick={()=>setConnectionEpoch(n=>n+1)}>다시 시도</button></p>}
          {(published||revoked)&&<p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 font-bold">
            {revoked?'교사가 이 계정의 접속 권한을 종료했거나 이용 기한이 만료되었습니다.':'신문이 최종 발간되어 기사 수정이 종료되었습니다.'}
          </p>}
          {teacherFeedback&&<div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-1">
            <p className="font-extrabold text-sm text-amber-950">선생님의 원고 피드백</p>
            <p className="text-sm text-amber-900 whitespace-pre-wrap break-words">{teacherFeedback}</p>
            {!submitted&&!published&&!revoked&&<p className="text-xs text-amber-800">원고를 수정한 뒤 다시 [기사 제출]을 누르세요.</p>}
          </div>}
          {localRecovery&&!published&&!revoked&&!reporterLocked&&!publicationRequested&&<div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 space-y-2">
            <p className="text-xs font-semibold text-indigo-950">이 기기에 저장된 미완료 작업본이 있습니다.</p>
            <div className="flex gap-2"><button type="button" onClick={()=>{
              setTitle(localRecovery.title||'');setSubtitle(localRecovery.subtitle||'');setContent(localRecovery.content||'');
              setAppearance(normalizeArticleAppearance(localRecovery.appearance));setAppearanceCustomized(!!localRecovery.appearance);
              dirtyRef.current=true;recoveryRef.current=false;
              setDirty(true);setLocalRecovery(null);
            }} className="rounded-lg bg-indigo-900 text-white px-3 py-2 text-xs">기기 작업본 복원</button>
            <button type="button" onClick={()=>{setLocalRecovery(null);clearStudentDraft(localKey);}}
              className="rounded-lg border px-3 py-2 text-xs">사용하지 않기</button></div>
          </div>}
          <div className="flex flex-wrap gap-2 rounded-xl bg-indigo-50 border border-indigo-200 p-2" role="group" aria-label="기사 작성과 편집 작업 화면 전환">
            <button type="button" onClick={()=>{if(isEditor&&reporterLocked){void editorReturnRef.current?.();}else if(!reporterLocked)setWorkspaceMode('REPORTER');}}
              disabled={(reporterLocked&&!isEditor)||editorBusy||attaching||publicationRequested||published||final}
              title={reporterLocked?(isEditor?'지면을 저장하고 내 기사 수정으로 돌아가기':'제출한 기사는 편집장의 수정 허가 후 다시 열립니다.'):'내 기사 작성'}
              aria-pressed={workspaceMode==='REPORTER'}
              className={'rounded-lg px-4 py-2 text-sm font-extrabold '+(reporterLocked&&!isEditor?'bg-slate-200 text-slate-500 cursor-not-allowed':workspaceMode==='REPORTER'?'bg-indigo-900 text-white':'bg-white text-indigo-900')}>
              <BookOpen className="w-4 h-4 inline mr-1"/> 내 기사 작성
            </button>
            <button type="button" disabled={attaching} onClick={()=>{setWorkspaceMode('EDITOR');setDesk('layout');setUpdates([]);}}
              aria-pressed={workspaceMode==='EDITOR'&&(!isEditor||desk==='layout')}
              className={'rounded-lg px-4 py-2 text-sm font-extrabold '+(isEditor&&updates.length?'wp-notify ':'' )+(workspaceMode==='EDITOR'&&(!isEditor||desk==='layout')?'bg-indigo-900 text-white':'bg-white text-indigo-900')}>
              {final||published?'최종 신문':isEditor?'지면 편집 · 제출 기사 '+(live?.length||0)+(updates.length?' (새 기사 '+updates.length+')':''):'편집 작업 확인'}
            </button>
              {isEditor&&!final&&!published&&<>
              <span className="wp-role self-center order-first">신문사 편집장</span>
              <button type="button" className={'desk-action '+(pendingUnlocks.some(a=>a.status==='PENDING')?'wp-notify':'')} aria-pressed={workspaceMode==='EDITOR'&&desk==='team'}
                onClick={()=>{setWorkspaceMode('EDITOR');setDesk('team');}}>기자 관리 · 수정 허가 {pendingUnlocks.filter(a=>a.status==='PENDING').length}</button>
              <button type="button" className="desk-action" aria-pressed={workspaceMode==='EDITOR'&&desk==='survey'} onClick={()=>{setWorkspaceMode('EDITOR');setDesk('survey');}}>설문</button>
            </>}
          </div>
          {isEditor&&!published&&!final&&!!updates.length&&<div className="wp-new-stories" role="status">
            <span>새로 제출한 기사 {updates.length}건 · {live?.filter(a=>updates.includes(a.id)).map(a=>a.title).slice(0,2).join(' · ')}</span>
            <button type="button" onClick={()=>{setWorkspaceMode('EDITOR');setDesk('layout');setUpdates([]);}}>기사 확인 →</button>
          </div>}
          <div style={{display:workspaceMode==='REPORTER'?'grid':'none'}}
            className="grid-cols-1 md:grid-cols-[minmax(250px,31%)_minmax(0,1fr)] xl:grid-cols-[minmax(290px,350px)_minmax(0,1fr)] gap-4 items-start">
            <aside className="min-w-0 space-y-3" aria-label="기자 도구 패널">
              <div className="sticky top-2 md:max-h-[88vh] md:overflow-y-auto rounded-2xl border border-indigo-200 bg-white p-3 sm:p-4 space-y-4">
                <h2 className="font-extrabold text-indigo-950 flex items-center gap-2"><BookOpen className="w-5 h-5"/> 기자 도구</h2>
                <section className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 space-y-3" aria-label="기사 저장 및 제출 도구">
                  <h3 className="text-sm font-extrabold text-indigo-950">기사 저장 · 제출</h3>
          <div className="flex flex-wrap gap-2 items-center">
            <button type="button" disabled={busy||attaching||!deviceOnline||!!connectionIssue||!!remoteNotice||reporterLocked||!title.trim()||published||publicationRequested||revoked||!hydrated}
              onClick={()=>save(false)}
              className="inline-flex items-center gap-2 rounded-xl border border-indigo-300 bg-white text-indigo-900 px-5 py-2.5 text-sm font-bold disabled:opacity-40">
              <Save className="w-4 h-4"/> 임시 저장
            </button>
            <button type="button" disabled={busy||attaching||!deviceOnline||!!connectionIssue||!!remoteNotice||reporterLocked||!title.trim()||published||publicationRequested||revoked||!hydrated}
              onClick={()=>save(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-900 text-white px-5 py-2.5 text-sm font-bold disabled:opacity-40">
              <LogIn className="w-4 h-4"/> {hasSubmittedOnce?'기사 다시 제출':'기사 제출'}
            </button>
            {submitted&&<span className="text-xs font-bold text-emerald-700">기사 제출 기록 있음</span>}
          </div>
          <div className="rounded-lg bg-slate-50 p-3 space-y-2">
            <p role="status" className={'wp-status '+(dirty||autoRetryPaused?'wp-warning':'')}>{busy?'처리 중…':saveMessage||'이 기기에 임시 보관하고, 제목을 입력한 뒤 5초 동안 수정이 없으면 자동 저장해요. 다 쓰면 기사 제출을 누르세요.'}</p>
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
              <button type="button" disabled={busy||attaching||reporterLocked||published||publicationRequested||revoked} onClick={()=>importRef.current?.click()}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs flex items-center gap-1 disabled:opacity-40">
                <Upload className="w-4 h-4"/> 작업본 불러오기
              </button>
              <input ref={importRef} type="file" accept=".json,application/json" className="hidden"
                onChange={e=>void importDraft(e.target.files?.[0]||null)}/>
              </div>
          </div>


                </section>
          {!reporterLocked&&!lockedEdition&&!revoked&&(ctx.classroom
            ? <StudentClassSurveys ctx={ctx} disabled={attaching||busy||published||publicationRequested||revoked}
                onChartReady={async(survey,question,image)=>{
                  if(reporterLocked)throw Error('제출한 기사에 결과 이미지를 첨부하려면 편집장 수정 허가가 필요합니다.');
                  const chart=surveyImage(survey.title+' · '+question.text,image);
                  setPhotoBusy(true);
                  try{await persistImage(chart.id,chart);}finally{setPhotoBusy(false);}
                }}/>
            : <InvitedStudentSurveys ctx={ctx} disabled={busy||published||publicationRequested||revoked}/> )}


            <p className="text-xs text-slate-600">작업본 파일은 글과 서식만 담아요. 사진·그래프는 신문사에 별도로 저장돼요.</p>
              </div>
            </aside>
            <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3" aria-label="내 기사 작성 및 미리보기">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-indigo-950">내 기사 작성</h2>
                {reporterLocked&&<span className="text-xs text-amber-700 font-bold">제출 완료 · 편집장 허가 전까지 수정 잠금</span>}
                {unlockRequest?.status==='APPROVED'&&<span className="text-xs text-emerald-800 font-bold">편집장 수정 허가 완료 · 수정 후 다시 제출하세요.</span>}
                {!reporterLocked&&hasSubmittedOnce&&<span className="text-xs text-emerald-700 font-bold">수정 허가됨 · 다시 제출 가능</span>}
              </div>
          <FloatingTools writing enabled={!reporterLocked&&!published&&!publicationRequested&&!revoked}>
          <div className="wp-command-row">
            <details ref={attachments} className="wp-attachments"><summary>사진·그래프 관리　{photoCount+graphs.length}/4</summary>
              <div>          <section className="border-t border-slate-200 pt-4 space-y-2" aria-label="기사 사진">
            <h2 className="font-extrabold">사진 {photoCount}/2 · 설문 그래프 {graphs.length}/2</h2>
            <p className="text-xs text-slate-600">사진은 한 장당 10MB까지 선택할 수 있고, 줄인 JPEG로 공유해요. 원본은 기기에 보관하고 얼굴을 넣기 전에는 동의를 받으세요.</p>
            {['photo',SECOND_PHOTO].map((key,i)=>{
              const url=i===0?photo:secondPhoto?.imageData;
              return <div key={key} className="flex items-center gap-2 rounded-xl border p-2">
                {url?<img src={url} alt={'사진 '+(i+1)} className="h-12 w-12 object-contain rounded"/>:
                  <span className="grid h-12 w-12 place-items-center rounded bg-slate-100 text-slate-600" aria-hidden="true">{i+1}</span>}
                <label className={'text-sm rounded-lg border p-2 font-bold focus-within:ring-2 '+(mediaDisabled?'opacity-50':'cursor-pointer text-indigo-900')}>
                  사진 {i+1} {url?'교체':'추가'}
                  <input type="file" className="sr-only" disabled={mediaDisabled} accept="image/jpeg,image/png,image/webp"
                    onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file){if(attachments.current)attachments.current.open=false;void changePhoto(key,file);}}}/>
                </label>
                {url&&<button type="button" aria-label={'사진 '+(i+1)+' 삭제'} disabled={mediaDisabled}
                  className="p-2 text-xs text-rose-800" onClick={()=>void changePhoto(key,null)}>삭제</button>}
              </div>;
            })}
            {graphs.map(g=><div key={g.id} className="flex items-center gap-2 text-xs">
              <img src={g.imageData} className="w-12" alt="설문 그래프"/><span className="flex-1 break-all">{g.title}</span>
              <button type="button" aria-label={g.title+' 그래프 삭제'} disabled={mediaDisabled}
                onClick={()=>void changePhoto(g.id,null)} className="p-2 text-rose-800">삭제</button></div>)}
            {graphs.length>=2&&<p className="text-xs text-amber-900">새 그래프를 넣으려면 먼저 기존 그래프를 삭제하세요.</p>}
          </section>

</div>
            </details>
            {!mediaItem&&<span>문단을 선택한 뒤 사진을 넣으세요.</span>}
          {mediaItem&&!reporterLocked&&!published&&!publicationRequested&&!revoked&&<MediaOptions paragraphCount={content.split('\n').length}
            disabled={mediaDisabled} item={{...mediaItem,position:imagePositions.find(p=>p.key===mediaItem.key)??defaultImagePosition(mediaItem.key,content)}}
            change={p=>void updateImagePosition(p)}>
            <button type="button" onClick={()=>void positionImageAtCursor(mediaItem.key)}>선택 문단에 배치</button>
            <button type="button" onClick={()=>pickMedia(null)}>글 서식</button>
          </MediaOptions>}
          </div>
          <StoryFormatting style={appearance} selection={selection} setSelection={select}
            disabled={reporterLocked||busy||published||publicationRequested||revoked}
            onChange={value=>{pickMedia(null);setAppearance(value);setAppearanceCustomized(true);markDirty();}}/>
          </FloatingTools>
          <label className="block text-sm font-bold text-slate-800">기사 제목
            <input value={title} disabled={published||publicationRequested||reporterLocked||revoked||busy} onSelect={e=>inputSelection('title',e.currentTarget)} onFocus={e=>inputSelection('title',e.currentTarget)}
              onChange={e=>updateText('title',e.target.value)} maxLength={200}
              className="mt-1 block w-full rounded-xl border border-slate-300 p-3 text-base" placeholder="기사 제목을 입력하세요"/>
          </label>
          <label className="block text-sm font-bold text-slate-800">부제목 (선택)
            <input value={subtitle} disabled={published||publicationRequested||reporterLocked||revoked||busy} onSelect={e=>inputSelection('subtitle',e.currentTarget)} onFocus={e=>inputSelection('subtitle',e.currentTarget)}
              onChange={e=>updateText('subtitle',e.target.value)}
              maxLength={250} className="mt-1 block w-full rounded-xl border border-slate-300 p-3 text-sm"
              placeholder="기사를 짧게 소개하는 부제목"/>
          </label>
          {editorRevision?.status==='OPEN'&&<div role="alert"
            className="rounded-xl border border-amber-400 bg-amber-50 p-4 space-y-1">
            <h3 className="font-bold text-amber-900 text-sm">편집장이 보낸 수정 요청</h3>
            <p className="whitespace-pre-wrap text-xs text-amber-950">{editorRevision.message}</p>
            <p className="text-xs text-stone-700">원고를 수정하거나 이미지 위치를 조정하고 기사를 다시 제출하면 요청이 완료로 표시됩니다.</p>
          </div>}

          <section className="rounded-xl border border-amber-200 bg-[#f5eedb] p-3 sm:p-5 space-y-3 min-w-0" aria-label="기사 본문 직접 편집">
            <div>
              <h3 className="font-bold text-sm text-stone-900">기사 본문 · {content.length.toLocaleString()} / 100,000자 · 사진 {photoCount}/2 · 그래프 {graphs.length}/2</h3>
                {content.length>100000&&<p role="alert" className="text-rose-800">본문이 10만 자를 넘었어요. 작업본을 먼저 내려받고 내용을 줄여 주세요.</p>}
              <p className="text-xs text-stone-700 mt-1">사진·그래프 안쪽을 끌어 옮기고 둘레의 점으로 크기를 바꾸세요. 어울림은 그림 옆에, 자리 차지는 위아래에만 글을 놓아요.</p>
            </div>
            <div data-writing-area className="bg-white rounded-xl border border-stone-300 p-4 sm:p-6 min-h-[34rem] text-[16px] leading-relaxed shadow-sm"
              >
              <h4 className="font-extrabold mb-1" style={sectionStyle(appearance,'title')}>{styledText(title||'기사 제목',appearance.sections?.title?.ranges)}</h4>
              {subtitle.trim()&&<p className="font-semibold mb-4 whitespace-pre-wrap" style={sectionStyle(appearance,'subtitle')}>{styledText(subtitle,appearance.sections?.subtitle?.ranges)}</p>}
              <div onMouseUp={selectBody} onPointerUp={()=>requestAnimationFrame(selectBody)} onKeyUp={selectBody}
                onFocus={e=>{if((e.target as HTMLElement).closest('[data-article-paragraph]')){pickMedia(null);select(startSelection);}}} style={sectionStyle(appearance,'content')}>
              <ArticleVisualBody body={content} visuals={articleVisuals} spans={appearance.sections?.content?.ranges}
                mediaKey={focusKey} onMediaFocus={item=>{select(startSelection);pickMedia(item.key);}}
                positions={mapPositions(imagePositions)}
                editable={!mediaDisabled} onMediaMove={mediaDisabled?undefined:items=>void updateImagePosition(items)}
                onBodyChange={reporterLocked||published||publicationRequested||revoked||busy?undefined:value=>updateText('content',value)}
                onCaretParagraph={index=>{pickMedia(null);cursorParagraphRef.current=index;}}
                onPositionChange={position=>void updateImagePosition(position)}/>
              </div>
            </div>
          </section>
            </section>
          </div>
          <div style={{display:workspaceMode==='EDITOR'?'block':'none'}}>
            <section className="min-w-0 space-y-4" aria-label="편집장 화면">
              {isEditor&&desk!=='team'&&editorError&&<p role="alert">{editorError}</p>}
              {isEditor&&feedError&&<p role="alert" className="wp-warning">{feedError} <button type="button" className="desk-action" disabled={!deviceOnline} onClick={()=>setFeedRetry(n=>n+1)}>제출 기사 다시 연결</button></p>}
          {!revoked&&!final&&!published&&(!isEditor||desk==="team")&&<section className="mt-5 rounded-xl border border-indigo-200 bg-white p-4 space-y-3">
            <h2 className="font-extrabold text-indigo-950">우리 신문사 편집장</h2>
            {assignment?<p className="text-xs text-slate-600">{isEditor?'현재 내가 편집장입니다.':'현재 다른 친구가 편집장을 맡고 있습니다.'}</p>:
              <p className="text-xs text-slate-600">기사를 쓰기 전에 모둠에서 편집장 한 명을 정하세요. 편집장도 기자로서 자기 기사를 써서 제출해요.</p>}
            {!assignment&&submitted&&!published&&
              <button type="button" disabled={editorBusy||busy} onClick={()=>void nominate()}
                className="rounded-lg bg-indigo-900 px-3 py-2 text-white text-xs font-bold disabled:opacity-40">
                내가 편집장 맡기
              </button>}
            {!assignment&&!submitted&&<p className="text-xs text-amber-800">편집장으로 정한 친구는 자기 기사를 제출한 뒤 [내가 편집장 맡기]를 누르세요.</p>}
            {isEditor&&!published&&<details open className="wp-fold wp-disclosure space-y-2">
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
              <p className="text-xs text-amber-900">아래 버튼으로 수정 허가를 요청하세요. 추가 사유는 쓰지 않아도 됩니다.</p>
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
                <button type="button" disabled={unlockBusy||(!unlockReason.trim()&&editorRevision?.status!=='OPEN')}
                  onClick={()=>void requestMyRevision()}
                  className="rounded-lg bg-amber-800 px-4 py-2 text-xs font-bold text-white disabled:opacity-40">편집장에게 수정 허가 요청</button>
              </div>}
            </section>}
          {ctx&&isEditor&&desk==="team"&&!published&&!publicationRequested&&!revoked&&
            <section className="rounded-xl border border-indigo-200 bg-white p-4 space-y-3">
              <h3 className="font-extrabold text-sm text-indigo-950">기자 기사 수정 허가</h3>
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
              {submitted&&reporterLocked&&<button className="desk-action" type="button" disabled={busy||editorBusy} onClick={()=>void editorReturnRef.current?.()}>저장하고 내 기사 수정</button>}
            </section>}
          {ctx&&reporterLocked&&!revoked&&!final&&!published&&(!isEditor||desk==="survey")&&<div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-xs text-slate-600 mb-2">기사 작성은 잠겨 있어도 모둠 친구의 설문에는 응답할 수 있습니다.</p>
            {ctx.classroom
              ? <StudentClassSurveys ctx={ctx} disabled={attaching||busy||published||publicationRequested||revoked}/>
              : <InvitedStudentSurveys ctx={ctx} disabled={busy||published||publicationRequested||revoked}/>}
          </div>}
          {!revoked&&(!isEditor||final||published)&&<InvitedStudentSharedPreview awaiting={publicationRequested} final={final} preview={sharingView} charts={allCharts} photos={allPhotos} imagePositions={allImagePositions} published={published}/>}
          {ctx&&isEditor&&submitted&&!revoked&&!published&&!final&&<div hidden={desk!=="layout"}>
            <InvitedStudentEditor ctx={ctx} classmates={paperMembers} mediaReady={loadedMedia===mediaIds&&!mediaWarning&&deviceOnline&&!connectionIssue} preview={livePreview} committed={committedView} charts={allCharts} photos={allPhotos} imagePositions={allImagePositions} publicationRequested={publicationRequested}
              disabled={!live||!!feedError||busy||editorBusy||published||publicationRequested||revoked||!deviceOnline||!!connectionIssue}
              onReturnToArticle={returnEditorArticle} onRegisterReturn={registerEditorReturn}/></div>}

            </section>
          </div>


        </>}
      </div>
    </div>
  </main>;
}

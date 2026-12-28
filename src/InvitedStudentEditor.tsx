import ManuscriptReader from './ManuscriptReader';
import React,{useEffect,useMemo,useState} from 'react';
import type {StudentPersonalContext} from './lib/personalStudent';
import type {ArticleChart} from './lib/personalArticleCharts';
import type {ArticleImagePosition} from './lib/articleImagePositions';
import {CopyEditor} from './CopyEditor';
import {withEdit} from './lib/storyEdit';
import {RightImage} from './PaperProof';
import {sendEditorRevisionRequest} from './lib/editorRevisionRequests';
import type {EditorialArticle} from './lib/personalEditorial';
import type {SharedPreview} from './lib/personalSharedPreview';
import type {NewspaperSlot} from './lib/personalSlots';
import {slotArticles,assignArticle,vacateSlot,createNewspaperSlots} from './lib/personalSlots';
import type {NewspaperDesign} from './lib/personalDesign';
import {compressMastheadLogo} from './lib/personalDesign';
import {
  beginEditorSession,commitEditorDesign,requestStudentPublication,normalizeSharedView,cleanCommittedDesign,
  type EditorCommittedDesign
} from './lib/personalEditorWorkspace';
import PersonalPageCanvas from './PersonalPageCanvas';
import NewspaperEditToolbar from './NewspaperEditToolbar';
import ArticleInlineFormattingPanel from './ArticleInlineFormattingPanel';
import ClassroomConnectivityBanner from './ClassroomConnectivityBanner';
import NewspaperObjectInspector from './NewspaperObjectInspector';
import {useEditorialHistory} from './lib/useEditorialHistory';
import type {ArticleFormatting} from './lib/personalDesign';
import {readEditorDraft,writeEditorDraft,clearEditorDraft,type EditorDraft} from './lib/personalEditorDraft';

export default function InvitedStudentEditor({ctx,mediaReady=true,classmates,preview,committed,disabled,charts={},photos={},imagePositions={},publicationRequested=false,onReturnToArticle,onRegisterReturn}:{
  ctx:StudentPersonalContext;preview:SharedPreview|null;
  mediaReady?:boolean;classmates?:Array<{uid:string;name:string}>;
  committed:EditorCommittedDesign|null;disabled:boolean;charts?:Record<string,ArticleChart[]>;photos?:Record<string,string>;imagePositions?:Record<string,ArticleImagePosition[]>;publicationRequested?:boolean;
  onReturnToArticle?:()=>Promise<boolean>;onRegisterReturn?:(callback:(()=>Promise<void>)|null)=>void;
}){
  const [reading,setReading]=useState<string|null>(null);
  const [started,setStarted]=useState(false);
  const [slots,setSlots]=useState<NewspaperSlot[]>([]);
  const [design,setDesign]=useState<NewspaperDesign|null>(null);
  const [selected,setSelected]=useState<string|null>(null);
  const [currentPage,setCurrentPage]=useState(1);
  const [zoom,setZoom]=useState(100);
  const [editingStory,editStory]=useState<string|null>(null);
  const [pulse,setPulse]=useState(0);
  useEffect(()=>{
    if(!started||publicationRequested||disabled)return;
    const id=window.setInterval(()=>setPulse(n=>n+1),180000);
    return ()=>window.clearInterval(id);
  },[started,disabled,publicationRequested]);
  const [requestTarget,setRequestTarget]=useState<string|null>(null);
  const [requestMessage,setRequestMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [dirty,setDirty]=useState(false);
  const [recoverable,setRecoverable]=useState<EditorDraft|null>(null);
  const [draftWarning,setDraftWarning]=useState('');
  const canEdit=started&&!busy&&!disabled&&!publicationRequested;
  const history=useEditorialHistory(design?{slots,design}:null,canEdit);
  const undoLocal=()=>{
    if(!canEdit)return;
    const copy=history.undo();
    if(copy){setSlots(copy.slots);setDesign(copy.design);setDirty(true);}
  };
  const redoLocal=()=>{
    if(!canEdit)return;
    const copy=history.redo();
    if(copy){setSlots(copy.slots);setDesign(copy.design);setDirty(true);}
  };
  const changeArticleStyle=(patch:Partial<ArticleFormatting>)=>{
    if(!selected||!canEdit||!slots.some(slot=>slot.articleId===selected))return;
    setDesign(previous=>previous?{...previous,articleStyles:{...(previous.articleStyles||{}),
      [selected]:{...(previous.articleStyles?.[selected]||{}),...patch}}}:previous);
    setDirty(true);
  };
  const preparedPreview=preview?{...preview,slots:preview.slots?.length?preview.slots:createNewspaperSlots(4)}:null;
  const current=preparedPreview?normalizeSharedView(preparedPreview,committed):null;
  // Don't silently advance the revision token underneath a local draft.
  const [editingBase,setEditingBase]=useState<{version:number;revision:number}|null>(null);
  const baseVersion=(started?editingBase?.version:preview?.baseVersion)||0;
  const committedRevision=(started?editingBase?.revision:committed?.revision)||0;
  const outdated=started&&((preview?.baseVersion||0)!==baseVersion||
    (committed?.revision||0)!==committedRevision);
  const draftIdentity=useMemo(()=>({
    projectId:ctx.link.projectId,teacherUid:ctx.link.teacherUid,
    paperId:ctx.paperId,editorUid:ctx.uid,
  }),[ctx.link.projectId,ctx.link.teacherUid,ctx.paperId,ctx.uid]);
  useEffect(()=>{
    if(started)return; // Never overwrite unsaved student changes.
    if(!current){setSlots([]);setDesign(null);return;}
    setSlots((current.slots||[]).map(slot=>({...slot,reservedArticleId:null})));
    setDesign({edits:current.edits||{},masthead:current.masthead,fonts:current.fonts,media:current.media||{},
      faces:current.faces||{},ink:current.ink||{},proofs:current.proofs||{},articleStyles:current.articleStyles||{},inlineMarks:current.inlineMarks||{}});
    history.reset({slots:(current.slots||[]).map(slot=>({...slot,reservedArticleId:null})),
      design:{edits:current.edits||{},masthead:current.masthead,fonts:current.fonts,media:current.media||{},
        faces:current.faces||{},ink:current.ink||{},proofs:current.proofs||{},
        articleStyles:current.articleStyles||{},inlineMarks:current.inlineMarks||{}}});
    setDirty(false);
    const cached=readEditorDraft(draftIdentity,baseVersion,committedRevision);
    setRecoverable(cached.draft);
    setDraftWarning(cached.reason==='outdated'?
      '이 기기의 작업본은 이전 신문 버전으로 작성되어 복원할 수 없습니다. 새 지면에서 다시 편집해 주세요.':'');
  },[current?.baseVersion,committed?.revision,preview?.masthead.paperTitle,started,draftIdentity,baseVersion,committedRevision]);

  // Autosave only on this device. No network requests while editing.
  useEffect(()=>{
    if(!started||!dirty||!design||!baseVersion)return;
    const id=window.setTimeout(()=>{
      if(!writeEditorDraft(draftIdentity,baseVersion,committedRevision,slots,design))
        setDraftWarning('기기 임시 저장 공간이 부족합니다. 이미지를 줄이거나 작업을 마치고 [저장 및 공유]를 눌러 주세요.');
      else setDraftWarning('');
    },500);
    return ()=>window.clearTimeout(id);
  },[started,dirty,design,slots,draftIdentity,baseVersion,committedRevision]);
  useEffect(()=>{
    if(!started||!dirty||!design||!baseVersion)return;
    const saveLocal=()=>writeEditorDraft(draftIdentity,baseVersion,committedRevision,slots,design);
    const warn=(e:BeforeUnloadEvent)=>{
      saveLocal();
      e.preventDefault();e.returnValue='';
    };
    const onVisibility=()=>{if(document.visibilityState==='hidden')saveLocal();};
    window.addEventListener('beforeunload',warn);
    window.addEventListener('pagehide',saveLocal);
    document.addEventListener('visibilitychange',onVisibility);
    return ()=>{
      window.removeEventListener('beforeunload',warn);
      window.removeEventListener('pagehide',saveLocal);
      document.removeEventListener('visibilitychange',onVisibility);
    };
  },[started,dirty,design,slots,draftIdentity,baseVersion,committedRevision]);
  const restoreDraft=()=>{
    if(!recoverable||!preview||!started)return;
    try{
      const checked=cleanCommittedDesign(preview,recoverable.slots,recoverable.design);
      setSlots(checked.slots);setDesign(checked.design);setDirty(true);
      history.reset({slots:checked.slots,design:checked.design});
      setRecoverable(null);setDraftWarning('');
      setNotice('이 기기에 보관된 지면 작업본을 복원했습니다. [저장 및 공유] 전에는 친구들에게 보이지 않습니다.');
    }catch(e:any){setError(e?.message||'이 작업본을 복원할 수 없습니다.');}
  };
  const discardDraft=()=>{
    clearEditorDraft(draftIdentity);
    setRecoverable(null);setDraftWarning('');
    setNotice('이 기기에 남은 이전 지면 작업본을 정리했습니다.');
  };

  const articles=useMemo<EditorialArticle[]>(()=>(preview?.articles||[]).map(a=>({
    ...a,authorUid:a.id,submitted:true,updatedAtToken:a.updatedAtToken??null
  })),[preview]);
  const reporterNames=useMemo(()=>Object.fromEntries((preview?.articles||[]).map(a=>
    [a.id,a.authorName||classmates?.find(student=>student.uid===a.id)?.name||'']
  )),[preview,classmates]);
  const maxPage=Math.max(1,...slots.map(slot=>slot.page||1));
  const addPage=()=>{
    if(!started||disabled||busy||maxPage>=3)return;
    const next=maxPage+1;
    setSlots(old=>[...old,...createNewspaperSlots(2,next)]);
    setCurrentPage(next);
    setDirty(true);
    setNotice(next+'면을 추가했습니다. 기사 영역을 배치한 뒤 저장 및 공유하세요.');
  };
  const changeSlots=(next:NewspaperSlot[])=>{
    if(!started||disabled)return;
    setSlots(next);setDirty(true);
  };
  const changeHeader=(field:keyof NewspaperDesign['masthead'],value:string|number)=>{
    if(!started||disabled)return;
    setDesign(old=>old?{...old,masthead:{...old.masthead,[field]:value}}:old);
    setDirty(true);
  };
  // Only media WIDTH is editorial. Journalist-owned paragraph position,
  // wrap style, alignment and spacing are not changed by the editor.
    const changeMedia=(articleId:string,key:string,placement:{width:number;align:'left'|'right';order:number})=>{
    if(!started||disabled)return;
    setDesign(old=>old?{...old,media:{
      ...(old.media||{}),[articleId]:{...(old.media?.[articleId]||{}),[key]:placement}
    }}:old);
    setDirty(true);
  };
  const changeTypeface=(articleId:string,face:string)=>{
    if(!started||disabled)return;
    setDesign(old=>old?{...old,faces:{...(old.faces||{}),[articleId]:face}}:old);
    setDirty(true);
  };
  const changeInk=(articleId:string,ink:string)=>{
    if(!started||disabled)return;
    setDesign(old=>old?{...old,ink:{...(old.ink||{}),[articleId]:ink}}:old);
    setDirty(true);
  };

  const changeFont=(articleId:string,size:number)=>{
    if(!started||disabled)return;
    setDesign(old=>old?{...old,fonts:{...old.fonts,[articleId]:size}}:old);
    setDirty(true);
  };
  const start=async()=>{
    if(disabled||busy)return;
    if(!preparedPreview?.baseVersion){
      setError('학생 편집장이 작업할 기본 신문 지면을 찾지 못했습니다. 선생님께 신문사 지면이 공유됐는지 확인해 주세요.');
      return;
    }
    setBusy(true);setError('');setNotice('');
    try{
      await beginEditorSession(ctx);
      setEditingBase({version:baseVersion,revision:committedRevision});
      setStarted(true);
      setNotice('편집 중입니다. 변경한 내용은 [저장 및 공유]를 누르기 전까지 다른 친구들에게 보이지 않습니다.');
    }catch(e:any){setError(e?.message||'신문 편집을 시작하지 못했습니다.');}
    finally{setBusy(false);}
  };
  const save=async()=>{
    if(!preparedPreview||!design||!started||disabled||busy)return false;
    if(!mediaReady&&articles.length){setError('사진과 그래프를 모두 불러온 뒤 저장해 주세요.');return false;}
    if(!navigator.onLine){
      writeEditorDraft(draftIdentity,baseVersion,committedRevision,slots,design);
      setError('기기의 인터넷 연결이 끊겼습니다. 지면은 이 기기에 임시 보관되며, 연결 복원 후 [저장 및 공유]를 다시 눌러야 합니다.');
      return false;
    }
    setBusy(true);setError('');setNotice('');
    try{
      if(outdated)throw Error('다른 화면에서 지면이 바뀌었습니다. 최신 지면을 확인하세요.');
      await commitEditorDesign(ctx,preparedPreview,slots,design,baseVersion,committedRevision);
      setStarted(false);setDirty(false);
      history.reset({slots,design});
      clearEditorDraft(draftIdentity);setRecoverable(null);setDraftWarning('');
      setNotice('지면을 공유했어요. 계속하려면 편집 시작하기를 누르세요.');
      return true;
    }catch(e:any){setError(e?.code==='permission-denied'||/permission/i.test(e?.message||'')?'서식 저장 권한을 확인할 수 없습니다. 선생님께 개인 Firebase 설정의 학생 승인 보안 규칙·저장 확인을 다시 실행해 최신 V14 보안 규칙을 확인해 달라고 요청하세요. 작업본은 이 기기에 유지됩니다.':e?.message||'신문 디자인을 저장하지 못했습니다. 변경 내용을 유지한 채 다시 확인해 주세요.');return false;}
    finally{setBusy(false);}
  };
  const returnToMyArticle=async()=>{
    if(busy||disabled||publicationRequested||!onReturnToArticle)return;
    // The currently edited layout must be committed before unlocking my story.
    // A failed commit blocks navigation and keeps the draft for recovery.
    if(started){
      const saved=await save();
      if(!saved)return;
    }
    setBusy(true);setError('');
    try{
      const unlocked=await onReturnToArticle();
      if(!unlocked)setError('내 기사 작성으로 이동하지 못했습니다. 편집 작업은 저장되어 있습니다.');
    }catch(e:any){
      setError(e?.message||'기사 작성 화면으로 이동하지 못했습니다.');
    }finally{setBusy(false);}
  };
  useEffect(()=>{
    onRegisterReturn?.(returnToMyArticle);
    return ()=>onRegisterReturn?.(null);
  },[onRegisterReturn,returnToMyArticle]);
  const requestPublish=async()=>{
    if(disabled||publicationRequested||started||busy||!preview||!committed)return;
    if(committed.editorUid!==ctx.uid||committed.baseVersion!==baseVersion||committed.revision<1){
      setError('내가 마지막으로 저장 및 공유한 지면이 있어야 발간 요청이 가능합니다.');
      return;
    }
        const missing=articles.filter(a=>!committed.slots.some(s=>s.articleId===a.id));
    if(!committed.slots.some(s=>s.articleId)){setError('한 편 이상 배치하고 저장해 주세요.');return;}
    if(committed.stories?.some(s=>s.updatedAtToken!==articles.find(a=>a.id===s.id)?.updatedAtToken)){
      setError('저장 후 기사가 변경됐어요. 다시 편집을 시작하고 확인 후 저장 및 공유해 주세요.');return;
    }
    if(!window.confirm((missing.length?'지면에 넣지 않은 기사가 '+missing.length+'편 있습니다. ':'')+'선생님께 발간 요청할까요? 요청하면 새 기사 제출과 학생 편집이 잠깁니다.'))return;
    setBusy(true);setError('');setNotice('');
    try{
      await requestStudentPublication(ctx,committed.baseVersion,committed.revision);
      setNotice('발간 요청을 보냈습니다. 이제 선생님이 지면을 검토하고 최종 발간합니다.');
    }catch(e:any){setError(e?.message||'발간 요청이 실패했습니다.');}
    finally{setBusy(false);}
  };
    const mark=async(file:File|null)=>{
    if(!file||!started)return;
    try{
      const image=await compressMastheadLogo(file);
      changeHeader('logoDataUrl',image);
    }catch(e:any){setError(e?.message||'마크 이미지를 처리하지 못했습니다.');}
  };
  const sendRevision=async()=>{
    if(!requestTarget||disabled||busy)return;
    setBusy(true);setError('');
    try{
      await sendEditorRevisionRequest(ctx,requestTarget,requestMessage);
      setNotice('기자에게 수정 요청을 전달했습니다. 원고를 다시 제출하면 내용을 확인해 주세요.');
      setRequestTarget(null);setRequestMessage('');
    }catch(e:any){setError(e?.message||'수정 요청 전달에 실패했습니다.');}
    finally{setBusy(false);}
  };
    const toggle=(articleId:string)=>{
    if(!started||disabled)return;
    try{
      const next=slots.some(slot=>slot.articleId===articleId)
        ?vacateSlot(slots,articleId,false)
        :assignArticle(slots,articleId,slots.find(slot=>slot.articleId===null)?.slotId||'');
      changeSlots(next);
    }catch(e:any){setError(e?.message||'빈 기사 영역이 없습니다.');}
  };
  return <section className="wp-workspace wp-editor mt-5 rounded-lg border bg-white p-4 space-y-4" aria-label="학생 편집장 작업실"
    onKeyDown={event=>{
      if(!(event.ctrlKey||event.metaKey))return;
      const target=event.target as HTMLElement;
      if(target.closest('input,textarea,select,[contenteditable="true"]'))return;
      const key=event.key.toLowerCase();
      if(key==='z'&&!event.shiftKey){event.preventDefault();undoLocal();}
      else if(key==='y'||(key==='z'&&event.shiftKey)){event.preventDefault();redoLocal();}
    }}>
    {editingStory&&design&&articles.filter(a=>a.id===editingStory).map(article=>
      <CopyEditor key={article.id} article={article} design={design} disabled={!canEdit}
        close={()=>editStory(null)} apply={edit=>{setDesign(withEdit(design,article.id,edit));editStory(null);setDirty(true);setNotice('지면에 적용했어요. 저장 및 공유를 눌러 주세요.');}}/>)}
    {reading&&articles.filter(a=>a.id===reading).map(a=>
      <ManuscriptReader key={a.id} article={a} onClose={()=>setReading(null)}
        photo={photos[a.id]} extras={charts[a.id]||[]} positions={imagePositions[a.id]||[]}/>)}
    <div className="wp-editor-actions flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-bold text-lg text-indigo-950">지면 편집</h2>
      {!started&&!publicationRequested?
        <button type="button" disabled={disabled||busy||!preparedPreview?.baseVersion||publicationRequested}
          onClick={()=>void start()} className="rounded-lg bg-indigo-900 text-white px-4 py-2 text-sm font-bold disabled:opacity-40">
          편집 시작하기
        </button>:started&&
        <button type="button" disabled={disabled||busy||!design||!slots.length}
          key={pulse} onClick={()=>void save()} data-remind={pulse>0} className="wp-save-share rounded-lg bg-emerald-700 text-white px-4 py-2 text-sm font-bold disabled:opacity-40">
          {busy?'저장 중…':'저장 및 공유'}
        </button>}
      {!started&&committed?.editorUid===ctx.uid&&committed?.baseVersion===baseVersion&&
        committed.revision>0&&!publicationRequested&&
        <button type="button" disabled={disabled||busy} onClick={()=>void requestPublish()}
          className="rounded-lg bg-amber-400 text-stone-900 px-4 py-2 text-sm font-extrabold disabled:opacity-40">
          선생님께 발간 요청
        </button>}
      {publicationRequested&&<span className="rounded-lg bg-emerald-100 text-emerald-900 px-3 py-2 text-xs font-bold">
        발간 요청 완료 · 교사 검토 중
      </span>}
    </div>
    <p className="text-xs text-indigo-950">
      {started?'기사 제목을 선택해 배치하세요. 모서리를 끌어 크기를 조절한 뒤 [저장 및 공유]를 누르세요.':
        publicationRequested?'선생님의 최종 저장 후 확인할 수 있습니다.':'편집 시작하기 → 저장 및 공유 → 선생님께 발간 요청 순으로 진행하세요.'}
      {outdated&&!busy&&<span role="alert" className="block text-rose-800">다른 화면에서 지면이 변경됐어요. 최신 지면을 확인하세요.</span>}
    </p>
    <details className="text-xs leading-relaxed text-slate-600"><summary>작업본 보관 안내 · 이 기기에서 7일</summary>이 기기의 임시 지면은 마지막 수정 후 최대 7일간 복원할 수 있어요. 수업이 끝나기 전에 <strong>저장 및 공유</strong>를 누르세요. 저장한 지면과 제출된 기사는 7일 뒤에도 남아요.</details>
    {!preparedPreview?.baseVersion&&<p role="status">신문사 정보를 불러오는 중입니다.</p>}
    {error&&<p role="alert" className="text-sm text-rose-900">{error}</p>}
    <p role="status" className={'wp-status '+(dirty?'wp-warning':'')}>
      {busy?'처리 중…':error?'작업 결과를 확인해 주세요.':notice|| (dirty?'저장하지 않은 변경 사항이 있습니다.':started?'편집 중 · 저장 및 공유로 확정하세요.':'저장된 지면을 표시합니다.')}
    </p>
    <ClassroomConnectivityBanner label="학생 편집장 작업실"/>
    {recoverable&&<div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2">
      <p className="text-xs font-extrabold text-amber-950">저장하지 않은 지면 작업본이 이 기기에 남아 있습니다.</p>
      <p className="text-xs text-amber-900">이전 편집 내용은 자동으로 공개되지 않습니다. [편집 시작]을 누른 다음 복원할 수 있습니다.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!started||busy||disabled} onClick={restoreDraft}
          className="rounded-lg bg-amber-800 px-3 py-2 text-white text-xs disabled:opacity-40">이전 작업본 복원</button>
        <button type="button" disabled={busy} onClick={discardDraft}
          className="rounded-lg border border-amber-300 px-3 py-2 text-xs">이전 작업본 버리기</button>
      </div>
    </div>}
    {draftWarning&&<p role="alert" className="text-xs text-amber-900">{draftWarning}</p>}

    {design&&preparedPreview?.slots?.length?<div className="wp-studio">
      <aside className="rounded-xl bg-white border p-3 space-y-3">
        <h3 className="text-sm font-extrabold">신문 헤드</h3>
        {([
          ['paperTitle','신문 제목',80],['kicker','머리글',100],
          ['tagline','소개 문구',140],['publishers','발간자',160]
        ] as const).map(([key,label,max])=><label key={key} className="block text-xs font-bold">{label}
          <input value={design.masthead[key]} maxLength={max} disabled={!started||busy||disabled}
            onChange={e=>changeHeader(key,e.target.value)}
            className="block w-full rounded border p-2 mt-1 text-xs"/>
        </label>)}
        <label className="block text-xs font-bold">발간일
          <input type="date" value={design.masthead.date} disabled={!started||busy||disabled}
            onChange={e=>changeHeader('date',e.target.value)}
            className="w-full border rounded p-2 mt-1 text-xs"/>
        </label>
        <label className="block text-xs font-bold">신문 제목 크기 {design.masthead.titleSize}pt
          <input type="range" min="18" max="144" value={design.masthead.titleSize}
            disabled={!started||busy||disabled} onChange={e=>changeHeader('titleSize',Number(e.target.value))}
            className="w-full"/>
        </label>
        <label className="block text-xs font-bold">제목 정렬
          <select value={design.masthead.align} disabled={!started||busy||disabled}
            onChange={e=>changeHeader('align',e.target.value)} className="w-full border rounded p-2 mt-1">
            <option value="left">왼쪽</option><option value="center">가운데</option><option value="right">오른쪽</option>
          </select>
        </label>
        {([
          ['accent','강조색',[
            ['#1c1917','먹색'],['#1e3a8a','남색'],['#7c2d12','갈색'],
            ['#14532d','초록'],['#6b21a8','보라'],['#be123c','분홍']]],
          ['background','신문 바탕',[
            ['#f8f3e8','신문지'],['#ffffff','흰색'],['#f1f5f9','회색'],
            ['#fff7ed','아이보리'],['#f0fdf4','연초록']]]
        ] as const).map(([key,label,options])=><label key={key} className="block text-xs font-bold">{label}
          <select value={design.masthead[key]} disabled={!started||busy||disabled}
            onChange={e=>changeHeader(key,e.target.value)} className="w-full border rounded p-2 mt-1 text-xs">
            {options.map(([value,name])=><option key={value} value={value}>{name}</option>)}
          </select>
        </label>)}
        <label className="block text-xs font-bold">신문 마크 (제목 왼쪽)
          <input type="file" accept="image/jpeg,image/png,image/webp" disabled={!started||busy||disabled}
            onChange={e=>void mark(e.target.files?.[0]||null)}
            className="w-full mt-1 text-[11px]"/>
        </label>
        {design.masthead.logoDataUrl&&<button type="button" disabled={!started||busy||disabled}
          onClick={()=>changeHeader('logoDataUrl','')}
          className="border rounded px-2 py-1 text-xs">신문 마크 삭제</button>}
        <RightImage header={design.masthead} change={v=>changeHeader('rightImage',v)} disabled={!canEdit}/>
        {selected&&slots.some(s=>s.articleId===selected)&&<label className="block text-xs font-bold">
          선택 기사 인쇄 글자 크기 {design.fonts[selected]||11}pt
          <input type="range" min="8" max="18" value={design.fonts[selected]||11}
            disabled={!started||busy||disabled} onChange={e=>changeFont(selected,Number(e.target.value))}
            className="w-full"/>
        </label>}
        {selected&&slots.some(s=>s.articleId===selected)&&<div className="rounded-lg border bg-white p-3 space-y-2">
          <h3 className="font-bold text-xs">선택 기사 본문 서식</h3>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs">글꼴
              <select value={design.faces?.[selected]||'sans-serif'}
                disabled={!started||busy||disabled}
                onChange={e=>changeTypeface(selected,e.target.value)}
                className="block w-full mt-1 border p-2 rounded bg-white">
                <option value="sans-serif">기본 고딕</option>
                <option value="serif">기본 명조</option>
                <option value="Noto Serif KR">나눔·본명조 계열</option>
                <option value="Georgia">Georgia</option>
                <option value="monospace">고정폭</option>
              </select>
            </label>
            <label className="text-xs">글자색
              <select value={design.ink?.[selected]||'#111827'}
                disabled={!started||busy||disabled}
                onChange={e=>changeInk(selected,e.target.value)}
                className="block w-full mt-1 border p-2 rounded bg-white">
                <option value="#111827">검정</option>
                <option value="#1e3a8a">남색</option>
                <option value="#7c2d12">갈색</option>
                <option value="#14532d">초록</option>
                <option value="#6b21a8">보라</option>
                <option value="#be123c">진홍</option>
              </select>
            </label>
          </div>
          <button type="button" disabled={!canEdit} className="desk-primary" onClick={()=>editStory(selected)}>기사 직접 수정</button>
        </div>}
      </aside>
      <div className="min-w-0">
        <div className="flex flex-wrap gap-2 mb-2 items-center">
          {Array.from({length:maxPage},(_,index)=>index+1).map(page=>
            <button key={page} type="button" onClick={()=>setCurrentPage(page)}
              className={'rounded-lg px-3 py-1.5 text-xs font-bold border '+(page===currentPage?'bg-indigo-900 text-white':'bg-white')}>
              {page}면
            </button>)}
          {started&&maxPage<3&&<button type="button" onClick={addPage}
            disabled={busy||disabled} className="rounded-lg px-3 py-1.5 text-xs font-bold bg-amber-200 text-stone-900 disabled:opacity-40">
            + 지면 추가
          </button>}
        </div>
        <NewspaperEditToolbar zoom={zoom} onZoom={setZoom} onUndo={undoLocal} onRedo={redoLocal}
          canUndo={history.canUndo} canRedo={history.canRedo} disabled={!canEdit}
          selectedTitle={articles.find(a=>a.id===selected)?.title}
          formatting={selected?design.articleStyles?.[selected]:undefined} onFormat={changeArticleStyle}/>
        <details className="wp-disclosure"><summary>구절 서식 · 기사 칸 정밀 조절</summary>
        <ArticleInlineFormattingPanel
          article={articles.find(a=>a.id===selected)||null}
          marks={selected?design.inlineMarks?.[selected]:undefined}
          disabled={!canEdit}
          onChange={marks=>{
            if(!selected)return;
            setDesign(previous=>previous?{...previous,
              inlineMarks:{...(previous.inlineMarks||{}),[selected]:marks}}:previous);
            setDirty(true);
          }}/>
        <NewspaperObjectInspector selected={selected} selectedTitle={articles.find(a=>a.id===selected)?.title}
          slots={slots} design={design} disabled={!canEdit}
          onSlotsChange={changeSlots} onDesignChange={next=>{setDesign(next);setDirty(true);}}/>
        </details>
        <div className="max-h-[75vh] overflow-auto rounded-lg border border-slate-200 bg-slate-100 p-2"
          aria-label="편집장 신문 지면 확대 보기">
          <div style={{zoom:zoom/100}}>
        <PersonalPageCanvas articles={articles} reporterNames={reporterNames} mediaReady={mediaReady} slots={slots} photos={photos} charts={charts} imagePositions={imagePositions} design={design} page={currentPage} onMediaChange={changeMedia}
          onColumn={changeHeader} onMastheadHeightChange={height=>changeHeader('headerHeightPct',height)}
          selected={selected} onSelect={setSelected} onChange={changeSlots}
          disabled={!started||busy||disabled}/>
          </div>
        </div>
      </div>
      <aside className="bg-white border rounded-xl p-3 space-y-3">
        <h3 className="text-xs font-extrabold">제출 기사 {articles.length}편</h3>
        <p className="text-[11px] text-slate-500">원문은 끝까지 읽을 수 있어요. 인쇄할 때는 지면 칸에 맞게 배치하세요.</p>
        {articles.map(article=><div key={article.id} className="border rounded-lg p-2 space-y-1"
          draggable={started&&!disabled} onDragStart={e=>e.dataTransfer.setData('application/x-wepress-article',article.id)}>
          <p className="text-xs text-indigo-800">{reporterNames[article.id]||'학생'} 기자 · {slots.some(s=>s.articleId===article.id)?'배치됨':'미배치'}</p>
          <p className="font-bold text-xs">{article.title}</p>
          <p className="text-[11px] text-slate-500 line-clamp-2">{article.content.slice(0,140)}</p>
          <p className="text-[11px] text-slate-700">{mediaReady?
            '사진 '+(Number(!!photos[article.id])+(charts[article.id]||[]).filter(v=>v.id==='photo-2').length)+'장 · 설문 그래프 '+(charts[article.id]||[]).filter(v=>v.id!=='photo-2').length+'개':'첨부 확인 중'}</p>
          <button type="button" className="my-1 block w-full rounded-lg bg-indigo-50 px-2 py-2 text-xs font-bold text-indigo-900 hover:bg-indigo-100"
            onClick={()=>setReading(article.id)}>원문 전체 보기 · {article.content.length.toLocaleString()}자</button>
          <button type="button" disabled={!canEdit} className="desk-action" onClick={()=>editStory(article.id)}>기사 직접 수정</button>
          {design.edits?.[article.id]&&<p className="text-xs text-amber-800">{design.edits[article.id].source===article.updatedAtToken?'지면 수정본 적용 중':'재제출된 원문을 표시 중입니다. 다시 확인하세요.'}</p>}
          <button type="button" disabled={!started||busy||disabled}
            onClick={()=>toggle(article.id)}
            className="rounded border px-2 py-1 text-xs disabled:opacity-40">
            {slots.some(s=>s.articleId===article.id)?'신문에서 빼기':'빈 칸에 넣기'}
          </button>
          <button type="button" disabled={!started||busy||disabled||article.id===ctx.uid}
            onClick={()=>{setRequestTarget(article.id);setRequestMessage('');}}
            className="rounded border border-amber-400 bg-amber-50 px-2 py-1 text-xs font-bold disabled:opacity-40">
            수정 요청
          </button>
        </div>)}
        {requestTarget&&<div className="border border-amber-300 bg-amber-50 rounded-lg p-3 space-y-2">
          <p className="text-xs font-bold">기자에게 수정 요청 · 사유는 선택사항</p>
          <textarea value={requestMessage} maxLength={2000} rows={4}
            onChange={e=>setRequestMessage(e.target.value)}
            placeholder="필요하면 수정할 내용을 적어 주세요. (선택)"
            className="block w-full border rounded p-2 text-xs"/>
          <div className="flex gap-2">
            <button type="button" onClick={()=>void sendRevision()}
              disabled={busy} className="rounded bg-amber-800 text-white p-2 text-xs disabled:opacity-40">
              수정 요청
            </button>
            <button type="button" onClick={()=>setRequestTarget(null)}
              className="rounded border p-2 text-xs">취소</button>
          </div>
        </div>}
      </aside>
    </div>:null}

  </section>;
}

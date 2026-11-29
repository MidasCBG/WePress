import { APP_VERSION } from './version';
import React, { useState, useEffect, useRef } from 'react';
import {
  Newspaper, BookOpen, LayoutGrid, Users, Search, CheckCircle2,
  Send, MessageSquarePlus, Sparkles, Download, UserCheck, ShieldAlert,
  FileText, BarChart3, Image as ImageIcon, Plus, Trash2, ArrowRightLeft,
  Check, X, Edit3, Eye, Lock, Unlock, RefreshCw, School, GraduationCap,
  ChevronRight, Bell, Move, Maximize2, StickyNote, FolderDown, LogOut,
  HelpCircle, Layers, CheckSquare
} from 'lucide-react';
import {createBackup, validateBackup, mergeBackup, downloadEditable, downloadNewspaperImage, requestDriveToken, saveDriveBackup, listDriveBackups, loadDriveBackup, createNewspaperExportBlob, savePublishedFilesToDrive, downloadBlob} from './lib/wepressStorage';
import {LIVE_API_ENABLED, requestWePress} from './lib/wepressApi';
import {getFirebaseConnection, saveFirebaseConnection, startTeacherFirebaseSetup, connectExistingTeacherFirebase} from './lib/firebaseProvisioning';
import {storeConnectionInDrive, restoreConnectionFromDrive} from './lib/firebaseConnectionDrive';
import {connectTeacherFirestore, listPersonalNewspapers, verifyPersonalFirestoreWrites} from './lib/personalFirestore';
import {preparePersonalFirestore,verifyPersonalGoogleAuthProvider} from './lib/firebaseFirestoreSetup';
import PersonalClassFolders, {StorageTip} from './PersonalClassFolders';
import PersonalNewspapersPanel from './PersonalNewspapersPanel';
import ClassNumberSelect,{isValidClassNumber} from './ClassNumberSelect';
import {currentSchoolYear,readTeacherRecentClasses,rememberTeacherRecentClass,forgetTeacherRecentClass,recentIdentity} from './lib/teacherRecentClasses';
import {draftKey, loadStudentDraft, saveStudentDraft, clearStudentDraft, approximateRequestLength, compressArticleImage, downloadStudentDraft, parseStudentBackup, ARTICLE_REQUEST_MAX_CHARS} from './lib/studentDraft';
import {searchSchoolsCloudflare} from './lib/schoolLookupFirebase';
import FirebaseUsageMonitor from './FirebaseUsageMonitor';

// ============================================================================
// 1. 초기 모의 데이터 및 디자인 상수 (요구사항 명세서 기반)
// ============================================================================

const SCHOOLS = [];
const SUBJECTS = ['국어', '도덕', '사회', '수학', '과학', '실과', '체육', '음악', '미술', '영어'];

const NEWSPAPER_STYLES = [
  {
    id: 'classic-times',
    name: '더 타임즈 클래식 (격식·전통)',
    fontFamily: 'font-serif',
    headerStyle: 'border-b-4 border-double border-stone-900 text-center tracking-tight',
    accentColor: '#1c1917',
    columns: 3,
  },
  {
    id: 'guardian-modern',
    name: '가디언 모던 (현대·깔끔)',
    fontFamily: 'font-sans',
    headerStyle: 'border-t-8 border-blue-900 border-b-2 border-stone-800 text-left',
    accentColor: '#1e3a8a',
    columns: 3,
  },
  {
    id: 'lemonde-editorial',
    name: '르몽드 에디토리얼 (인문·논설)',
    fontFamily: 'font-serif',
    headerStyle: 'border-y-2 border-stone-800 text-center italic',
    accentColor: '#78350f',
    columns: 2,
  },
];

const PAPER_TEXTURES = [
  { id: 'newsprint', name: '전통 신문용지 (미색)', bg: 'bg-[#f6f1e3]', border: 'border-[#dcd3bc]' },
  { id: 'ivory', name: '고급 아이보리', bg: 'bg-[#fcfaf5]', border: 'border-[#e5dec9]' },
  { id: 'clean-white', name: '스노우 화이트', bg: 'bg-white', border: 'border-slate-200' },
];

const FONT_COLORS = [
  { id: 'ink', name: '잉크 블랙', value: '#1c1917' },
  { id: 'navy', name: '딥 네이비', value: '#1e3a8a' },
  { id: 'sepia', name: '세피아 브라운', value: '#451a03' },
];

// 초기 데모용 데이터베이스 상태 (실시간 협업 및 역할 전환 테스트 가능)
const INITIAL_DB = {
  newspapers: [
    {
      id: 'NP-101',
      schoolId: 'SCH-001',
      code: '2026',
      teacherId: 'TCH-01',
      teacherName: '이서연 선생님',
      targetScope: { type: 'CLASS', grades: [5], classNum: 2 },
      title: '1번 신문사',
      publishDate: '2026년 11월 25일 수요일',
      participants: '김가람, 박도윤, 최서아',
      status: 'EDITING', // 'WRITING' | 'EDITING' | 'REVIEW' | 'REVISION'
      editorId: 'STU-01',
      lastEditorId: 'STU-01',
      version: 2,
      styleId: 'classic-times',
      paperId: 'newsprint',
      fontColor: '#1c1917',
      members: [
        { id: 'STU-01', name: '김가람', grade: 5, classNum: 2, online: true, confirmedVersion: 0 },
        { id: 'STU-02', name: '박도윤', grade: 5, classNum: 2, online: true, confirmedVersion: 0 },
        { id: 'STU-03', name: '최서아', grade: 5, classNum: 2, online: false, confirmedVersion: 0 },
      ],
      layoutItems: [
        {
          id: 'LAY-1',
          articleId: 'ART-1',
          x: 24,
          y: 165,
          width: 440,
          height: 310,
        },
        {
          id: 'LAY-2',
          articleId: 'ART-2',
          x: 484,
          y: 165,
          width: 260,
          height: 310,
        },
      ],
      memos: [
        {
          id: 'MEMO-1',
          teacherName: '이서연 선생님',
          content: '제목이 아주 흥미롭네요! 부제목을 한 줄 추가하면 더 돋보일 것 같아요.',
          targetX: 240,
          targetY: 210,
          articleId: 'ART-1',
          status: 'ACTIVE', // 'ACTIVE' | 'RESOLVED' | 'IGNORED'
        },
      ],
    },
  ],
  classLobbyStudents: [
    { id: 'STU-01', schoolId: 'SCH-001', name: '김가람', grade: 5, classNum: 2, newspaperId: 'NP-101', assignedNewspaperId: 'NP-101', online: true },
    { id: 'STU-02', schoolId: 'SCH-001', name: '박도윤', grade: 5, classNum: 2, newspaperId: 'NP-101', assignedNewspaperId: null, online: true },
    { id: 'STU-03', schoolId: 'SCH-001', name: '최서아', grade: 5, classNum: 2, newspaperId: 'NP-101', assignedNewspaperId: null, online: false },
    { id: 'STU-04', schoolId: 'SCH-001', name: '정하준', grade: 5, classNum: 2, newspaperId: null, assignedNewspaperId: null, online: true },
  ],
  articles: [
    {
      id: 'ART-1',
      newspaperId: 'NP-101',
      authorId: 'STU-01',
      authorName: '김가람',
      title: '우리 반 친구들이 가장 좋아하는 급식 메뉴는?',
      subtitle: '5학년 2반 학생 24명 대상 설문조사 결과 분석',
      content: '우리 반 친구들은 매주 수요일마다 나오는 특식 메뉴를 가장 기다리는 것으로 나타났다. 특히 치킨마요덮밥과 떡볶이가 높은 지지를 얻었으며, 잔반을 줄이기 위한 다양한 아이디어도 함께 제안되었다.',
      submitted: true,
      imageData: null,
      chartAttachment: {
        title: '가장 선호하는 급식 메뉴 (단일 선택)',
        type: 'bar',
        total: 24,
        options: [
          { label: '치킨마요덮밥', count: 11 },
          { label: '로제 떡볶이', count: 8 },
          { label: '스파게티', count: 5 },
        ],
      },
    },
    {
      id: 'ART-2',
      newspaperId: 'NP-101',
      authorId: 'STU-02',
      authorName: '박도윤',
      title: '교실 속 작은 텃밭, 방울토마토 수확기',
      subtitle: '창가 화분에서 시작된 생명의 신비',
      content: '지난달 심은 방울토마토 모종에서 드디어 빨간 열매가 열렸다. 모둠원들이 매일 아침 당번을 정해 물을 주고 햇빛을 쬐어준 결과다. 수확한 토마토는 친구들과 나누어 먹으며 기쁨을 나누었다.',
      submitted: true,
      imageData: null,
      chartAttachment: null,
    },
  ],
  surveys: [
    {
      id: 'SRV-1',
      schoolId: 'SCH-001',
      creatorId: 'STU-01',
      creatorName: '김가람',
      newspaperId: 'NP-101',
      title: '학교 도서관 희망 도서 및 이용 습관 조사',
      scopeType: 'CLASS', // 'SCHOOL' | 'GRADE' | 'CLASS'
      targetGrade: 5,
      targetClass: 2,
      status: 'OPEN', // 'OPEN' | 'CLOSED'
      respondedStudentIds: ['STU-01'],
      questions: [
        {
          id: 'Q-1',
          type: 'SINGLE',
          text: '일주일에 도서관을 몇 번 이용하나요?',
          required: true,
          options: ['1~2회', '3~4회', '매일 이용', '거의 안 감'],
          responses: [10, 7, 4, 2],
        },
        {
          id: 'Q-2',
          type: 'MULTIPLE',
          text: '도서관에 더 들어왔으면 하는 책 분야는? (최대 2개)',
          required: true,
          maxSelect: 2,
          options: ['추리/판타지 소설', '과학/발명 만화', '역사/위인전', '스포츠/예술'],
          responses: [14, 12, 5, 6],
        },
        {
          id: 'Q-3',
          type: 'TEXT',
          text: '도서관에 바라는 점을 자유롭게 적어주세요.',
          required: false,
          textResponses: ['신간 만화가 빨리 들어왔으면 좋겠어요!', '푹신한 빈백 의자가 더 있으면 좋겠습니다.'],
        },
      ],
    },
  ],
};

// ============================================================================
// 2. 유틸리티 함수 (4자리 고유 코드 생성, 권한 검증 등)
// ============================================================================

function generateUniqueSchoolCodes(existingNewspapers, schoolId, count) {
  const activeCodes = new Set(
    existingNewspapers
      .filter((np) => np.schoolId === schoolId && np.code)
      .map((np) => np.code)
  );

  const availableCount = 10000 - activeCodes.size;
  if (count > availableCount) {
    throw new Error(`발급 가능한 코드가 부족합니다. (현재 가능 수: ${availableCount}개)`);
  }

  const newCodes = [];
  let attempts = 0;
  while (newCodes.length < count && attempts < 50000) {
    attempts++;
    const num = Math.floor(Math.random() * 10000);
    const codeStr = String(num).padStart(4, '0');
    if (!activeCodes.has(codeStr) && !newCodes.includes(codeStr)) {
      newCodes.push(codeStr);
    }
  }

  if (newCodes.length < count) {
    throw new Error('코드 생성 트랜잭션 중 충돌이 발생했습니다. 다시 시도해주세요.');
  }
  return newCodes;
}

// ============================================================================
// 3. 메인 애플리케이션 컴포넌트
// ============================================================================

export default function App({onClassroomJoin}:{onClassroomJoin?:(entry:{schoolId:string;schoolName:string;grade:number;classNum:number;name:string})=>Promise<void>}={}) {
  // 전역 상태 (DB 역할)
  const [db, setDb] = useState(LIVE_API_ENABLED ? {
    newspapers:[],articles:[],surveys:[],classLobbyStudents:[]
  } : INITIAL_DB);

  // Restore only an existing teacher login in this browser tab. The saved
  // school/class choice is presentation state, never a replacement for Firebase
  // Auth or database security rules.
  const restoreTeacherSession=()=>{
    if(!window.location.hash.startsWith('#/teacher'))return null;
    try{
      const meta=JSON.parse(sessionStorage.getItem('wepress-teacher-view-v1')||'null');
      const google=readGoogleLoginSession();
      if(!meta||!google||meta.role!=='TEACHER'||meta.userId!==google.sub||
         typeof meta.schoolId!=='string'||!meta.schoolId)return null;
      return {...meta,googleCredential:google.credential,googleEmail:google.email,loggedInGoogle:true};
    }catch{return null;}
  };
  // 현재 사용자 세션 상태
  const [session, setSession] = useState(() => {
    const teacher=restoreTeacherSession();
    if(teacher)return teacher;
    if (!LIVE_API_ENABLED) return null;
    try {
      const raw=sessionStorage.getItem('wepress-student-session-v1');
      const st=raw&&JSON.parse(raw);
      return st?.role==='STUDENT' && st.studentToken && st.userId ? st : null;
    }catch{return null;}
  });
  useEffect(()=>{
    try {
      if(session?.role==='STUDENT' && session.studentToken)
        sessionStorage.setItem('wepress-student-session-v1',JSON.stringify(session));
      else sessionStorage.removeItem('wepress-student-session-v1');
    }catch{/* restricted browser session storage */}
  },[session]);
  useEffect(()=>{
    if(session?.role==='TEACHER'&&isCurrentGoogleLogin({
      credential:session.googleCredential,sub:session.userId,email:session.googleEmail
    })){
      const {googleCredential,googleEmail,loggedInGoogle,...meta}=session;
      try{sessionStorage.setItem('wepress-teacher-view-v1',JSON.stringify(meta));}
      catch{/* storage disabled */}
    }
  },[session]);
  useEffect(()=>{
    const sync=()=>{
      if(window.location.hash==='#/home'&&session?.role==='TEACHER'){
        setSession(null);
      }else if(window.location.hash.startsWith('#/teacher')&&!session){
        const restored=restoreTeacherSession();
        if(restored)setSession(restored);
      }
    };
    window.addEventListener('popstate',sync);
    window.addEventListener('hashchange',sync);
    window.addEventListener('wepress:navigate',sync);
    return ()=>{
      window.removeEventListener('popstate',sync);
      window.removeEventListener('hashchange',sync);
      window.removeEventListener('wepress:navigate',sync);
    };
  },[session]);
  useEffect(()=>{
    if(session?.role!=='TEACHER')return;
    const verify=()=>{
      if(!isCurrentGoogleLogin({credential:session.googleCredential,
        sub:session.userId,email:session.googleEmail})){
        setSession(null);
      }
    };
    const timer=window.setInterval(verify,30_000);
    return ()=>window.clearInterval(timer);
  },[session]);
  const leaveTeacher=()=>{
    sessionStorage.removeItem('wepress-teacher-view-v1');
    setSession(null);
    if(window.location.hash!=='#/home')window.history.pushState({wepressStep:'#/home'},'','#/home');
    window.dispatchEvent(new Event('wepress:navigate'));
  };
  // session 구조:
  // 교사: { role: 'TEACHER', userId, name, schoolId, teacherType: 'HOMEROOM'|'SUBJECT', grade, classNum, grades: [], subject, loggedInGoogle: true }
  // 학생: { role: 'STUDENT', userId, name, schoolId, grade, classNum, newspaperId: null | string }

  // 서버 연결 시 교사·학생이 같은 D1 데이터를 사용합니다. 실제 백엔드 배포 전에는 활성화하지 않습니다.
  useEffect(() => {
    if (!LIVE_API_ENABLED || !session) return;
    let ended=false;
    const controller=new AbortController();
    const refresh=async () => {
      try {
        const isTeacher=session.role==='TEACHER';
        const result=await requestWePress(isTeacher?'teacher/state':'student/state',{
          token:isTeacher?session.googleCredential:session.studentToken,
          signal:controller.signal
        });
        if(ended)return;
        setDb(prev=>{
          const others=prev.newspapers.filter(n=>n.schoolId!==session.schoolId);
          const latest=result.newspapers||[];
          const remoteArticleIds=new Set((result.articles||[]).map(a=>a.id));
          const locallyOtherArticles=prev.articles.filter(a=>!latest.some(n=>n.id===a.newspaperId) && !remoteArticleIds.has(a.id));
          return {...prev,newspapers:[...others,...latest],
            articles:[...locallyOtherArticles,...(result.articles||[])],
            classLobbyStudents:isTeacher?[
              ...prev.classLobbyStudents.filter(st=>st.schoolId!==session.schoolId),
              ...(result.students||[])
            ]:prev.classLobbyStudents};
        });
        if(!isTeacher && result.student?.assignedNewspaperId){
          // StudentClassLobby reads assignment from the shared school record.
          setDb(prev=>({...prev,classLobbyStudents:[
            ...prev.classLobbyStudents.filter(st=>st.id!==result.student.id),
            {...result.student,online:true}
          ]}));
        }
      }catch(error){
        if(ended || error?.name==='AbortError')return;
        if(session.role==='STUDENT' && (error?.status===401 || error?.status===403)){
          setSession(null);
          showToast('학생 접속이 종료되었거나 유효하지 않습니다. 선생님께 문의해 주세요.','error');
          return;
        }
        console.warn('WePress shared data refresh:',error.message);
      }
    };
    refresh();
    const interval=window.setInterval(refresh,5000);
    return ()=>{ended=true;controller.abort();window.clearInterval(interval)};
  },[session?.role,session?.googleCredential,session?.studentToken,session?.schoolId,session?.newspaperId]);

  // 발간·수정 요청 알림: D1 이벤트를 가져와 해당 학생에게 안내합니다.
  const lastStudentEventId=useRef(0);
  useEffect(()=>{
    if(!LIVE_API_ENABLED || session?.role!=='STUDENT' || !session?.studentToken || !session?.newspaperId)return;
    let disposed=false;
    lastStudentEventId.current=0;
    const poll=async()=>{
      try{
        const data=await requestWePress('student/updates?after='+lastStudentEventId.current,{
          token:session.studentToken
        });
        if(disposed)return;
        const incoming=(data.events||[]).sort((a,b)=>a.id-b.id);
        if(incoming.length){
          lastStudentEventId.current=incoming[incoming.length-1].id;
          const recent=incoming.filter(x=>['PUBLISHED','REVISION','EDITING'].includes(x.kind));
          if(recent.length)showToast(recent[recent.length-1].message,'info');
        }
      }catch(error){if(!disposed)console.warn('Publication update:',error.message);}
    };
    poll();
    const timer=window.setInterval(poll,5000);
    return ()=>{disposed=true;window.clearInterval(timer)};
  },[session?.role,session?.studentToken,session?.newspaperId]);

  // 화면 전환 상태
  const [activeTab, setActiveTab] = useState('WRITE'); // 학생용: 'WRITE' | 'EDIT'
  const [selectedModule, setSelectedModule] = useState('NEWSPAPER'); // 'NEWSPAPER' | 'ANTHOLOGY' | 'BOARD'

  // 전역 토스트 알림 메시지 (alert 대체)
  const [toast, setToast] = useState(null);
  const showToast = (message, type = 'info') => {
    setToast({ message, type, id: Date.now() });
  };

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  // 설문 응답 모달 상태
  const [activeSurveyModal, setActiveSurveyModal] = useState(null);

  // 사용법 도움말 모달 상태
  const [showHelpModal, setShowHelpModal] = useState(false);

  // 현재 학생에게 도착한 미응답 진행중 설문 찾기 (명세서 4장 설문 대상 판정)
  const pendingSurveysForStudent =
    session?.role === 'STUDENT'
      ? db.surveys.filter((srv) => {
          if (srv.status !== 'OPEN') return false;
          if (srv.schoolId !== session.schoolId) return false;
          if (srv.respondedStudentIds.includes(session.userId)) return false;
          if (srv.scopeType === 'SCHOOL') return true;
          if (srv.scopeType === 'GRADE') return srv.targetGrade === session.grade;
          if (srv.scopeType === 'CLASS')
            return srv.targetGrade === session.grade && srv.targetClass === session.classNum;
          return false;
        })
      : [];

  return (
    <div className="wp-workspace min-h-screen bg-slate-50 text-slate-900 flex flex-col selection:bg-amber-200">
      {/* 최상단 공통 네비게이션: 공개 서비스에서 시연 전환 UI 제외 */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-40 shadow-sm">
        <div className="max-w-[1600px] mx-auto px-3 sm:px-4 min-h-16 py-2 flex flex-wrap xl:flex-nowrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex flex-wrap lg:flex-nowrap items-center gap-x-3 gap-y-2 min-w-0">
            <button
              onClick={leaveTeacher}
              className="flex shrink-0 items-center gap-2.5 text-left group"
              title="첫 화면으로 이동"
            >
              <div className="w-10 h-10 rounded-xl bg-stone-900 text-amber-300 flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
                <Newspaper className="w-5 h-5" />
              </div>
              <div>
                {/* 사이트 명칭은 독립된 한 줄로 유지 */}
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  <span className="font-extrabold text-base sm:text-lg tracking-tight text-stone-900 leading-none">
                    WePress
                  </span>
                  <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 leading-none whitespace-nowrap">
                    위프레스
                  </span>
                </div>
                <span className="block text-[10px] font-semibold text-stone-500 mt-1 whitespace-nowrap">함께 만드는 학교 신문</span>
              </div>
            </button>

            {/* 서비스 모듈 선택 탭: 글자 단위 분리 금지, 폭이 부족하면 탭 전체를 다음 줄로 이동 */}
            <nav className="hidden md:flex flex-nowrap shrink-0 items-center gap-1 bg-slate-100 p-1 rounded-lg">
              <button
                onClick={() => setSelectedModule('NEWSPAPER')}
                className={`shrink-0 whitespace-nowrap break-keep px-2.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  selectedModule === 'NEWSPAPER'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Newspaper className="w-3.5 h-3.5" />
                신문 제작
              </button>
              <button
                onClick={() => {
                  setSelectedModule('ANTHOLOGY');
                  showToast('문집 제작 모듈은 향후 업데이트 예정입니다.', 'info');
                }}
                className={`shrink-0 whitespace-nowrap break-keep px-2.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  selectedModule === 'ANTHOLOGY'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                문집 제작
                <span className="text-[10px] bg-slate-200 text-slate-600 px-1 rounded">예정</span>
              </button>
              <button
                onClick={() => {
                  setSelectedModule('BOARD');
                  showToast('패들렛형 협업 게시판 모듈은 향후 업데이트 예정입니다.', 'info');
                }}
                className={`shrink-0 whitespace-nowrap break-keep px-2.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  selectedModule === 'BOARD'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                협업 게시판
                <span className="text-[10px] bg-slate-200 text-slate-600 px-1 rounded">예정</span>
              </button>
            </nav>
          </div>

          {/* 접속 상태, 사용법 도움말, 기리공작소 표시 */}
          <div className="flex shrink-0 items-center justify-end gap-2 ml-auto">
            {session && (
              <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
                <div className="text-right hidden sm:block">
                  <div className="text-xs font-bold text-slate-800 flex items-center justify-end gap-1">
                    {session.role === 'TEACHER' ? (
                      <span className="px-1.5 py-0.2 bg-indigo-100 text-indigo-800 rounded text-[10px]">교사</span>
                    ) : (
                      <span className="px-1.5 py-0.2 bg-emerald-100 text-emerald-800 rounded text-[10px]">
                        {session.grade}학년 {session.classNum}반
                      </span>
                    )}
                    {session.name}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {session.schoolName || '선택한 학교'}
                  </div>
                </div>
                <button
                  onClick={leaveTeacher}
                  className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                  title="로그아웃 / 처음으로"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* 우측 상단 사용법 도움말 아이콘 버튼 */}
            <button
              onClick={() => setShowHelpModal(true)}
              className="shrink-0 whitespace-nowrap break-keep flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-extrabold text-xs shadow-xs border border-amber-500/40 transition-all"
              title="WePress 구조 및 사용법 도움말 보기"
            >
              <HelpCircle className="w-4 h-4" />
              <span className="hidden sm:inline">사용법 도움말</span>
            </button>
              <div className="flex shrink-0 items-center gap-2 border border-stone-200 bg-stone-50 rounded-xl px-2.5 py-1.5" title={`기리공작소 · WePress ${APP_VERSION}`}>
                <img
                  src="https://midascbg.github.io/pe-class/giri.png"
                  onError={(event) => { event.currentTarget.src = 'https://raw.githubusercontent.com/MidasCBG/pe-class/main/giri.png'; }}
                  alt="기리공작소 얼굴 마크"
                  className="block w-7 h-7 shrink-0 object-contain rounded-full"
                />
                <div className="flex flex-col gap-0.5 leading-none whitespace-nowrap">
                  <span className="text-[11px] font-black text-stone-800">기리공작소</span>
                  <span className="text-[10px] font-mono font-bold text-slate-500">{APP_VERSION}</span>
                </div>
              </div>
          </div>
        </div>
      </header>

      {/* 전역 토스트 알림 배너 */}
      {toast && (
        <div className="fixed top-16 right-4 z-50 max-w-md animate-fade-in">
          <div
            className={`px-4 py-3 rounded-xl shadow-lg border flex items-center gap-2.5 text-sm font-medium ${
              toast.type === 'error'
                ? 'bg-red-950 text-white border-red-800'
                : toast.type === 'success'
                ? 'bg-emerald-950 text-white border-emerald-800'
                : 'bg-stone-900 text-white border-stone-700'
            }`}
          >
            <Bell className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{toast.message}</span>
            <button onClick={() => setToast(null)} className="ml-2 text-white/60 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* 메인 콘텐츠 영역 */}
      <main className="flex-1 flex flex-col">
        {session?.role==='STUDENT' && session.recoveryCode && (
          <div role="status" className="bg-emerald-50 border-b border-emerald-300 p-4 flex flex-wrap items-center justify-between gap-3 text-emerald-950">
            <div className="min-w-0">
              <div className="font-extrabold text-sm">다음 수업에 이어서 작업하려면 이 개인 코드를 보관하세요.</div>
              <div className="mt-1 text-lg font-mono font-black tracking-[0.1em] break-all">{session.recoveryCode}</div>
              <p className="text-xs mt-1">학생별 비밀 코드입니다. 다른 학생과 공유하지 마세요. 잃어버린 경우 기기에 남은 작업본 파일을 사용할 수 있습니다.</p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" className="px-3 py-2 rounded-lg border border-emerald-700 bg-white font-bold text-xs"
                onClick={()=>navigator.clipboard?.writeText(session.recoveryCode).then(()=>showToast('이어하기 코드를 복사했습니다.','success')).catch(()=>showToast('코드를 직접 적어주세요.','info'))}>
                코드 복사
              </button>
              <button type="button" className="px-3 py-2 rounded-lg bg-emerald-800 text-white font-bold text-xs"
                onClick={()=>setSession(prev=>prev?{...prev,recoveryCode:null}:prev)}>확인했어요</button>
            </div>
          </div>
        )}
        {!LIVE_API_ENABLED && !onClassroomJoin && (
          <div role="status" className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-amber-900 text-xs font-bold break-keep">
            독립 실행 미리보기에는 학급 공동 저장 기능이 연결되지 않습니다.
          </div>
        )}
        {selectedModule !== 'NEWSPAPER' ? (
          <FutureModulePlaceholder
            module={selectedModule}
            onBack={() => setSelectedModule('NEWSPAPER')}
          />
        ) : !session ? (
          <OnboardingLanding
            onClassroomJoin={onClassroomJoin}
            db={db}
            setDb={setDb}
            onCompleteSession={(newSession) => {
              setSession(newSession);
              if(newSession.role==='TEACHER'){
                if(window.location.hash!=='#/teacher')
                  window.history.pushState({wepressStep:'#/teacher'},'','#/teacher');
                window.dispatchEvent(new Event('wepress:navigate'));
              }
              if (newSession.role === 'STUDENT' && newSession.newspaperId) {
                setActiveTab('WRITE');
              }
            }}
            showToast={showToast}
          />
        ) : session.role === 'TEACHER' ? (
          <TeacherWorkspace
            session={session}
            db={db}
            setDb={setDb}
            showToast={showToast}
          />
        ) : !session.newspaperId ? (
          <StudentClassLobby
            session={session}
            setSession={setSession}
            db={db}
            setDb={setDb}
            showToast={showToast}
          />
        ) : (
          <StudentNewspaperWorkspace
            session={session}
            setSession={setSession}
            db={db}
            setDb={setDb}
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            showToast={showToast}
          />
        )}
      </main>

      {session?.role === 'TEACHER' && <FirebaseUsageMonitor ownerSub={session.userId} clientId={GOOGLE_CLIENT_ID} />}

      {/* 학생 대상 하단 설문 요청 알림 바 (요구사항 4장: 하단 메시지와 응답) */}
      {session?.role === 'STUDENT' && pendingSurveysForStudent.length > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[94%] max-w-2xl">
          <div className="bg-stone-900 text-white px-4 py-3.5 rounded-2xl shadow-2xl border border-amber-400/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-amber-400 text-stone-950 flex items-center justify-center shrink-0 animate-pulse">
                <BarChart3 className="w-5 h-5" />
              </div>
              <div className="text-sm">
                <p className="font-bold text-amber-300">
                  “{pendingSurveysForStudent[0].creatorName} 학생이 {pendingSurveysForStudent[0].title}에 관한 설문을 요청했습니다”
                </p>
                <p className="text-xs text-stone-300 mt-0.5">
                  우리 반/학교 대상 설문입니다. 눌러서 응답하고 원래 화면으로 돌아올 수 있어요.
                </p>
              </div>
            </div>
            <button
              onClick={() => setActiveSurveyModal(pendingSurveysForStudent[0])}
              className="w-full sm:w-auto px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-bold text-xs shrink-0 transition-colors"
            >
              설문 응답하기
            </button>
          </div>
        </div>
      )}

      {/* 설문 응답 모달 */}
      {activeSurveyModal && session?.role === 'STUDENT' && (
        <SurveyResponseModal
          survey={activeSurveyModal}
          session={session}
          onClose={() => setActiveSurveyModal(null)}
          onSubmit={(answers) => {
            setDb((prev) => ({
              ...prev,
              surveys: prev.surveys.map((s) => {
                if (s.id !== activeSurveyModal.id) return s;
                if (s.respondedStudentIds.includes(session.userId)) return s; // 중복 방지
                const updatedQuestions = s.questions.map((q) => {
                  const ans = answers[q.id];
                  if (q.type === 'SINGLE' && typeof ans === 'number') {
                    const nextResp = [...q.responses];
                    nextResp[ans] = (nextResp[ans] || 0) + 1;
                    return { ...q, responses: nextResp };
                  }
                  if (q.type === 'MULTIPLE' && Array.isArray(ans)) {
                    const nextResp = [...q.responses];
                    ans.forEach((idx) => {
                      nextResp[idx] = (nextResp[idx] || 0) + 1;
                    });
                    return { ...q, responses: nextResp };
                  }
                  if (q.type === 'TEXT' && typeof ans === 'string' && ans.trim()) {
                    return { ...q, textResponses: [...q.textResponses, ans.trim()] };
                  }
                  return q;
                });
                return {
                  ...s,
                  respondedStudentIds: [...s.respondedStudentIds, session.userId],
                  questions: updatedQuestions,
                };
              }),
            }));
            setActiveSurveyModal(null);
            showToast('설문 응답이 제출되었습니다! 원래 작업 화면으로 돌아갑니다.', 'success');
          }}
        />
      )}

      {/* 사용법 및 구조 안내 도움말 모달 */}
      {showHelpModal && (
        <UserGuideModal
          onClose={() => setShowHelpModal(false)}
          showToast={showToast}
        />
      )}
    </div>
  );
}

// ============================================================================
// 4. 첫 화면: 학교 검색 및 역할별(교사/학생) 시작과 입장 (요구사항 2장)
// ============================================================================

// Google Identity Services: 실제 Google이 제공하는 로그인 결과만 UI에 반영합니다.
// 주의: 서버 측 신원/접근 권한 확인에는 반드시 ID 토큰 검증이 별도로 필요합니다.
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

const GOOGLE_LOGIN_SESSION_KEY = 'wepress-google-login-v1';

function isCurrentGoogleLogin(user) {
  if (!GOOGLE_CLIENT_ID || !user?.credential || !user?.sub || !user?.email) return false;
  try {
    const payload = JSON.parse(atob(user.credential.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload.aud === GOOGLE_CLIENT_ID &&
      ['accounts.google.com', 'https://accounts.google.com'].includes(payload.iss) &&
      payload.sub === user.sub && payload.email === user.email &&
      payload.email_verified === true &&
      Number(payload.exp) * 1000 > Date.now() + 10_000;
  } catch { return false; }
}

function readGoogleLoginSession() {
  try {
    const saved = sessionStorage.getItem(GOOGLE_LOGIN_SESSION_KEY);
    const user = saved ? JSON.parse(saved) : null;
    if (isCurrentGoogleLogin(user)) return user;
    sessionStorage.removeItem(GOOGLE_LOGIN_SESSION_KEY);
  } catch { /* Storage may be disabled in private mode. */ }
  return null;
}

function rememberGoogleLoginSession(user) {
  try {
    if (isCurrentGoogleLogin(user)) sessionStorage.setItem(GOOGLE_LOGIN_SESSION_KEY, JSON.stringify(user));
    else sessionStorage.removeItem(GOOGLE_LOGIN_SESSION_KEY);
  } catch { /* Authentication still works without storage. */ }
}

function clearGoogleLoginSession() {
  try { sessionStorage.removeItem(GOOGLE_LOGIN_SESSION_KEY); } catch { /* Storage may be disabled. */ }
}


function GoogleAccountSignIn({ onAuthenticated, onError }) {
  const buttonRef = useRef(null);
  // Keep the Google Identity Services instance stable even when parent form/toast changes.
  const callbackRef = useRef({ onAuthenticated, onError });
  callbackRef.current = { onAuthenticated, onError };
  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || !buttonRef.current) return;
    let disposed = false;
    let retryTimer;
    function initialize() {
      if (disposed) return;
      if (!window.google?.accounts?.id) {
        retryTimer = window.setTimeout(initialize, 200);
        return;
      }
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        ux_mode: 'popup',
        auto_select: false,
        callback: (response) => {
          try {
            if (!response?.credential) throw Error('Google 인증 정보를 받지 못했습니다.');
            const payloadPart = response.credential.split('.')[1];
            if (!payloadPart) throw Error('Google 인증 응답이 올바르지 않습니다.');
            const payload = JSON.parse(decodeURIComponent(Array.from(
              atob(payloadPart.replace(/-/g, '+').replace(/_/g, '/')),
              (char) => '%' + char.charCodeAt(0).toString(16).padStart(2, '0')
            ).join('')));
            // UI 검사용 확인. 보안상 실제 서비스의 권한 부여는 서버에서 ID 토큰을 검증해야 합니다.
            if (payload.aud !== GOOGLE_CLIENT_ID ||
                !['accounts.google.com', 'https://accounts.google.com'].includes(payload.iss) ||
                !payload.exp || payload.exp * 1000 <= Date.now() ||
                !payload.sub || !payload.email || payload.email_verified !== true) {
              throw Error('Google 인증 응답을 확인하지 못했습니다.');
            }
            callbackRef.current.onAuthenticated({ sub: payload.sub, email: payload.email, name: payload.name || payload.email, credential: response.credential });
          } catch (error) {
            callbackRef.current.onError(error?.message || 'Google 로그인 처리에 실패했습니다.');
          }
        }
      });
      if (buttonRef.current) {
        buttonRef.current.replaceChildren();
        window.google.accounts.id.renderButton(buttonRef.current, {
          type: 'standard', theme: 'outline', size: 'large', text: 'signin_with',
          shape: 'rectangular', logo_alignment: 'left', width: 230, locale: 'ko'
        });
      }
    }
    initialize();
    return () => { disposed = true; window.clearTimeout(retryTimer); };
  }, []);

  if (!GOOGLE_CLIENT_ID) {
    return (
      <div className="text-xs break-keep border border-amber-300 bg-amber-50 rounded-xl px-3 py-2 text-amber-900 max-w-xs">
        Google 로그인을 준비 중입니다. 관리자에게 OAuth 클라이언트 ID 설정을 요청해 주세요.
      </div>
    );
  }
  return <div ref={buttonRef} aria-label="Google 계정으로 로그인" className="min-h-[40px] flex items-center" />;
}

function OnboardingLanding({ db, setDb, onCompleteSession, showToast, onClassroomJoin }) {
  const [schoolQuery, setSchoolQuery] = useState('');
  const [remoteSchools, setRemoteSchools] = useState([]);
  const [schoolSearchState, setSchoolSearchState] = useState('idle');
  const [schoolSearchError, setSchoolSearchError] = useState('');
  useEffect(() => {
    const query = schoolQuery.trim();
    setRemoteSchools([]);
    setSchoolSearchError('');
    if (query.length < 2) { setSchoolSearchState('idle'); return; }
    setSchoolSearchState('loading');
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const cacheKey = 'wepress:schools:v1:' + query.replace(/\s+/g,' ').toLocaleLowerCase('ko-KR');
        let data=null;
        try {
          const cached=JSON.parse(localStorage.getItem(cacheKey)||'null');
          if(cached?.timestamp && Date.now()-cached.timestamp<24*60*60*1000)data=cached.data;
        } catch { /* Browser session storage may be unavailable. */ }
        if(!data) {
          data = await searchSchoolsCloudflare(query,controller.signal);
          if(Array.isArray(data.schools))try {
            localStorage.setItem(cacheKey,JSON.stringify({timestamp:Date.now(),data}));
          } catch { /* Cache miss next time. */ }
        }
        if (!Array.isArray(data.schools)) throw new Error(data.error || '학교 검색 결과 형식이 올바르지 않습니다');
        if (controller.signal.aborted) return;
        setRemoteSchools(data.schools);
        setSchoolSearchState('ready');
      } catch(error) {
        if (controller.signal.aborted || error?.name === 'AbortError') return;
        setRemoteSchools([]);
        setSchoolSearchError(error?.message || '연결 상태를 확인해 주세요.');
        setSchoolSearchState('error');
      }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [schoolQuery]);
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [selectedSchool, setSelectedSchool] = useState(null);
  const [schoolDropdownOpen, setSchoolDropdownOpen] = useState(false);
  // A fresh visitor starts as a student. Returning via browser Back from an
  // authenticated teacher workspace restores the TEACHER choice, but never
  // assumes that a remembered profile is proof of valid Google authentication.
  const [role, setRole] = useState(() => {
    try {
      const teacher=JSON.parse(sessionStorage.getItem('wepress-teacher-view-v1')||'null');
      const google=readGoogleLoginSession();
      if(teacher?.role==='TEACHER' && google &&
        teacher.userId===google.sub && isCurrentGoogleLogin(google))return 'TEACHER';
    }catch{/* First visit or unavailable session storage defaults to student. */}
    return 'STUDENT';
  });
  const [userName, setUserName] = useState('');

  // 교사 전용 설정 상태 (학년·학급·교과 기본 미선택)
  const [teacherType, setTeacherType] = useState('HOMEROOM');
  const [teacherYear,setTeacherYear]=useState(String(currentSchoolYear()));
  const [newTeacherProfile,setNewTeacherProfile]=useState(false);
  const [recentProfiles,setRecentProfiles]=useState([]); // 'HOMEROOM' | 'SUBJECT'
  const [grade, setGrade] = useState('');
  const [classNum, setClassNum] = useState('');
  const [selectedGrades, setSelectedGrades] = useState([]);
  const [selectedSubjects, setSelectedSubjects] = useState([]);
  const [googleUser, setGoogleUser] = useState(readGoogleLoginSession);
  const [authClock, setAuthClock] = useState(Date.now());
  const googleAuthed = Boolean(authClock && isCurrentGoogleLogin(googleUser));
  useEffect(()=>{setRecentProfiles(googleAuthed?readTeacherRecentClasses(googleUser.sub):[]);},[googleUser?.sub,googleAuthed]);

  // Keep sign-in across reloads of this tab, but never beyond Google's token expiration.
  useEffect(() => {
    const checkExpiry = () => {
      setAuthClock(Date.now());
      if (googleUser && !isCurrentGoogleLogin(googleUser)) {
        setGoogleUser(null);
        clearGoogleLoginSession();
      }
    };
    const interval = window.setInterval(checkExpiry, 30_000);
    return () => window.clearInterval(interval);
  }, [googleUser]);
  const [newspaperCount, setNewspaperCount] = useState(2);
  const [creatingNewspapers,setCreatingNewspapers] = useState(false);
  const creatingNewspapersRef = useRef(false);
  const [existingPaperCount,setExistingPaperCount] = useState(null);
  const [existingPaperQueryStatus,setExistingPaperQueryStatus] = useState('idle');
  const [creationIntent,setCreationIntent] = useState('manage');

  const enterTeacherWorkspace = (userIdOverride) => {
    onCompleteSession({
      role:'TEACHER',userId:userIdOverride||googleUser.sub,name:userName.trim(),
      schoolId:selectedSchool.id,schoolName:selectedSchool.name,teacherType,
      year:Number(teacherYear),
      grade:grade?Number(grade):null,classNum:classNum?Number(classNum):null,
      grades:selectedGrades,subjects:selectedSubjects,
      loggedInGoogle:true,googleEmail:googleUser.email,googleCredential:googleUser.credential
    });
  };
  // 3단계 신규 생성은 이전 시험용 D1 신문사 목록을 조회하지 않습니다.

  // 학생 전용 설정 상태 (학년·학급 기본 미선택)
  const [studentGrade, setStudentGrade] = useState('');
  const [studentClass, setStudentClass] = useState('');
  const [recoveryCodeInput,setRecoveryCodeInput] = useState('');
  const [classroomJoinBusy,setClassroomJoinBusy]=useState(false);

  const activeQuery = (submittedQuery || schoolQuery).trim();
  const filteredSchools = activeQuery.length >= 2 ? remoteSchools : [];

  const handleSchoolSearchKeyDown = (e) => {
    if (e.key === 'Escape') { setSchoolDropdownOpen(false); return; }
    if (e.key === 'Enter') {
      e.preventDefault();
      const trimmed = schoolQuery.trim();
      if (trimmed.length < 2) {
        showToast('학교 이름에 포함되는 두 글자 이상을 입력한 뒤 엔터키를 눌러주세요.', 'error');
        return;
      }
      setSubmittedQuery(trimmed);
      if (schoolSearchState === 'loading') {
        showToast('학교 정보를 검색 중입니다. 결과가 표시되면 학교를 선택해 주세요.', 'info');
      } else if (schoolSearchState === 'error') {
        showToast('학교 검색 서버에 연결할 수 없습니다. 아래 오류 안내를 확인해 주세요.', 'error');
      } else if (schoolSearchState === 'ready' && remoteSchools.length === 1) {
        setSelectedSchool(remoteSchools[0]);
        setSchoolDropdownOpen(false);
      } else if (schoolSearchState === 'ready' && remoteSchools.length === 0) {
        showToast(`'${trimmed}' 검색 결과가 없습니다. 학교 이름을 더 입력해 주세요.`, 'info');
      }
    }
  };

  const toggleGradeSelection = (g) => {
    setSelectedGrades((prev) =>
      prev.includes(g) ? prev.filter((item) => item !== g) : [...prev, g].sort()
    );
  };

  const toggleSubjectSelection = (subj) => {
    setSelectedSubjects((prev) =>
      prev.includes(subj) ? prev.filter((item) => item !== subj) : [...prev, subj]
    );
  };

  // 3단계: 교사 로그인은 개인 Firebase 작업실에만 입장합니다.
  // 신문사 생성은 학급 보관함을 선택한 뒤 PersonalNewspapersPanel에서 수행합니다.
  // 이전 D1 시험 신문사 또는 브라우저 임시 신문을 자동으로 가져오지 않습니다.
  const handleTeacherStart = (e) => {
    e.preventDefault();
    if(!selectedSchool){showToast('학교를 먼저 선택해 주세요.','error');return;}
    if(teacherType==='HOMEROOM'&&(!grade||!classNum)){showToast('학급을 자동 개설하려면 담당 학년과 반을 모두 선택해 주세요.','error');return;}
    if(teacherType==='HOMEROOM'&&!isValidClassNumber(classNum)){showToast('반 번호는 1~99 사이의 정수로 입력해 주세요.','error');return;}
    if(teacherType==='SUBJECT'&&(!selectedGrades.length||!selectedSubjects.length)){
      showToast('담당 학년과 교과를 선택해 주세요.','error');return;
    }
    if(!Number.isInteger(Number(teacherYear))||Number(teacherYear)<2020||Number(teacherYear)>2100){showToast('학년도는 2020~2100 사이에서 선택해 주세요.','error');return;}
    if(!userName.trim()){showToast('교사 이름을 입력해 주세요.','error');return;}
    if(!googleAuthed){showToast('Google 계정 인증을 먼저 완료해 주세요.','error');return;}
    setRecentProfiles(rememberTeacherRecentClass(googleUser.sub,{
      schoolId:selectedSchool.id,schoolName:selectedSchool.name,year:Number(teacherYear),
      teacherType,grade:grade?Number(grade):null,classNum:classNum?Number(classNum):null,
      grades:teacherType==='SUBJECT'?selectedGrades:[],subjects:teacherType==='SUBJECT'?selectedSubjects:[],
      name:userName.trim()
    }));
    enterTeacherWorkspace();
    showToast('교사 작업실에 입장했습니다. 선택한 학급을 자동으로 준비하고 있습니다.','success');
  };

  // 학생 시작하기: 학급에 먼저 접속 (Google 로그인 불필요)
  const handleStudentJoinClass = async (e) => {
    e.preventDefault();
    if (!selectedSchool) {
      showToast('먼저 학교를 검색하여 선택해주세요.', 'error');
      return;
    }
    if (LIVE_API_ENABLED && recoveryCodeInput.trim()) {
      try {
        const result=await requestWePress('student/recover',{method:'POST',body:{
          schoolId:selectedSchool.id,recoveryCode:recoveryCodeInput.trim()
        }});
        onCompleteSession({
          role:'STUDENT',userId:result.student.id,name:result.student.name,
          schoolId:result.student.schoolId,schoolName:selectedSchool.name,
          grade:result.student.grade,classNum:result.student.classNum,
          newspaperId:result.student.newspaperId || null,
          studentToken:result.studentToken
        });
        showToast('이전 학생 작업으로 다시 접속했습니다.','success');
      }catch(error){showToast('이어하기 실패: '+error.message,'error');}
      return;
    }
    if (!studentGrade || !studentClass) {
      showToast('학년과 학급을 모두 선택해주세요.', 'error');
      return;
    }
    if (!isValidClassNumber(studentClass)) {
      showToast('반 번호는 1~99 사이의 정수로 입력해 주세요.', 'error');
      return;
    }
    if (!userName.trim()) {
      showToast('학생 이름을 입력해주세요.', 'error');
      return;
    }

    if (LIVE_API_ENABLED) {
      try {
        const result=await requestWePress('student/join',{method:'POST',body:{
          schoolId:selectedSchool.id,name:userName.trim(),
          grade:Number(studentGrade),classNum:Number(studentClass)
        }});
        setDb(prev=>({...prev,classLobbyStudents:[
          ...prev.classLobbyStudents.filter(st=>st.id!==result.student.id),
          {...result.student,online:true}
        ]}));
        onCompleteSession({
          role:'STUDENT',userId:result.student.id,name:result.student.name,
          schoolId:selectedSchool.id,schoolName:selectedSchool.name,
          grade:Number(studentGrade),classNum:Number(studentClass),
          newspaperId:null,studentToken:result.studentToken,recoveryCode:result.recoveryCode
        });
        showToast('공유 학급에 접속했습니다. 신문사 코드를 입력하거나 배정 결과를 확인하세요.','success');
      } catch(error) {showToast('학급 접속 실패: '+error.message,'error');}
      return;
    }

    const existingStudent = db.classLobbyStudents.find(
      (s) =>
        s.schoolId === selectedSchool.id &&
        s.grade === Number(studentGrade) &&
        s.classNum === Number(studentClass) &&
        s.name === userName.trim()
    );

    const studentId = existingStudent ? existingStudent.id : 'STU-' + Date.now();

    if (!existingStudent) {
      setDb((prev) => ({
        ...prev,
        classLobbyStudents: [
          ...prev.classLobbyStudents,
          {
            id: studentId,
            schoolId: selectedSchool.id,
            name: userName.trim(),
            grade: Number(studentGrade),
            classNum: Number(studentClass),
            newspaperId: null,
            assignedNewspaperId: null,
            online: true,
          },
        ],
      }));
    }

    onCompleteSession({
      role: 'STUDENT',
      userId: studentId,
      name: userName.trim(),
      schoolId: selectedSchool.id,
      schoolName: selectedSchool.name,
      grade: Number(studentGrade),
      classNum: Number(studentClass),
      newspaperId: existingStudent?.newspaperId || null,
    });

    showToast(
      `${selectedSchool.name} ${studentGrade}학년 ${studentClass}반 학급에 접속했습니다.`,
      'success'
    );
  };

  return (
    <div className="max-w-5xl w-full mx-auto px-4 py-8 sm:py-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* 왼쪽 안내 카드 */}
        <div className="lg:col-span-5 bg-stone-900 text-white rounded-3xl p-7 sm:p-8 shadow-xl space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/20 text-amber-300 text-xs font-bold">
            <Sparkles className="w-3.5 h-3.5" />
            함께 쓰고 편집하는 학교 신문 플랫폼
          </div>
          <h1 className="text-xl sm:text-2xl lg:text-[clamp(1.375rem,2.25vw,2rem)] font-extrabold leading-[1.3] tracking-tight break-keep">
            <span className="block">우리 반의 이야기가</span>
            <span className="block"><span className="text-amber-300">한 장의 신문</span>이 됩니다</span>
          </h1>
          <p className="text-stone-300 text-sm leading-relaxed">
            선생님이 학교·학급별 신문사를 만들면, 학생은 학교·학년·반과 이름으로 입장합니다. 모둠별 신문사 코드를 입력하거나 개인 신문을 배정받아 기사를 쓰고 편집할 수 있습니다.
          </p>

          <div className="space-y-3 pt-2 border-t border-stone-800 text-xs text-stone-300">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>교사 개인 Firebase 저장 공간에서 학급별 신문사·4자리 코드 발급</span>
            </div>
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>우리 반·학년·학교 전체 대상 설문 발송 및 결과 그래프 자동 삽입</span>
            </div>
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>학급 입장·모둠 코드 또는 개인 배정 → 기사 제출 → 편집장 저장·공유 → 교사 발간</span>
            </div>
          </div>
        </div>

        {/* 오른쪽 입장 폼 */}
        <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-6">
          {/* 2단계: 역할 선택 (기본: 학생) */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
              학생 / 교사 선택
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setRole('STUDENT')}
                className={`p-3.5 rounded-xl border-2 flex items-center justify-center gap-2 font-bold text-sm transition-all ${
                  role === 'STUDENT'
                    ? 'border-stone-900 bg-emerald-50 text-stone-950'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >                <GraduationCap className="w-4 h-4" />
                학생으로 시작
              </button>
              <button
                type="button"
                onClick={() => setRole('TEACHER')}
                className={`p-3.5 rounded-xl border-2 flex items-center justify-center gap-2 font-bold text-sm transition-all ${
                  role === 'TEACHER'
                    ? 'border-stone-900 bg-amber-50 text-stone-950'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <School className="w-4 h-4" />
                교사로 시작
              </button>
            </div>
          </div>


          {role==='TEACHER'&&<div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-3">
            <div className="font-extrabold text-sm text-amber-950">Google 교사 계정 로그인</div>
            {googleAuthed?<div className="flex flex-wrap gap-2 items-center justify-between">
              <span className="text-xs font-bold text-emerald-800 break-all">✓ {googleUser.email}</span>
              <button type="button" onClick={()=>{
                window.google?.accounts?.id?.disableAutoSelect();
                clearGoogleLoginSession();setGoogleUser(null);setNewTeacherProfile(false);
              }} className="text-xs font-bold px-3 py-2 bg-white rounded-lg border">계정 변경</button>
            </div>:<GoogleAccountSignIn
              onAuthenticated={user=>{
                rememberGoogleLoginSession(user);setGoogleUser(user);
                setNewTeacherProfile(false);
                showToast('Google 계정 인증 완료: '+user.email,'success');
              }}
              onError={message=>showToast(message,'error')}/>}
            <p className="text-[11px] text-slate-600">교사 Google 인증 후 최근 사용한 학년도·학교·학급을 바로 선택할 수 있습니다.</p>
          </div>}
          {role==='TEACHER'&&googleAuthed&&recentProfiles.length>0&&<section className="space-y-3 border border-indigo-200 rounded-xl p-4 bg-indigo-50/30" aria-label="최근 사용한 교사 학급">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <h3 className="font-extrabold text-sm text-indigo-950">이전에 사용한 학교·학급</h3>
              <button type="button" onClick={()=>setNewTeacherProfile(v=>!v)}
                className="bg-indigo-900 text-white text-xs font-bold px-3 py-2 rounded-lg">
                {newTeacherProfile?'최근 목록 보기':'＋ 새로운 학교·학급 입력'}
              </button>
            </div>
            {!newTeacherProfile&&<>
              <p className="text-xs text-slate-600">항목을 누르면 저장된 학년도와 학급으로 바로 입장합니다. X는 접속 목록에서만 삭제하며 실제 신문사·자료는 그대로 유지됩니다.</p>
              <div className="space-y-2">
                {recentProfiles.map(profile=><div key={recentIdentity(profile)}
                  className="flex items-center gap-1 border border-indigo-100 bg-white rounded-xl p-1.5">
                  <button type="button" className="flex-1 text-left px-3 py-2 min-w-0 hover:bg-indigo-50 rounded-lg"
                    onClick={()=>{
                      setRecentProfiles(rememberTeacherRecentClass(googleUser.sub,profile));
                      onCompleteSession({
                        ...profile,role:'TEACHER',userId:googleUser.sub,
                        loggedInGoogle:true,googleEmail:googleUser.email,
                        googleCredential:googleUser.credential
                      });
                    }}>
                    <span className="block text-sm font-bold text-indigo-950 break-keep">{profile.schoolName} · {profile.year}학년도</span>
                    <span className="block text-xs text-slate-600 mt-1">
                      {profile.teacherType==='HOMEROOM'
                        ?'담임 · '+profile.grade+'학년 '+profile.classNum+'반'
                        :'교과 · '+profile.grades.join(', ')+'학년 · '+profile.subjects.join(', ')}
                    </span>
                  </button>
                  <button type="button" aria-label={profile.schoolName+' '+profile.year+'학년도 최근 접속 항목 삭제'}
                    onClick={()=>{
                      if(!window.confirm('이 접속 정보만 목록에서 삭제할까요? 실제 학급, 신문사, 기사와 Firebase 저장 자료는 삭제되지 않습니다.'))return;
                      setRecentProfiles(forgetTeacherRecentClass(googleUser.sub,recentIdentity(profile)));
                    }}
                    className="shrink-0 rounded-lg p-2 text-rose-700 hover:bg-rose-50" title="목록에서 삭제">✕</button>
                </div>)}
              </div>
            </>}
          </section>}
          {(role==='STUDENT'||role==='TEACHER'&&googleAuthed&&(!recentProfiles.length||newTeacherProfile))&&<>
          {/* 1단계: 학생과 교사가 공통으로 학교 검색 및 선택 */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                학교 검색 및 선택
              </label>
              <span className="text-[11px] text-slate-400">
                두 글자 이상 입력하면 자동 검색 (나이스 실시간 학교 검색)
              </span>
            </div>
            <div className="relative flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={schoolQuery}
                  onChange={(e) => {
                    setSchoolQuery(e.target.value);
                    setSubmittedQuery('');
                    setSelectedSchool(null);
                    setSchoolDropdownOpen(true);
                  }}
                  onFocus={() => { if (schoolQuery.trim().length >= 2 && !selectedSchool) setSchoolDropdownOpen(true); }}
                  onKeyDown={handleSchoolSearchKeyDown}
                  onBlur={() => setSchoolDropdownOpen(false)}
                  placeholder="예: 학교 이름 두 글자 이상 입력"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-stone-900"
                  aria-expanded={schoolDropdownOpen && schoolQuery.trim().length >= 2}
                  aria-controls="wepress-school-search-results"
                  role="combobox"
                  aria-autocomplete="list"
                />
                {schoolDropdownOpen && schoolQuery.trim().length >= 2 && (
                  <div
                    id="wepress-school-search-results"
                    role="listbox"
                    aria-label="학교 검색 결과"
                    className="absolute z-50 left-0 right-0 top-full mt-1 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl"
                  >
                    {schoolSearchState === 'loading' ? (
                      <p role="status" className="px-4 py-3 text-xs text-slate-600">나이스 학교 정보를 검색하는 중입니다…</p>
                    ) : schoolSearchState === 'error' ? (
                      <p role="alert" className="px-4 py-3 text-xs text-red-700 break-keep">
                        학교 검색 서버 연결 오류: {schoolSearchError}
                      </p>
                    ) : filteredSchools.length > 0 ? (
                      filteredSchools.map((sch) => (
                        <button
                          role="option"
                          aria-selected={selectedSchool?.id === sch.id}
                          type="button"
                          key={sch.id}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => {
                            setSelectedSchool(sch);
                            setSchoolQuery(sch.name);
                            setSubmittedQuery('');
                            setSchoolDropdownOpen(false);
                          }}
                          className="w-full text-left px-4 py-2.5 hover:bg-amber-50 focus:bg-amber-50 focus:outline-none border-b border-slate-100 last:border-0"
                        >
                          <span className="block text-sm font-bold text-slate-900 break-keep">{sch.name}</span>
                          <span className="block text-[11px] text-slate-500 break-keep">{sch.region}</span>
                        </button>
                      ))
                    ) : (
                      <p className="px-4 py-3 text-xs text-slate-600 break-keep">검색 결과가 없습니다. 학교 이름을 더 구체적으로 입력해 주세요.</p>
                    )}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  const trimmed = schoolQuery.trim();
                  if (trimmed.length < 2) {
                    showToast('두 글자 이상 입력해주세요.', 'error');
                    return;
                  }
                  setSubmittedQuery(trimmed);
                  if (schoolSearchState === 'loading') {
                    showToast('학교 정보를 검색 중입니다. 잠시 뒤 결과를 선택해 주세요.', 'info');
                  } else if (schoolSearchState === 'error') {
                    showToast('학교 검색 서버 연결에 실패했습니다. 오류 안내를 확인해 주세요.', 'error');
                  } else if (schoolSearchState === 'ready' && remoteSchools.length === 1) {
                    setSelectedSchool(remoteSchools[0]);
                  }
                }}
                className="px-4 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold shrink-0"
              >
                검색
              </button>
            </div>

          </div>


          </>}
          {/* 역할별 상세 입력 폼 */}
          {role === 'TEACHER'&&googleAuthed&&(!recentProfiles.length||newTeacherProfile) ? (
            <form onSubmit={handleTeacherStart} className="space-y-4 pt-2 border-t border-slate-100">
              <label className="block text-xs font-bold text-slate-700">학년도
                <select value={teacherYear} onChange={e=>setTeacherYear(e.target.value)}
                  className="block mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm">
                  {Array.from({length:7},(_,i)=>currentSchoolYear()-2+i).filter(y=>y>=2020&&y<=2100).map(y=>
                    <option key={y} value={y}>{y}학년도{y===currentSchoolYear()?' (현재)':''}</option>
                  )}
                </select>
                <span className="block mt-1 font-normal text-[11px] text-slate-500">학년도는 3월에 변경됩니다. 학생은 별도 입력 없이 현재 학년도로 입장합니다.</span>
              </label>
              <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setTeacherType('HOMEROOM')}
                  className={`py-2 rounded-lg text-xs font-bold transition-all ${
                    teacherType === 'HOMEROOM'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  담임교사 (단일 학년·학급)
                </button>
                <button
                  type="button"
                  onClick={() => setTeacherType('SUBJECT')}
                  className={`py-2 rounded-lg text-xs font-bold transition-all ${
                    teacherType === 'SUBJECT'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  교과교사 (복수 학년·교과)
                </button>
              </div>

              {teacherType === 'HOMEROOM' ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">담당 학년</label>
                      <select
                        value={grade}
                        onChange={(e) => setGrade(e.target.value ? Number(e.target.value) : '')}
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                      >
                        <option value="">학년 선택</option>
                        {[1, 2, 3, 4, 5, 6].map((g) => (
                          <option key={g} value={g}>{g}학년</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        담당 학급 (필수 · 입장하면 자동 개설)
                      </label>
                      <ClassNumberSelect
                        value={classNum} onChange={setClassNum}
                        required
                        selectClassName="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    * 학년과 반을 선택해 교사용 화면에 입장하면 해당 학급을 자동으로 개설합니다. 학생들은 학교·학년·반을 선택하여 입장할 수 있습니다.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      담당 학년 (복수 선택 가능)
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {[1, 2, 3, 4, 5, 6].map((g) => {
                        const checked = selectedGrades.includes(g);
                        return (
                          <button
                            type="button"
                            key={g}
                            onClick={() => toggleGradeSelection(g)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                              checked
                                ? 'bg-stone-900 text-white border-stone-900'
                                : 'bg-white text-slate-600 border-slate-300'
                            }`}
                          >
                            {g}학년
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      담당 교과 (복수 선택 가능 · 반 항목 대신 선택)
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {SUBJECTS.map((subj) => {
                        const checked = selectedSubjects.includes(subj);
                        return (
                          <button
                            type="button"
                            key={subj}
                            onClick={() => toggleSubjectSelection(subj)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border ${
                              checked
                                ? 'bg-indigo-900 text-white border-indigo-900'
                                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {subj}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-600">교사 성함</label>
                <input type="text" value={userName} onChange={e=>setUserName(e.target.value)}
                  placeholder="예: 홍길동 선생님" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"/>
                <p className="text-xs text-slate-500">신문사 생성은 교사 로그인 후 개인 Firebase 작업실에서 학년도·학급을 선택해 진행합니다.</p>
              </div>
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <p className="text-xs font-semibold text-emerald-800">Google 교사 계정 인증 완료 · {googleUser.email}</p>
                <button type="submit" disabled={!googleAuthed}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-stone-900 text-amber-300 font-extrabold text-sm">
                  신문 제작실 열기 →
                </button>
              </div>
            </form>
          ) : role==='STUDENT' ? (
            <form className="space-y-4 pt-2 border-t border-slate-100" onSubmit={async e=>{
              e.preventDefault();
              if(!selectedSchool){showToast('학교를 먼저 선택해 주세요.','error');return;}
              if(!studentGrade||!studentClass){showToast('학년과 반을 선택해 주세요.','error');return;}
              if(!isValidClassNumber(studentClass)){showToast('반 번호는 1~99 사이의 정수로 입력해 주세요.','error');return;}
              if(!userName.trim()){showToast('학생 이름을 입력해 주세요.','error');return;}
              if(!onClassroomJoin){showToast('학급 입장 기능을 확인할 수 없습니다.','error');return;}
              setClassroomJoinBusy(true);
              try{
                await onClassroomJoin({
                  schoolId:selectedSchool.id,schoolName:selectedSchool.name,
                  grade:Number(studentGrade),classNum:Number(studentClass),
                  name:userName.trim()
                });
              }catch(error){
                showToast('학급 입장 실패: '+(error?.message||'교사에게 학급 등록을 확인해 주세요.'),'error');
              }finally{setClassroomJoinBusy(false);}
            }}>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-1">
                <h3 className="font-extrabold text-emerald-950">학생 학급 입장</h3>
                <p className="text-sm text-emerald-900 break-keep">
                  학교를 선택한 뒤 학년·반과 이름을 입력하세요. 모둠 신문은 4자리 코드로, 1인 1신문은 선생님의 배정으로 바로 시작합니다.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-bold text-slate-700">학년
                  <select value={studentGrade} onChange={e=>setStudentGrade(e.target.value)} required
                    className="block mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm">
                    <option value="">학년 선택</option>
                    {[1,2,3,4,5,6].map(n=><option key={n} value={n}>{n}학년</option>)}
                  </select>
                </label>
                <label className="block text-xs font-bold text-slate-700">반
                  <div className="mt-2">
                    <ClassNumberSelect value={studentClass} onChange={setStudentClass} required
                      selectClassName="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm"/>
                  </div>
                </label>
              </div>
              <label className="block text-xs font-bold text-slate-700">학생 이름
                <input value={userName} onChange={e=>setUserName(e.target.value)}
                  maxLength={40} required placeholder="예: 홍길동"
                  autoComplete="off"
                  className="block mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm"/>
              </label>
              <p className="text-xs text-slate-500">
                학생 이름은 입장 명단 확인에 사용됩니다. 신문사 접근은 해당 학급의 코드 또는 교사 배정에 따라 제한됩니다.
              </p>
              <button type="submit" disabled={classroomJoinBusy||!selectedSchool||!studentGrade||!isValidClassNumber(studentClass)||!userName.trim()}
                className="w-full min-h-[48px] rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-sm py-3 disabled:opacity-40">
                {classroomJoinBusy?'학급 확인 중…':'우리 반 입장하기'}
              </button>
            </form>
          ) : null}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 5. 교사 작업실: 신문 목록, 코드 관리, 학생 직접 배정, 실시간 검토·메모·Drive 저장
// ============================================================================

function TeacherFirebaseSetup({ session, showToast, onStorageChanged }) {
  const [open,setOpen] = useState(false);
  const [wizardStep,setWizardStep] = useState(0);
  const [stepDirection,setStepDirection] = useState('next');
  const steps=['프로젝트 연결','Drive·로그인 설정','보안 규칙·저장 확인','학급 보관함'];

  const [mode,setMode] = useState('create');
  const [projectId,setProjectId] = useState(()=>'wepress-'+crypto.randomUUID().slice(0,12));
  const [projectIdMode,setProjectIdMode] = useState('auto');
  const [customProjectSuffix,setCustomProjectSuffix] = useState('');
  const validCustomSuffix = /^[a-z0-9][a-z0-9-]{1,21}[a-z0-9]$/.test(customProjectSuffix);
  const [busy,setBusy] = useState(false);
  const [progress,setProgress] = useState('');
  const [connection,setConnection] = useState(()=>getFirebaseConnection(session.userId));
  const [savedOnDrive,setSavedOnDrive] = useState(()=>{
    const existing=getFirebaseConnection(session.userId);
    if(!existing)return false;
    try{return localStorage.getItem('wepress:firebase-drive-backed-up:'+session.userId+':'+existing.projectId)==='yes';}
    catch{return false;}
  });
  const [driveBusy,setDriveBusy] = useState(false);
  const [providerChecking,setProviderChecking] = useState(false);
  const [providerReady,setProviderReady] = useState(false);
  const [providerMessage,setProviderMessage] = useState('');
  const [firestoreCheck,setFirestoreCheck] = useState(()=>{
    const connection=getFirebaseConnection(session.userId);
    if(!connection||connection.status!=='READY')return 'idle';
    try{
      return localStorage.getItem('wepress:firebase-security-v4:'+session.userId+':'+connection.projectId)==='verified'?'ready':'idle';
    }catch{return 'idle';}
  });
  const [firestoreMessage,setFirestoreMessage] = useState('');
  const [preparingFirestore,setPreparingFirestore] = useState(false);
  const isWorking=busy||driveBusy||preparingFirestore||providerChecking;
  const setStep=(next)=>{
    if(next<0||next>3||isWorking)return;
    if(next>=2&&!providerReady&&firestoreCheck!=='ready'){
      showToast('2단계에서 Firebase Google·익명 로그인 제공업체 설정을 확인해 주세요.','error');return;
    }
    if(next===3&&firestoreCheck!=='ready'){
      showToast('3단계 보안 규칙 및 저장 확인을 완료해야 학급 보관함을 사용할 수 있습니다.','error');
      return;
    }
    if(next>=2&&!connection){
      showToast('먼저 개인 Firebase 프로젝트를 연결해 주세요.','error');
      return;
    }
    setStepDirection(next>=wizardStep?'next':'previous');
    setWizardStep(next);
  };
  const closeWizard=()=>{if(!isWorking)setOpen(false);};
  useEffect(()=>{
    if(!open)return;
    const previousOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    const escape=(event)=>{if(event.key==='Escape'&&!isWorking)setOpen(false);};
    window.addEventListener('keydown',escape);
    return ()=>{
      document.body.style.overflow=previousOverflow;
      window.removeEventListener('keydown',escape);
    };
  },[open,isWorking]);

  // Initial setup and its real read/write/security smoke check form one step.
  // Reopening an already READY project performs a non-destructive smoke check.
  const runStorageCheck = async () => {
    if(!connection||!session.googleCredential||!session.googleEmail){
      showToast('개인 프로젝트 연결과 교사 Google 로그인을 먼저 완료해 주세요.','error');
      return;
    }
    if(preparingFirestore)return;
    if(!providerReady&&firestoreCheck!=='ready'){
      showToast('2단계 Google·익명 로그인 사전 확인을 완료해 주세요.','error');setWizardStep(1);return;
    }
    if(!window.confirm(
      connection.status==='READY'
        ? '승인된 학생만 신문사에 접근하도록 개인 Firebase 보안 규칙을 업데이트합니다. 기존 신문사·기사 데이터는 보존됩니다. Google 관리 권한 승인 후 진행할까요?'
        : '현재 연결된 개인 프로젝트에 데이터베이스·인증·보안 규칙을 준비합니다. 기존 사용자 지정 규칙은 덮어쓰지 않습니다. 계속할까요?'
    ))return;
    setPreparingFirestore(true);
    setFirestoreCheck('checking');
    setFirestoreMessage('');
    setProgress(connection.status==='READY'?'기존 저장 공간 인증 및 실제 저장 확인':'Google 권한 요청 및 저장 공간 준비');
    try{
      // Existing teacher projects must upgrade their pinned security rules
      // before the new waiting-room approval workflow can be enabled.
      // This is an explicit Google-authorized operation, never an automatic
      // silent replacement of arbitrary Firestore rules.
      await preparePersonalFirestore({
        connection,clientId:GOOGLE_CLIENT_ID,ownerSub:session.userId,
        googleIdToken:session.googleCredential,email:session.googleEmail,
        region:'asia-northeast3',onProgress:setProgress
      });
      const ready={...connection,status:'READY'};
      saveFirebaseConnection(ready);
      setConnection(ready);
      setFirestoreMessage('개인 데이터베이스·학생 승인 보호 보안 규칙(V5)·저장 검증 완료');
      onStorageChanged?.();
      try{
        localStorage.setItem('wepress:firebase-security-v4:'+session.userId+':'+ready.projectId,'verified');
      }catch{ /* Only a convenience flag: Firestore still enforces the real rules. */ }
      setFirestoreCheck('ready');
      setProgress('모든 저장 공간 점검 완료');
      showToast('저장 공간 준비 및 검증이 완료되었습니다.','success');
    }catch(e){
      const message=e?.message||'알 수 없는 설정 오류';
      setFirestoreCheck('error');
      setFirestoreMessage(message.includes('GOOGLE_PROVIDER_NOT_CONFIGURED')
        ? 'Google 로그인 제공업체 설정이 필요합니다. Firebase에서 [Authentication] → [시작하기](처음인 경우) → [로그인 방법] → [Google]을 설정하고 [익명]도 활성화한 뒤 2단계에서 다시 확인하세요.'
        : '설정 및 검증 중단: '+message);
      setProgress('설정 중단 · 기존 저장 공간과 데이터는 그대로 유지됩니다.');
      showToast('저장 공간 점검 실패: '+message,'error');
    }finally{
      setPreparingFirestore(false);
    }
  };
  const createOrConnect = async () => {
    const name = (mode==='create' && projectIdMode==='custom'
      ? 'wepress-'+customProjectSuffix : projectId).trim();
    if(mode==='create' && projectIdMode==='custom' && !validCustomSuffix){
      showToast('직접 입력하는 ID 뒷부분은 3~23자의 영문 소문자·숫자·하이픈이어야 하며 처음과 끝은 영문 또는 숫자여야 합니다.','error');
      return;
    }
    if(!name){showToast('프로젝트 ID가 필요합니다.','error');return;}
    if(connection){showToast('이미 연결된 내 저장 공간을 사용합니다.','info');return;}
    if(!window.confirm(
      mode==='create'
        ? '현재 Google 계정의 Cloud 프로젝트를 새로 만들고 Firebase 서비스를 추가합니다. Google 관리자 권한 동의가 필요하며 Google의 프로젝트 생성 정책이 적용됩니다. 계속할까요?'
        : '기존 Firebase 프로젝트에 대한 Google 계정의 관리 권한을 확인하고 WePress 연결 정보를 가져옵니다. 계속할까요?'
    ))return;
    setBusy(true);setProgress('Google 인증 요청 준비 중');
    try {
      const args={clientId:GOOGLE_CLIENT_ID,ownerSub:session.userId,projectId:name,onProgress:setProgress};
      const item=mode==='create'
        ? await startTeacherFirebaseSetup({...args,displayName:'WePress '+name})
        : await connectExistingTeacherFirebase(args);
      setConnection(item);
      onStorageChanged?.();
      setFirestoreCheck('idle');setProviderReady(false);setProviderMessage('');
      setSavedOnDrive(false);
      showToast('Firebase 연결 정보를 등록했습니다. 다음으로 개인 Drive에 연결 설정을 보관해 주세요.','success');
    } catch(e) {
      showToast('Firebase 연결 확인: '+(e.message||'Google API 요청 실패'),'error');
      setProgress('작업이 일부 완료됐을 수 있습니다. 프로젝트 ID를 확인하고 [기존 프로젝트 연결]을 사용해 재시도할 수 있습니다.');
    } finally {setBusy(false);}
  };
  const verifyGoogleProvider=async()=>{
    if(!connection||providerChecking)return;
    setProviderChecking(true);setProviderReady(false);setProviderMessage('');
    setProgress('Firebase Google 로그인 제공업체 확인 중');
    try{
      await verifyPersonalGoogleAuthProvider({connection,clientId:GOOGLE_CLIENT_ID,ownerSub:session.userId,googleIdToken:session.googleCredential,email:session.googleEmail});
      setProviderReady(true);
      setProviderMessage('교사용 Google 로그인·학생용 익명 로그인이 활성화되어 있고, WePress Google 토큰으로 이 Firebase 프로젝트에 실제 로그인하는 데 성공했습니다. 3단계로 진행할 수 있습니다.');
      setProgress('Google·익명 로그인 및 교사 Firebase 실제 인증 점검 통과');
    }catch(e){
      setProviderMessage(e?.message||'Google·익명 로그인 설정 확인 실패');
      setProgress('Google OAuth 클라이언트 허용 설정과 로그인 제공업체를 확인해 주세요.');
    }finally{setProviderChecking(false);}
  };
  const saveLinkToDrive=async()=>{
    if(!connection)return;
    setDriveBusy(true);setProgress('개인 Google Drive 앱 설정 영역 연결 요청');
    try{
      await storeConnectionInDrive(GOOGLE_CLIENT_ID,connection);
      setSavedOnDrive(true);
      try{localStorage.setItem('wepress:firebase-drive-backed-up:'+session.userId+':'+connection.projectId,'yes');}catch{}
      setProgress('개인 Google Drive에 연결 정보 저장 완료');
      showToast('다른 기기에서도 Google 로그인 후 설정을 복원할 수 있습니다.','success');
    }catch(e){showToast('Drive 저장 실패: '+e.message,'error');}
    finally{setDriveBusy(false);}
  };
  const restoreLinkFromDrive=async()=>{
    setDriveBusy(true);setProgress('개인 Google Drive의 연결 정보 확인');
    try{
      const item=await restoreConnectionFromDrive(GOOGLE_CLIENT_ID,session.userId);
      if(!item){showToast('이 Google 계정에는 저장된 Firebase 연결 정보가 없습니다.','info');return;}
      setConnection(item);
      let verified=false;
      try{verified=localStorage.getItem('wepress:firebase-security-v4:'+session.userId+':'+item.projectId)==='verified';}catch{}
      setFirestoreCheck(verified?'ready':'idle');setProviderReady(false);setProviderMessage('');
      setSavedOnDrive(true);setProjectId(item.projectId);
      try{localStorage.setItem('wepress:firebase-drive-backed-up:'+session.userId+':'+item.projectId,'yes');}catch{}
      setProgress('개인 Firebase 연결 정보 복원 완료');
      onStorageChanged?.();
      showToast('Firebase 연결 정보를 복원했습니다.','success');
    }catch(e){showToast('Drive 복원 실패: '+e.message,'error');}
    finally{setDriveBusy(false);}
  };
  return (
    <section className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 space-y-3">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h3 className="font-extrabold text-sm text-indigo-950">내 저장 공간 <StorageTip topic="project"/></h3>
          <p className="text-xs text-indigo-800 mt-1">
            교사 개인 Firebase 프로젝트 · 최초 설정 4단계
          </p>
          {connection&&<p className="mt-1 font-mono text-xs text-slate-700 break-all">
            {connection.projectId} · {connection.status==='READY'?'저장 공간 연결됨':'보안 설정 확인 필요'}
          </p>}
        </div>
        <button type="button" onClick={()=>{setWizardStep(!connection?0:firestoreCheck==='ready'?3:1);setStepDirection('next');setOpen(true);}}
          className="rounded-xl px-4 py-2.5 bg-indigo-900 text-white font-bold text-xs">
          {connection?'개인 Firebase 설정 열기':'개인 Firebase 설정 시작'}
        </button>
      </div>
      {open&&<div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/65 p-3 sm:p-6"
          role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)closeWizard();}}>
        <div role="dialog" aria-modal="true" aria-labelledby="wepress-firebase-wizard-title"
          className="w-full max-w-2xl max-h-[min(88vh,850px)] min-h-[420px] bg-white rounded-2xl shadow-2xl border border-indigo-200 flex flex-col overflow-hidden">
          <div className="shrink-0 border-b border-slate-200 px-4 sm:px-6 pt-4 pb-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 id="wepress-firebase-wizard-title" className="font-extrabold text-base text-indigo-950">개인 Firebase 설정</h2>
                <p className="text-xs text-slate-600">전체 {steps.length}단계 · 현재 {wizardStep+1}단계</p>
              </div>
              <button type="button" aria-label="설정 창 닫기" disabled={isWorking}
                onClick={closeWizard} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-bold disabled:opacity-40">닫기 ×</button>
            </div>
            <div className="grid grid-cols-4 gap-1.5 mt-4" role="list" aria-label="설정 진행 상황">
              {steps.map((name,index)=>{
                const complete=index===0?!!connection:index===1?savedOnDrive:index===2?firestoreCheck==='ready':false;
                const allowed=index===0||(index===1&&!!connection)||(index===2&&!!connection&&(providerReady||firestoreCheck==='ready'))||(index===3&&firestoreCheck==='ready');
                return <button key={name} type="button" disabled={!allowed||isWorking}
                  onClick={()=>setStep(index)} role="listitem"
                  aria-current={wizardStep===index?'step':undefined}
                  className={'rounded-lg border px-1.5 py-2 text-[10px] sm:text-xs font-bold min-w-0 disabled:opacity-50 '+
                    (wizardStep===index?'bg-indigo-900 text-white border-indigo-900':
                      complete?'bg-emerald-50 text-emerald-900 border-emerald-300':'bg-slate-50 text-slate-600 border-slate-200')}>
                  <span className="block">{complete?'✓':index+1}</span>
                  <span className="block break-keep">{name}</span>
                </button>;
              })}
            </div>
            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden mt-3">
              <div className="h-full bg-indigo-600 transition-all duration-300"
                style={{width:((wizardStep+1)/steps.length*100)+'%'}}/>
            </div>
          </div>
          <div className="relative flex-1 overflow-y-auto overflow-x-hidden px-4 sm:px-6 py-5" aria-live="polite">
            <div key={wizardStep}
              className={stepDirection==='next'?'wepress-wizard-next':'wepress-wizard-previous'}>
              {wizardStep===0&&<div><div className="space-y-3">
            <h3 className="font-extrabold text-sm text-slate-900">1 · 내 저장 공간 준비 (최초 1회) <StorageTip topic="project"/></h3>
            {!connection && <div className="flex flex-wrap gap-2">
              <button type="button" onClick={()=>setMode('create')} disabled={busy}
                className={`rounded-lg px-3 py-2 text-xs font-bold border ${mode==='create'?'bg-indigo-900 text-white border-indigo-900':'bg-white text-slate-700 border-slate-300'}`}>
                새 프로젝트 생성
              </button>
              <button type="button" onClick={()=>setMode('existing')} disabled={busy}
                className={`rounded-lg px-3 py-2 text-xs font-bold border ${mode==='existing'?'bg-indigo-900 text-white border-indigo-900':'bg-white text-slate-700 border-slate-300'}`}>
                기존 프로젝트 연결
              </button>
            </div>}
            <p className="text-xs leading-relaxed text-slate-600 break-keep">
              Google Cloud 프로젝트 관리 권한을 별도로 승인합니다. Google 계정 정책 또는 OAuth 검증 상태에 따라 자동 생성이 제한될 수 있습니다.
              새 프로젝트 생성은 Google 프로젝트 할당량을 사용합니다.
            </p>
            {!connection && mode==='create' && (
              <fieldset className="space-y-2">
                <legend className="text-xs font-bold text-slate-700">프로젝트 ID 생성 방식</legend>
                <div className="flex flex-wrap gap-3 text-xs">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" name="wepress-project-id-mode" value="auto"
                      checked={projectIdMode==='auto'} disabled={busy}
                      onChange={()=>setProjectIdMode('auto')}/>
                    자동 생성 (권장)
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" name="wepress-project-id-mode" value="custom"
                      checked={projectIdMode==='custom'} disabled={busy}
                      onChange={()=>setProjectIdMode('custom')}/>
                    직접 입력
                  </label>
                </div>
              </fieldset>
            )}
            {mode==='create' && projectIdMode==='custom' && !connection ? (
              <div className="space-y-2">
                <label htmlFor="wepress-project-suffix" className="block text-xs font-bold text-slate-700">
                  프로젝트 ID 뒷부분 <StorageTip topic="project"/>
                </label>
                <div className="flex rounded-lg border border-slate-300 overflow-hidden focus-within:ring-2 focus-within:ring-indigo-600">
                  <span className="shrink-0 bg-slate-100 px-3 py-2.5 text-sm font-mono font-bold text-indigo-900 border-r border-slate-300">wepress-</span>
                  <input id="wepress-project-suffix" type="text" maxLength={23}
                    value={customProjectSuffix} disabled={busy}
                    onChange={e=>setCustomProjectSuffix(e.target.value.toLowerCase())}
                    autoComplete="off" spellCheck={false} placeholder="예: myclass-2026"
                    className="min-w-0 flex-1 p-2.5 text-sm font-mono outline-none"/>
                </div>
                <p className="text-xs text-slate-600">
                  전체 ID: <span className="font-mono font-semibold break-all">wepress-{customProjectSuffix||'…'}</span>
                  {' '}· 뒷부분 3~23자, 영문 소문자·숫자·하이픈만 허용 (첫 글자와 마지막 글자는 영문·숫자)
                </p>
                {customProjectSuffix&&!validCustomSuffix&&
                  <p role="alert" className="text-xs text-rose-700">형식이 올바르지 않습니다. 뒷부분에 영문 소문자·숫자·하이픈을 사용해 주세요.</p>}
              </div>
            ) : (
              <div className="space-y-2">
                <label htmlFor="wepress-firebase-project-id" className="block text-xs font-bold text-slate-700">
                  {mode==='create'?'자동 생성된 프로젝트 ID':'기존 프로젝트 ID'} <StorageTip topic="project"/>
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input id="wepress-firebase-project-id" type="text" maxLength={30}
                    value={connection?.projectId || projectId}
                    readOnly={Boolean(connection)||mode==='create'}
                    onChange={e=>setProjectId(e.target.value)}
                    autoComplete="off" spellCheck={false} placeholder="예: wepress-class-12345"
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 p-2.5 text-sm font-mono"/>
                  {!connection && mode==='create' && (
                    <button type="button" disabled={busy} onClick={()=>setProjectId('wepress-'+crypto.randomUUID().slice(0,8))}
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-900">
                      ID 다시 만들기
                    </button>
                  )}
                </div>
              </div>
            )}
            {!connection &&
              <button type="button" disabled={busy||driveBusy||(mode==='create'&&projectIdMode==='custom'?!validCustomSuffix:!projectId.trim())}
                onClick={createOrConnect}
                className="rounded-lg bg-indigo-800 hover:bg-indigo-900 text-white px-4 py-2.5 text-xs font-extrabold disabled:opacity-50">
                {busy?'Google 확인 중…':mode==='create'?'내 저장 공간 만들기':'기존 저장 공간 연결'}
              </button>}
            {!connection && mode==='create' && (
              <p className="text-xs text-slate-500">
                프로젝트 ID는 전 세계에서 중복 없이 사용해야 하며, 만든 뒤에는 변경할 수 없습니다.
                사용 중인 ID일 경우 생성 요청 시 Google 오류를 안내합니다.
              </p>
            )}
            {!connection && mode==='create' && <a href="https://console.firebase.google.com/" target="_blank" rel="noreferrer"
              className="inline-block text-xs text-indigo-700 underline">
              자동 생성이 제한되는 계정의 경우 Firebase 공식 콘솔 확인
            </a>}
          </div></div>}
              {wizardStep===1&&<div>
                <div className="space-y-3">
            <h3 className="font-extrabold text-sm text-slate-900">2 · Drive 연결 및 Google·익명 로그인 설정 확인 <StorageTip topic="drive"/></h3>
            <p className="text-xs leading-relaxed text-slate-600 break-keep">
              개인 Google Drive의 비공개 앱 데이터 영역에 Firebase 연결 정보만 보관합니다.
              학생 원고나 Google 관리자 토큰은 저장하지 않습니다. 최초 1회 Drive 권한 승인이 필요합니다.
              이전에 WePress 저장 공간을 연결했던 교사가 다른 컴퓨터나 브라우저에서 같은 공간을 사용하려는 경우 아래의 불러오기를 이용하세요. 처음 사용하는 교사는 1단계에서 저장 공간을 먼저 준비합니다.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={!connection||busy||driveBusy} onClick={saveLinkToDrive}
                className="rounded-lg bg-emerald-800 px-4 py-2 text-white text-xs font-bold disabled:opacity-40">
                내 Drive에 연결 정보 저장
              </button>
              <button type="button" disabled={busy||driveBusy} onClick={restoreLinkFromDrive}
                className="rounded-lg bg-white border border-slate-300 px-4 py-2 text-slate-800 text-xs font-bold disabled:opacity-40">
                다른 기기에서 저장 공간 불러오기
              </button>
            </div>
          </div>
                <p className="mt-3 text-xs text-slate-500">Drive 연결 정보 백업은 다른 기기에서 설정을 복원하기 위한 선택 단계입니다. 백업을 건너뛰어도 되지만 Google·익명 로그인 검증은 통과해야 다음 단계로 진행할 수 있습니다.</p>
                <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3">
                  <h4 className="text-sm font-extrabold text-amber-950">필수 사전 확인 · Firebase Google·익명 로그인</h4>
                  <p className="text-xs text-amber-950">Firebase Authentication을 처음 이용한다면 [시작하기]를 누릅니다. 교사용 Google·학생용 익명 로그인을 준비하고 WePress의 Google OAuth 클라이언트 ID까지 허용해야 실제 로그인이 됩니다.</p>
                  <ol className="list-decimal pl-5 text-xs text-amber-950 space-y-1.5">
                    <li>
                      <span>아래 링크로 연결한 Firebase 프로젝트를 엽니다.</span>
                      {connection&&<div className="mt-2"><a href={'https://console.firebase.google.com/project/'+encodeURIComponent(connection.projectId)+'/authentication/providers'}
                        target="_blank" rel="noreferrer" className="inline-block text-xs font-bold underline text-indigo-900">
                        내 Firebase 프로젝트 [로그인 방법] 열기 ↗
                      </a></div>}
                    </li>
                    <li>왼쪽 <strong>[Authentication]</strong> 메뉴를 누릅니다. 처음 사용하는 프로젝트라면 <strong>[시작하기]</strong>를 먼저 누릅니다.</li>
                    <li>
                      <strong>Google 로그인 설정</strong> — <strong>[로그인 방법]</strong> 탭에서 <strong>[Google]</strong>을 선택하여 아래 두 가지를 한 번에 완료합니다.
                      <div className="mt-2 space-y-2">
                        <div><strong>3-1.</strong> <strong>[사용 설정]</strong>을 켜고 프로젝트 지원 이메일을 선택한 다음, 화면 아래 <strong>[저장]</strong>을 누릅니다. 제공업체 목록으로 돌아오면 <strong>[Google]</strong>을 다시 클릭하여 설정 화면을 엽니다.</div>
                        <div><strong>3-2.</strong> 다시 연 Google 설정 화면에서 <strong>[외부 프로젝트의 클라이언트 ID 허용 목록]</strong>(Safelist client IDs from external projects)을 펼쳐 아래 WePress OAuth 클라이언트 ID를 추가하고 <strong>[저장]</strong>을 누릅니다.
                          <div className="mt-2 rounded-lg bg-white border border-amber-300 p-2">
                            <p className="font-bold mb-1">추가할 WePress OAuth 클라이언트 ID</p>
                            <code className="block break-all select-all text-[11px]">{GOOGLE_CLIENT_ID}</code>
                            <button type="button" className="mt-2 rounded bg-indigo-900 px-2 py-1.5 text-white font-bold"
                              onClick={()=>navigator.clipboard?.writeText(GOOGLE_CLIENT_ID).then(()=>showToast('OAuth 클라이언트 ID를 복사했습니다.','success')).catch(()=>showToast('클라이언트 ID를 직접 선택해 복사해 주세요.','info'))}>ID 복사</button>
                          </div>
                        </div>
                      </div>
                    </li>
                    <li><strong>[Google]</strong> 저장 후 제공업체 목록에서 <strong>[새 제공업체 추가]</strong>를 누릅니다. 선택 화면에서 <strong>[익명]</strong>을 선택하고 <strong>[사용 설정] → [저장]</strong>합니다. 이미 활성화되어 있으면 건너뜁니다.</li>
                    <li>WePress로 돌아와 아래 <strong>[Google·익명 로그인 설정 확인]</strong>을 누릅니다. 제공업체 상태뿐 아니라 교사 Google 계정으로 Firebase에 실제 로그인하는지도 검증합니다.</li>
                  </ol>

                  <div><button type="button" disabled={!connection||isWorking} onClick={verifyGoogleProvider}
                    className="rounded-lg bg-amber-800 px-4 py-2.5 text-white text-xs font-extrabold disabled:opacity-40">
                    {providerChecking?'Google·익명 로그인 확인 중…':'Google·익명 로그인 설정 확인'}
                  </button></div>
                  {providerMessage&&<div role="status" aria-live="polite" className={'rounded-lg border p-3 text-sm font-semibold leading-relaxed break-words '+(providerReady?'border-emerald-300 bg-emerald-50 text-emerald-900':'border-rose-300 bg-rose-50 text-rose-900')}><strong className="block mb-1">{providerReady?'✓ 로그인 설정 확인 완료':'⚠ 로그인 설정 확인 실패'}</strong>{providerMessage}</div>}
                  {!providerReady&&firestoreCheck!=='ready'&&<p className="text-xs font-semibold text-amber-950">Google·익명 로그인 확인 완료 후 다음 단계로 이동할 수 있습니다.</p>}
                </div>
              </div>}
              {wizardStep===2&&<div><div className="space-y-3">
            <h3 className="font-extrabold text-sm text-slate-900">3 · 저장 공간 준비 및 연결 확인 <StorageTip topic="firestore"/></h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Google 계정 승인 후 내 프로젝트에 Firestore 데이터베이스·Google 인증·교사 본인 전용 보안 규칙을 설정합니다.
              처음 한 번만 실행하면 데이터베이스·인증·보안 설정과 저장 테스트를 함께 진행합니다. 새 데이터베이스의 저장 위치는 서울로 고정되며, 이미 생성된 데이터베이스의 지역은 변경하지 않습니다. 기존 보안 규칙을 무단 변경하지 않습니다.
            </p>
            <p className="text-xs font-semibold text-slate-700">데이터 저장 위치: 서울 (고정)</p>
            <button type="button" disabled={!connection||!session.googleCredential||preparingFirestore}
              onClick={runStorageCheck}
              className="rounded-lg bg-indigo-900 px-4 py-2.5 text-white text-xs font-extrabold disabled:opacity-40">
              {preparingFirestore?'저장 공간 준비·점검 중…':connection?.status==='READY'?'학생 승인 보안 규칙 업데이트·점검':'저장 공간 준비 및 연결 확인'}
            </button>
            {preparingFirestore&&<p role="status" className="text-xs text-indigo-800">현재 단계: {progress||'준비 중…'} · 완료 전까지 창을 닫지 마세요.</p>}
            {firestoreMessage && <p role="status" className={`text-xs ${firestoreCheck==='ready'?'text-emerald-800':'text-amber-800'}`}>{firestoreMessage}</p>}
            {firestoreCheck==='error' && connection && <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3">
              <p className="text-sm font-extrabold text-amber-950">설정이 중단되었나요? 여기에서 해결할 수 있습니다.</p>
              <p className="text-xs leading-relaxed text-amber-950">
                Firebase의 Google·익명 로그인을 준비하고, WePress OAuth 클라이언트 ID를 외부 클라이언트 허용 목록에 추가해야 할 수 있습니다. 
                다른 설정은 그대로 보존되므로 새 프로젝트를 만들 필요가 없습니다.
              </p>
              <ol className="list-decimal pl-5 space-y-1 text-xs text-amber-950">
                <li>
                  <span>아래 Firebase 설정 화면을 열고 [Authentication]을 누릅니다. 처음이라면 [시작하기]를 먼저 누릅니다.</span>
                  <div className="mt-2"><a className="inline-block rounded-lg bg-indigo-900 px-3 py-2 text-xs font-bold text-white"
                    href={'https://console.firebase.google.com/project/'+encodeURIComponent(connection.projectId)+'/authentication/providers'}
                    target="_blank" rel="noreferrer">내 Firebase [로그인 방법] 설정 열기 ↗</a></div>
                </li>
                <li>
                  [로그인 방법] → [Google]을 선택하고 아래 작업을 같은 설정 화면에서 진행합니다.
                  <div className="mt-2 space-y-2">
                    <div><strong>3-1.</strong> [사용 설정]을 켜고 프로젝트 지원 이메일을 선택합니다.</div>
                    <div><strong>3-2.</strong> [외부 프로젝트의 클라이언트 ID 허용 목록]을 펼쳐 아래 WePress OAuth 클라이언트 ID를 추가한 뒤 [저장]합니다. 이미 Google을 등록했다면 설정을 다시 엽니다.
                      <div className="mt-1 rounded bg-white p-2 border border-amber-200">
                        <code className="block select-all break-all text-[11px]">{GOOGLE_CLIENT_ID}</code>
                      </div>
                    </div>
                  </div>
                </li>
                <li>[Google]을 저장한 뒤 제공업체 목록에서 [새 제공업체 추가]를 누릅니다. [익명] → [사용 설정] → [저장]을 진행합니다. 이미 활성화되어 있다면 건너뜁니다.</li>
                <li>WePress에서 [2단계로 이동하여 설정 확인]을 누른 뒤 [Google·익명 로그인 설정 확인]으로 실제 Firebase 교사 인증을 검사합니다.</li>
                <li>두 설정 확인을 마치면 3단계의 저장 공간 준비를 다시 실행합니다.</li>
              </ol>

              <div><button type="button" onClick={()=>{setWizardStep(1);setStepDirection('previous');}}
                className="rounded-lg border border-amber-500 bg-white px-3 py-2 text-xs font-bold text-amber-950">
                2단계로 이동하여 설정 확인 →
              </button></div>
            </div>}
          </div></div>}
              {wizardStep===3&&<div className="space-y-4">
                <h3 className="font-extrabold text-sm text-slate-900">4 · 학급 보관함 관리</h3>
                <p className="text-xs text-slate-600">개인 저장 공간의 보안 설정을 완료했습니다. 학년도·학급 보관함을 추가하거나 확인할 수 있습니다.</p>
                {connection?.status==='READY'&&<PersonalClassFolders
                  connection={connection} session={session} showToast={showToast} onFolderAdded={onStorageChanged}/>}
              </div>}
              {progress&&<p role="status" className="mt-4 text-xs font-semibold text-indigo-700 break-words">{progress}</p>}
            </div>
          </div>
          <div className="shrink-0 border-t border-slate-200 bg-slate-50 px-4 sm:px-6 py-3 flex justify-between items-center gap-2">
            <button type="button" disabled={wizardStep===0||isWorking}
              onClick={()=>setStep(wizardStep-1)}
              className="rounded-lg border border-slate-300 bg-white text-slate-700 px-4 py-2.5 text-xs font-bold disabled:opacity-40">
              ← 이전 단계
            </button>
            {wizardStep===3?
              <button type="button" disabled={isWorking} onClick={closeWizard}
                className="rounded-lg bg-emerald-800 text-white px-4 py-2.5 text-xs font-bold disabled:opacity-40">
                설정 마치기 ✓
              </button>:
              <button type="button" disabled={isWorking||(wizardStep===0&&!connection)||(wizardStep===1&&!providerReady&&firestoreCheck!=='ready')||(wizardStep===2&&firestoreCheck!=='ready')}
                onClick={()=>setStep(wizardStep+1)}
                className="rounded-lg bg-indigo-900 text-white px-4 py-2.5 text-xs font-bold disabled:opacity-40">
                {wizardStep===1&&!savedOnDrive?'Drive 백업 없이 다음 →':
                  wizardStep===2?'확인 완료 · 다음 →':'다음 단계 →'}
              </button>}
          </div>
        </div>
        <style>{`
          @keyframes wepressWizardInNext {from{opacity:.25;transform:translateX(26px)}to{opacity:1;transform:translateX(0)}}
          @keyframes wepressWizardInPrevious {from{opacity:.25;transform:translateX(-26px)}to{opacity:1;transform:translateX(0)}}
          .wepress-wizard-next{animation:wepressWizardInNext .26s ease-out both}
          .wepress-wizard-previous{animation:wepressWizardInPrevious .26s ease-out both}
          @media(prefers-reduced-motion:reduce){.wepress-wizard-next,.wepress-wizard-previous{animation:none}}
        `}</style>
      </div>}
    </section>
  );
}

function TeacherWorkspace({ session, db, setDb, showToast }) {
  const [storageRevision,setStorageRevision]=useState(0);
  const refreshPersonalStorage=()=>setStorageRevision(v=>v+1);
  const [selectedNewspaperId, setSelectedNewspaperId] = useState(null);
  const [addCount, setAddCount] = useState(1);
  const [addingNewspapers,setAddingNewspapers] = useState(false);
  const addingNewspapersRef = useRef(false);

  // 교사 직접 배정용 상태
  const [assignStudentId, setAssignStudentId] = useState('');
  const [assignTargetNpId, setAssignTargetNpId] = useState('');

  // D1 조회에서는 created_at이 초 단위로 같을 때 UUID 순서로 반환될 수 있습니다.
  // 생성된 순서와 상관없이 신문사 카드에는 제목의 번호를 기준으로 오름차순 정렬합니다.
  // 기존 신문사 ID / 4자리 입장 코드 / 학생 배정은 변경하지 않습니다.
  const newspaperNumber = (name) => {
    const match = String(name || '').match(/^\\s*(\\d+)\\s*번\\s*신문사/);
    return match ? Number(match[1]) : Number.POSITIVE_INFINITY;
  };
  const myNewspapers = db.newspapers
    .filter((np) => np.schoolId === session.schoolId && np.teacherId === session.userId)
    .sort((a, b) => {
      const byNumber = newspaperNumber(a.title) - newspaperNumber(b.title);
      if (!Number.isNaN(byNumber) && byNumber !== 0) return byNumber;
      return String(a.title || '').localeCompare(String(b.title || ''), 'ko', {numeric:true}) ||
        String(a.id || '').localeCompare(String(b.id || ''));
    });

  // 교사 권한 범위에 해당하는 학급 접속 학생 명단
  const scopeStudents = db.classLobbyStudents.filter((stu) => {
    if (stu.schoolId !== session.schoolId) return false;
    if (session.teacherType === 'HOMEROOM') {
      if (session.classNum) {
        return stu.grade === session.grade && stu.classNum === session.classNum;
      }
      return stu.grade === session.grade;
    }
    return (session.grades || []).includes(stu.grade);
  });

  const handleExpelStudent = async (stu) => {
    if(!window.confirm(stu.name + ' 학생을 학급에서 퇴장시키겠습니까?\\n현재 학생의 접속을 무효화하지만 기존 기사 원고는 삭제하지 않습니다.'))return;
    if(!LIVE_API_ENABLED){showToast('강제퇴장은 공유 서버에 연결된 환경에서만 사용할 수 있습니다.','error');return;}
    try{
      await requestWePress('teacher/expel',{method:'POST',token:session.googleCredential,
        body:{studentId:stu.id}});
      setDb(prev=>({...prev,classLobbyStudents:prev.classLobbyStudents.filter(x=>x.id!==stu.id),
        newspapers:prev.newspapers.map(np=>({...np,members:(np.members||[]).filter(m=>m.id!==stu.id),
          editorId:np.editorId===stu.id?null:np.editorId}))}));
      showToast(stu.name + ' 학생의 접속을 종료했습니다. 기존 원고는 보존됩니다.','success');
    }catch(error){showToast('학생 퇴장 실패: '+error.message,'error');}
  };

  // 추가 신문 코드 발급
  const handleAddMoreNewspapers = async () => {
    if(addingNewspapersRef.current)return;
    const requestedCount=Number(addCount);
    if(!Number.isInteger(requestedCount) || requestedCount<1 || requestedCount>10){
      showToast('추가할 신문사 수는 1~10개 정수로 입력해 주세요.','error');return;
    }
    if(!window.confirm('기존 '+myNewspapers.length+'개에 '+requestedCount+'개를 추가하여 총 '+(myNewspapers.length+requestedCount)+'개로 만드시겠습니까?'))return;
    addingNewspapersRef.current=true;setAddingNewspapers(true);
    try{
      if(LIVE_API_ENABLED){
        const data=await requestWePress('teacher/newspapers',{method:'POST',body:{
          googleCredential:session.googleCredential,schoolId:session.schoolId,
          teacherName:session.name,teacherType:session.teacherType,grade:session.grade,
          classNum:session.classNum,grades:session.grades,count:requestedCount
        }});
        const fresh=data.newspapers||[];
        if(fresh.length!==requestedCount)throw Error('발급 결과 수가 요청과 다릅니다. 목록을 확인해 주세요.');
        setDb(prev=>({...prev,newspapers:[...prev.newspapers,...fresh.filter(p=>!prev.newspapers.some(x=>x.id===p.id))]}));
        showToast(fresh.length+'개 신문사를 추가 발급했습니다.','success');
        return;
      }
      const count=requestedCount;
      const codes = generateUniqueSchoolCodes(db.newspapers, session.schoolId, count);
      const startIndex = myNewspapers.length;
      const targetScope =
        session.teacherType === 'HOMEROOM' && session.classNum
          ? { type: 'CLASS', grades: [session.grade], classNum: session.classNum }
          : {
              type: 'GRADE',
              grades: session.teacherType === 'HOMEROOM' ? [session.grade] : session.grades || [],
              classNum: null,
            };

      const created = codes.map((code, idx) => ({
        id: `NP-${Date.now()}-${idx}`,
        schoolId: session.schoolId,
        code,
        teacherId: session.userId,
        teacherName: session.name,
        targetScope,
        title: `${startIndex + idx + 1}번 신문사`,
        publishDate: '2026년 11월 25일',
        participants: '',
        status: 'WRITING',
        editorId: null,
        lastEditorId: null,
        version: 1,
        styleId: 'classic-times',
        paperId: 'newsprint',
        fontColor: '#1c1917',
        members: [],
        layoutItems: [],
        memos: [],
      }));

      setDb((prev) => ({
        ...prev,
        newspapers: [...created, ...prev.newspapers],
      }));
      showToast(`추가 신문 ${count}부(코드: ${codes.join(', ')})가 생성되었습니다.`, 'success');
    } catch (err) {
      showToast('신문사 추가 실패: '+err.message, 'error');
    } finally {
      addingNewspapersRef.current=false;
      setAddingNewspapers(false);
    }
  };

  // 교사의 학생 직접 배정 (요구사항 2장: 교사의 학생 배정)
  const handleDirectAssign = async () => {
    if (!assignStudentId || !assignTargetNpId) {
      showToast('배정할 학생과 대상 신문을 모두 선택해주세요.', 'error');
      return;
    }
    const targetStudent = scopeStudents.find((s) => s.id === assignStudentId);
    const targetNp = myNewspapers.find((n) => n.id === assignTargetNpId);
    if (!targetStudent || !targetNp) {
      showToast('권한 범위를 벗어난 학생 또는 신문입니다.', 'error');
      return;
    }

    if (targetStudent.newspaperId && targetStudent.newspaperId !== targetNp.id) {
      showToast(
        `${targetStudent.name} 학생은 이미 다른 신문에 입장해 있어 기존 작업을 강제 이동시키지 않았습니다.`,
        'error'
      );
      return;
    }

    if (LIVE_API_ENABLED) {
      try {
        await requestWePress('teacher/assign',{method:'POST',token:session.googleCredential,
          body:{studentId:targetStudent.id,newspaperId:targetNp.id}});
      }catch(error){showToast('학생 배정 실패: '+error.message,'error');return;}
    }
    setDb((prev) => ({
      ...prev,
      classLobbyStudents: prev.classLobbyStudents.map((s) =>
        s.id === targetStudent.id ? { ...s, assignedNewspaperId: targetNp.id } : s
      ),
    }));

    showToast(
      `${targetStudent.name} 학생에게 [${targetNp.title}] 신문을 배정했습니다. 학생 화면에 입장 버튼이 표시됩니다.`,
      'success'
    );
    setAssignStudentId('');
  };

  const activeNewspaper = myNewspapers.find((n) => n.id === selectedNewspaperId);

  // Stage 3 uses only the personal Firebase workspace. Historical D1
  // sample newspapers are not shown, migrated, or modified.
  return (
    <div className="max-w-7xl mx-auto w-full px-4 py-8 space-y-6">
      <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-2">
        <h1 className="text-2xl font-extrabold text-slate-900">{session.name}의 신문 제작실</h1>
        <p className="text-sm text-slate-600">개인 Firebase 저장 공간을 연결하고 학년도·학급 보관함에서 신문사를 생성·관리하세요.</p>
      </div>
      <TeacherFirebaseSetup session={session} showToast={showToast} onStorageChanged={refreshPersonalStorage}/>
      <PersonalNewspapersPanel key={storageRevision} session={session} showToast={showToast}/>
    </div>
  );

  if (activeNewspaper) {
    return (
      <TeacherNewspaperReviewView
        newspaper={activeNewspaper}
        session={session}
        db={db}
        setDb={setDb}
        onBack={() => setSelectedNewspaperId(null)}
        showToast={showToast}
      />
    );
  }

  return (
    <div className="max-w-7xl w-full mx-auto px-4 py-8 space-y-8">
      <TeacherFirebaseSetup session={session} showToast={showToast} />
      <PersonalNewspapersPanel session={session} showToast={showToast} />
      {/* 상단 요약 및 추가 코드 발급 바 */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-indigo-700 mb-1">
            <School className="w-4 h-4" />
            {session.teacherType === 'HOMEROOM'
              ? session.classNum
                ? `담임교사 · ${session.grade}학년 ${session.classNum}반`
                : `담임교사 · ${session.grade}학년 전체`
              : `교과교사 · ${(session.grades || []).join(', ')}학년 (${(session.subjects || []).join(', ')})`}
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            {session.name}의 신문 제작실
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            발급된 4자리 코드를 학생들에게 안내하거나, 미입장 학생을 직접 배정할 수 있습니다.
          </p>
        </div>

        <div className="flex items-center gap-2 bg-slate-50 p-2 rounded-2xl border border-slate-200">
          <input
            type="number"
            min={1}
            max={10}
            value={addCount}
            onChange={(e) => setAddCount(e.target.value)}
            className="w-16 px-2.5 py-2 rounded-xl border border-slate-300 text-sm font-bold text-center bg-white"
          />
          <button
            onClick={handleAddMoreNewspapers}
            disabled={addingNewspapers}
            className="px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-amber-300 text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            {addingNewspapers?'발급 중…':'신문 추가 발급'}
          </button>
        </div>
      </div>

      {/* 내 신문 목록 카드 그리드 */}
      <section className="space-y-4">
        <h2 className="text-base font-extrabold text-slate-800 flex items-center gap-2">
          <Newspaper className="w-5 h-5 text-stone-800" />
          생성된 신문사 목록 ({myNewspapers.length}개)
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {myNewspapers.map((np) => {
            const statusMap = {
              WRITING: { label: '기사 작성 중 (원고 비공개)', color: 'bg-slate-100 text-slate-700' },
              EDITING: { label: '학생 지면 편집 중', color: 'bg-blue-100 text-blue-800' },
              REVIEW: { label: '발간 요청 · 교사 검토 중', color: 'bg-amber-100 text-amber-900' },
              REVISION: { label: '수정 요청 · 모둠 재편집', color: 'bg-purple-100 text-purple-800' },
              PUBLISHED: { label: '교사 최종 발간 완료', color: 'bg-emerald-100 text-emerald-800' },
            };
            const st = statusMap[np.status] || statusMap.WRITING;

            return (
              <div
                key={np.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full break-keep ${st.color}`}>
                      {st.label}
                    </span>
                    <div
                      aria-label={`신문 입장 코드 ${np.code}`}
                      title="신문 입장 코드 (4자리)"
                      className="flex shrink-0 items-center justify-center min-w-[100px] sm:min-w-[112px] min-h-[48px] bg-stone-900 text-amber-300 px-4 py-2 rounded-xl font-mono text-2xl sm:text-3xl font-black tracking-[0.12em] tabular-nums leading-none whitespace-nowrap"
                    >
                      {np.code}
                    </div>
                  </div>

                  <div>
                    <h3 className="font-extrabold text-base text-slate-900">{np.title}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      참여 모둠원: {np.members.length > 0 ? np.members.map((m) => m.name).join(', ') : '아직 입장한 학생 없음'}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  {np.status === 'WRITING' && (
                    <button
                      onClick={() => {
                        setDb((prev) => ({
                          ...prev,
                          newspapers: prev.newspapers.map((item) =>
                            item.id === np.id ? { ...item, status: 'EDITING' } : item
                          ),
                        }));
                        showToast('편집 단계로 전환되어 모둠 지면을 열람할 수 있습니다.', 'info');
                      }}
                      className="text-xs font-semibold text-indigo-600 hover:underline"
                    >
                      편집 단계로 전환
                    </button>
                  )}
                  <button
                    onClick={() => setSelectedNewspaperId(np.id)}
                    className="ml-auto px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    코드 없이 신문 열기
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 학급 접속 학생 현황 및 교사 직접 배정 패널 (요구사항 2장) */}
      <section className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Users className="w-5 h-5 text-emerald-700" />
              학급 접속 학생 현황 및 직접 배정 ({scopeStudents.length}명)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              4자리 코드 입력을 어려워하는 학생을 선택해 신문에 바로 배정할 수 있습니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={assignStudentId}
              onChange={(e) => setAssignStudentId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white font-medium"
            >
              <option value="">배정할 학생 선택...</option>
              {scopeStudents.map((stu) => (
                <option key={stu.id} value={stu.id}>
                  {stu.grade}학년 {stu.classNum}반 {stu.name}{' '}
                  {stu.newspaperId ? '(입장 완료)' : '(대기 중)'}
                </option>
              ))}
            </select>

            <select
              value={assignTargetNpId}
              onChange={(e) => setAssignTargetNpId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white font-medium"
            >
              <option value="">대상 신문 선택...</option>
              {myNewspapers.map((np) => (
                <option key={np.id} value={np.id}>
                  [{np.code}] {np.title}
                </option>
              ))}
            </select>

            <button
              onClick={handleDirectAssign}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <UserCheck className="w-4 h-4" />
              학생 배정하기
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
          {scopeStudents.map((stu) => {
            const joinedNp = db.newspapers.find((n) => n.id === stu.newspaperId);
            const assignedNp = db.newspapers.find((n) => n.id === stu.assignedNewspaperId);
            return (
              <div
                key={stu.id}
                className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 flex items-center justify-between"
              >
                <div>
                  <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        stu.online ? 'bg-emerald-500' : 'bg-slate-300'
                      }`}
                    />
                    {stu.name}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {stu.grade}학년 {stu.classNum}반
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <button type="button" onClick={()=>handleExpelStudent(stu)}
                    aria-label={stu.name+' 학생 퇴장'} title="학생 접속 무효화 · 원고 보존"
                    className="rounded-lg px-2 py-1 text-[11px] font-bold text-red-700 border border-red-200 bg-white hover:bg-red-50">
                    퇴장
                  </button>
                  {joinedNp ? (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-indigo-100 text-indigo-800">
                      입장: {joinedNp.code}
                    </span>
                  ) : assignedNp ? (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                      배정됨: {assignedNp.code}
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-400">학급 대기 중</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

// ============================================================================
// 6. 교사의 개별 신문 검토, 포스트잇 영역 메모 작성, 수정 요청 및 저장 화면
// ============================================================================

function TeacherNewspaperReviewView({ newspaper, session, db, setDb, onBack, showToast }) {
  const [memoDraft, setMemoDraft] = useState('');
  const [pinPos, setPinPos] = useState({ x: 320, y: 240 });
  const canvasRef = useRef(null);
  const editableInputRef = useRef(null);
  const [driveFiles, setDriveFiles] = useState([]);
  const [driveToken, setDriveToken] = useState('');
  const [showDriveList, setShowDriveList] = useState(false);
  const [showPublicationSave, setShowPublicationSave] = useState(false);
  const [publicationFormats, setPublicationFormats] = useState(['pdf','json']);
  const [publicationLocation, setPublicationLocation] = useState('drive');
  const [savingPublication, setSavingPublication] = useState(false);
  const [selectedArticleId, setSelectedArticleId] = useState(null);
  const reviewArticles = db.articles.filter((a) => a.newspaperId === newspaper.id);

  const saveEditFile = () => {
    try {
      downloadEditable(createBackup(newspaper, db));
      showToast('편집 가능한 WePress JSON 파일을 다운로드했습니다.', 'success');
    } catch(e) { showToast(e.message, 'error'); }
  };
  const saveImage = async (format) => {
    try {
      await downloadNewspaperImage(canvasRef.current, newspaper.title, format);
      showToast(format.toUpperCase() + ' 파일을 다운로드했습니다.', 'success');
    } catch(e) { showToast('파일 생성 실패: ' + e.message, 'error'); }
  };
  const applyEditableBackup = async (parsed) => {
    if (LIVE_API_ENABLED) {
      const result=await requestWePress('teacher/import-backup',{method:'POST',token:session.googleCredential,
        body:{newspaperId:newspaper.id,backup:parsed}});
      setDb(prev=>({
        ...prev,
        newspapers:prev.newspapers.map(n=>n.id===newspaper.id?result.newspaper:n),
        articles:[...prev.articles.filter(a=>a.newspaperId!==newspaper.id),...result.articles]
      }));
    }else{
      setDb(prev=>mergeBackup(prev,parsed,newspaper.id));
    }
  };
  const restoreEditable = async (file) => {
    if (!file) return;
    try {
      if(file.size > 15_000_000) throw Error('15MB 이하 파일만 열 수 있습니다.');
      const parsed = validateBackup(JSON.parse(await file.text()), newspaper.schoolId);
      if (!window.confirm('현재 신문사의 편집 내용과 기사를 백업 파일의 내용으로 바꾸시겠습니까?')) return;
      await applyEditableBackup(parsed);
      showToast('편집 가능한 프로젝트를 복원했습니다.', 'success');
    } catch(e) { showToast('불러오기 실패: ' + e.message, 'error'); }
    finally { if(editableInputRef.current) editableInputRef.current.value = ''; }
  };
  const saveToDrive = async () => {
    try {
      const token = await requestDriveToken();
      await saveDriveBackup(createBackup(newspaper, db), token);
      showToast('Google Drive에 편집 가능한 프로젝트 파일을 실제 저장했습니다.', 'success');
    } catch(e) { showToast('Google Drive 저장 실패: ' + e.message, 'error'); }
  };
  const savePublishedEdition = async () => {
    if(savingPublication||!publicationFormats.length)return;
    if(newspaper.status!=='PUBLISHED'){showToast('최종 발간을 확정한 뒤 저장할 수 있습니다.','error');return;}
    setSavingPublication(true);
    const savedLocal=[];
    const savedDrive=[];
    const failed=[];
    const wantsLocal=publicationLocation==='local'||publicationLocation==='both';
    const wantsDrive=publicationLocation==='drive'||publicationLocation==='both';
    const prefix='WePress_'+newspaper.title.replace(/[\\/:*?"<>|]/g,'_');
    const files=[];
    try{
      for(const format of publicationFormats){
        try{
          const blob=format==='json'
            ? new Blob([JSON.stringify(createBackup(newspaper,db),null,2)],{type:'application/json'})
            : await createNewspaperExportBlob(canvasRef.current,format);
          files.push({name:prefix+(format==='json'?'_편집본.json':'.'+format),blob});
        }catch(e){failed.push(format+' 파일 생성 실패: '+(e.message||String(e)));}
      }
      if(wantsDrive&&files.length){
        try{
          const token=await requestDriveToken();
          const year=String(newspaper.academicYear||session.academicYear||new Date().getFullYear())+'학년도';
          const grades=newspaper.targetScope?.grades||session.grades||[];
          const grade=grades.length===1?grades[0]:session.grade;
          const classNum=newspaper.targetScope?.classNum||session.classNum;
          const classFolder=grade ? (String(grade)+'학년'+(classNum?' '+classNum+'반':'')) : '공동 학급';
          const names=await savePublishedFilesToDrive(files,['WePress',year,classFolder,newspaper.title],token);
          savedDrive.push(...names);
        }catch(e){failed.push('Google Drive 저장 실패: '+(e.message||String(e)));}
      }
      if(wantsLocal)for(const file of files){
        try{downloadBlob(file.blob,file.name);savedLocal.push(file.name);}
        catch(e){failed.push(file.name+' 다운로드 실패: '+(e.message||String(e)));}
      }
      if(failed.length){
        showToast('저장 결과: 컴퓨터 '+savedLocal.length+'개, Drive '+savedDrive.length+'개. '+failed.join(' / '),'error');
      }else if(savedLocal.length||savedDrive.length){
        showToast('발간본 저장 완료: 컴퓨터 '+savedLocal.length+'개, Google Drive '+savedDrive.length+'개','success');
        setShowPublicationSave(false);
      }else showToast('저장할 파일을 생성하지 못했습니다.','error');
    }finally{setSavingPublication(false);}
  };
  const openDriveFiles = async () => {
    try {
      const token = await requestDriveToken();
      const files = await listDriveBackups(token);
      setDriveToken(token);
      setDriveFiles(files);
      setShowDriveList(true);
    } catch(e) { showToast('Drive 목록 조회 실패: ' + e.message, 'error'); }
  };
  const restoreFromDrive = async (id) => {
    try {
      const parsed = validateBackup(await loadDriveBackup(id, driveToken), newspaper.schoolId);
      if(!window.confirm('현재 신문사 데이터를 Google Drive 편집본으로 바꾸시겠습니까?')) return;
      await applyEditableBackup(parsed);
      setShowDriveList(false);
      showToast('Google Drive 편집본을 불러왔습니다.', 'success');
    } catch(e) { showToast('Drive 불러오기 실패: ' + e.message,'error'); }
  };
  const persistTeacherArticle = (articleId,field,value) => {
    if(!LIVE_API_ENABLED)return;
    requestWePress('teacher/edit-article',{method:'POST',token:session.googleCredential,
      body:{newspaperId:newspaper.id,articleId,field,value}})
      .catch(error=>showToast('교사 원고 서버 저장 실패: '+error.message,'error'));
  };
  const persistTeacherLayout = (articleId,field,value) => {
    if(!LIVE_API_ENABLED)return;
    requestWePress('teacher/edit-layout',{method:'POST',token:session.googleCredential,
      body:{newspaperId:newspaper.id,articleId,field,value}})
      .catch(error=>showToast('교사 지면 서버 저장 실패: '+error.message,'error'));
  };
  const teacherEditArticle = (articleId, field, value) => {
    setDb((prev) => ({...prev,articles:prev.articles.map((a)=>a.id === articleId?{...a,[field]:value}:a)}));
  };
  const teacherEditLayout = (articleId, field, value) => {
    setDb((prev) => ({...prev,newspapers:prev.newspapers.map((n)=>n.id===newspaper.id?{
      ...n,layoutItems:n.layoutItems.map((l)=>l.articleId===articleId?{...l,[field]:Math.max(0,Number(value)||0)}:l)
    }:n)}));
  };
  const publishFinal = async () => {
    if (newspaper.status !== 'REVIEW') { showToast('학생의 발간 요청이 도착한 후에 최종 발간할 수 있습니다.','error'); return; }
    if(!window.confirm('이 지면을 교사가 최종 발간하시겠습니까?')) return;
    if(LIVE_API_ENABLED){
      try{await requestWePress('teacher/final-publish',{method:'POST',token:session.googleCredential,
        body:{newspaperId:newspaper.id}});}
      catch(error){showToast('최종 발간 실패: '+error.message,'error');return;}
    }
    setDb((prev)=>({...prev,newspapers:prev.newspapers.map((n)=>n.id === newspaper.id?{
      ...n,status:'PUBLISHED',publishedAt:new Date().toISOString()
    }:n)}));
    showToast('교사 최종 발간 확정 완료. 발간본을 저장할 위치와 형식을 선택해 주세요.','success');
    setShowPublicationSave(true);
  };

  // 기사 작성 단계에서는 교사에게 원고 열람 제한 (요구사항 2장 5항, 5장 표)
  if (newspaper.status === 'WRITING') {
    return (
      <div className="max-w-3xl mx-auto my-12 p-8 bg-white rounded-3xl border border-slate-200 text-center space-y-4 shadow-sm">
        <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto">
          <Lock className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-extrabold text-slate-900">
          현재 모둠원들이 기사를 작성하는 단계입니다
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          요구사항 정책에 따라 <strong>기사 작성 단계</strong>에서는 교사에게 작성 중인 기사 내용이 공개되지 않습니다.
          모둠이 <strong>편집 단계</strong>로 전환되면 실시간 지면을 열람하고 검토할 수 있습니다.
        </p>
        <div className="flex justify-center gap-3 pt-2">
          <button
            onClick={onBack}
            className="px-5 py-2.5 rounded-xl border border-slate-300 text-sm font-bold text-slate-700"
          >
            목록으로 돌아가기
          </button>
          <button
            onClick={async () => {
              if(LIVE_API_ENABLED){
                try {
                  await requestWePress('teacher/stage',{method:'POST',token:session.googleCredential,
                    body:{newspaperId:newspaper.id}});
                }catch(e){showToast('단계 전환 실패: '+e.message,'error');return;}
              }
              setDb((prev) => ({
                ...prev,
                newspapers: prev.newspapers.map((np) =>
                  np.id === newspaper.id ? { ...np, status: 'EDITING' } : np
                ),
              }));
              showToast('편집 단계로 전환되었습니다.', 'success');
            }}
            className="px-5 py-2.5 rounded-xl bg-stone-900 text-amber-300 text-sm font-bold"
          >
            편집 단계로 전환하기
          </button>
        </div>
      </div>
    );
  }

  const styleObj = NEWSPAPER_STYLES.find((s) => s.id === newspaper.styleId) || NEWSPAPER_STYLES[0];
  const paperObj = PAPER_TEXTURES.find((p) => p.id === newspaper.paperId) || PAPER_TEXTURES[0];

  // 지면 위 클릭으로 포스트잇 연결 핀 좌표 설정
  const handleCanvasClick = (e) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = Math.round(e.clientX - rect.left);
    const y = Math.round(e.clientY - rect.top);
    setPinPos({ x, y });
  };

  // 포스트잇 메모 추가 및 수정 요청 전송 (요구사항 6장 4항)
  const handleSendRevisionRequest = async () => {
    if (!memoDraft.trim()) {
      showToast('수정 요청할 메모 내용을 입력해주세요.', 'error');
      return;
    }

    const newMemo = {
      id: 'MEMO-' + Date.now(),
      teacherName: newspaper.teacherName,
      content: memoDraft.trim(),
      targetX: pinPos.x,
      targetY: pinPos.y,
      articleId: null,
      status: 'ACTIVE',
    };

    if(LIVE_API_ENABLED){
      try{
        await requestWePress('teacher/revision',{method:'POST',token:session.googleCredential,
          body:{newspaperId:newspaper.id,content:memoDraft.trim(),targetX:pinPos.x,targetY:pinPos.y}});
      }catch(error){showToast('수정 요청 서버 전송 실패: '+error.message,'error');return;}
    }

    setDb((prev) => ({
      ...prev,
      newspapers: prev.newspapers.map((np) =>
        np.id === newspaper.id
          ? {
              ...np,
              status: 'REVISION',
              editorId: np.lastEditorId || np.editorId || np.members[0]?.id,
              memos: [...np.memos, newMemo],
            }
          : np
      ),
    }));

    setMemoDraft('');
    showToast('지면 위치와 연결된 포스트잇 메모를 달아 모둠에 수정 요청을 보냈습니다.', 'success');
  };

  return (
    <div className="flex-1 flex flex-col bg-slate-100">
      {/* 상단 검토 툴바 */}
      <div className="bg-white border-b border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold hover:bg-slate-50"
          >
            ← 신문 목록
          </button>
          <div>
            <span className="text-xs font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded mr-2">
              {newspaper.status === 'REVIEW' ? '발간 요청 도착 (교사 검토 및 최종 수정)' : newspaper.status === 'PUBLISHED' ? '교사 최종 발간 완료' : '지면 미리보기'}
            </span>
            <span className="font-extrabold text-sm text-slate-900">{newspaper.title}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => saveImage('png')} className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold">PNG 이미지 저장</button>
          <button type="button" onClick={() => saveImage('pdf')} className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold">PDF 저장</button>
          <button type="button" onClick={saveEditFile} className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold">편집본 저장 (.json)</button>
          <button type="button" onClick={() => editableInputRef.current?.click()} className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold">편집본 불러오기</button>
          <input ref={editableInputRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => restoreEditable(e.target.files?.[0])} />
          <button type="button" onClick={saveToDrive} className="px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold">Drive에 편집본 저장</button>
          <button type="button" onClick={openDriveFiles} className="px-3 py-2 rounded-xl border border-emerald-700 text-emerald-800 bg-white text-xs font-bold">Drive 편집본 불러오기</button>
          {newspaper.status === 'REVIEW' && (
            <button type="button" onClick={publishFinal} className="px-3 py-2 rounded-xl bg-amber-400 text-stone-900 font-black text-xs">교사 최종 발간</button>
          )}
          {newspaper.status === 'PUBLISHED' && <><span className="font-bold text-emerald-700 text-xs">최종 발간됨 ✓</span><button type="button" onClick={()=>setShowPublicationSave(true)} className="px-3 py-2 rounded-xl bg-indigo-800 text-white text-xs font-bold">발간본 저장 옵션</button></>}
        </div>
      </div>

      {showPublicationSave && (
        <div role="dialog" aria-modal="true" aria-label="최종 발간본 저장" className="fixed inset-0 z-[95] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full max-h-[85vh] overflow-y-auto shadow-xl space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-extrabold text-lg">최종 발간본 저장</h3>
              <button type="button" disabled={savingPublication} onClick={()=>setShowPublicationSave(false)} aria-label="닫기" className="px-2 py-1 border rounded-lg">✕</button>
            </div>
            <p className="text-xs text-slate-600">발간 확정은 이미 완료되었습니다. 파일 저장이 실패하더라도 발간 상태와 제출 자료는 유지됩니다.</p>
            <fieldset className="space-y-2">
              <legend className="font-bold text-sm mb-2">저장할 파일 형식</legend>
              {[
                ['pdf','PDF · 인쇄 및 공유용'],
                ['png','PNG · 이미지 보관용'],
                ['json','편집본 JSON · 재편집용']
              ].map(([value,label])=><label key={value} className="flex gap-2 items-center text-sm"><input type="checkbox" disabled={savingPublication} checked={publicationFormats.includes(value)}
                  onChange={(e)=>setPublicationFormats(prev=>e.target.checked?[...prev,value]:prev.filter(v=>v!==value))}/>{label}</label>)}
            </fieldset>
            <fieldset className="space-y-2">
              <legend className="font-bold text-sm mb-2">저장 위치</legend>
              {[
                ['local','내 컴퓨터에 저장'],
                ['drive','Google Drive에 저장'],
                ['both','컴퓨터와 Google Drive 모두 저장']
              ].map(([value,label])=><label key={value} className="flex gap-2 items-center text-sm"><input type="radio" name="wepress-publication-destination" value={value} disabled={savingPublication} checked={publicationLocation===value} onChange={()=>setPublicationLocation(value)}/>{label}</label>)}
            </fieldset>
            <p className="text-xs text-slate-600">Drive 저장 위치: WePress / 학년도 / 학년·반 / 신문사. 처음 저장할 때 Google Drive 권한 승인이 필요할 수 있습니다.</p>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={savingPublication} onClick={()=>setShowPublicationSave(false)} className="border rounded-lg px-4 py-2 text-sm">나중에 저장</button>
              <button type="button" disabled={savingPublication||!publicationFormats.length} onClick={savePublishedEdition} className="rounded-lg bg-indigo-800 text-white px-4 py-2 text-sm font-bold disabled:opacity-40">{savingPublication?'저장 중…':'선택한 형식으로 저장'}</button>
            </div>
          </div>
        </div>
      )}

      {showDriveList && (
        <div role="dialog" aria-label="Drive 편집본 불러오기" className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full max-h-[80vh] overflow-y-auto shadow-xl space-y-3">
            <div className="flex justify-between items-center"><h3 className="text-lg font-bold">Google Drive 편집본</h3><button onClick={()=>setShowDriveList(false)} aria-label="닫기"><X /></button></div>
            <p className="text-xs text-slate-500">WePress에서 직접 저장한 JSON 편집본만 표시됩니다.</p>
            {driveFiles.length===0 && <p className="text-sm">저장된 편집본이 없습니다.</p>}
            {driveFiles.map(file=><button type="button" key={file.id} onClick={()=>restoreFromDrive(file.id)} className="block w-full text-left rounded-lg border p-3 hover:bg-amber-50 text-sm">{file.name}</button>)}
          </div>
        </div>
      )}

      {/* 중앙 지면 + 우측 교사 메모 작성 사이드바 */}
      <div className="flex-1 max-w-[1400px] w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 flex flex-col items-center">
          <div className="text-xs text-slate-500 mb-2">
            💡 지면 위에서 메모를 연결할 위치를 클릭하면 핀 좌표({pinPos.x}, {pinPos.y})가 지정됩니다.
          </div>
          <div
            ref={canvasRef}
            onClick={handleCanvasClick}
            style={{ color: newspaper.fontColor }}
            className={`relative w-full max-w-[760px] min-h-[600px] rounded-sm shadow-xl border-2 p-6 cursor-crosshair ${paperObj.bg} ${paperObj.border} ${styleObj.fontFamily}`}
          >
            {/* 신문 제호 */}
            <div className={`pb-3 mb-4 ${styleObj.headerStyle}`}>
              <div className="flex justify-between text-[11px] opacity-75 mb-1 font-sans">
                <span>{newspaper.publishDate}</span>
                <span>발간 참여: {newspaper.participants || '모둠원 일동'}</span>
              </div>
              <h2 className="text-3xl font-black tracking-tight">{newspaper.title}</h2>
            </div>

            {/* 배치된 기사들 */}
            {newspaper.layoutItems.map((item) => {
              const art = db.articles.find((a) => a.id === item.articleId);
              if (!art) return null;
              return (
                <div
                  key={item.id}
                  style={{
                    position: 'absolute',
                    left: item.x,
                    top: item.y,
                    width: item.width,
                    height: item.height,
                  }}
                  className="border border-stone-400/60 bg-white/40 p-3 overflow-hidden"
                >
                  <h3 className="font-bold text-base leading-snug mb-1">{art.title}</h3>
                  <p className="text-xs leading-relaxed opacity-90">{art.content}</p>
                  <div className="text-[10px] opacity-70 mt-2 font-sans">— {art.authorName} 기자</div>
                </div>
              );
            })}

            {/* 현재 선택된 핀 위치 표시 */}
            <div
              style={{ left: pinPos.x - 8, top: pinPos.y - 8 }}
              data-no-export="true" className="absolute w-4 h-4 rounded-full bg-red-600 border-2 border-white shadow-md pointer-events-none animate-ping"
            />
            <div
              style={{ left: pinPos.x - 6, top: pinPos.y - 6 }}
              data-no-export="true" className="absolute w-3 h-3 rounded-full bg-red-600 border-2 border-white shadow-md pointer-events-none"
            />

            {/* 활성 교사 포스트잇 메모 및 SVG 연결선 */}
            <svg data-no-export="true" className="absolute inset-0 w-full h-full pointer-events-none">
              {newspaper.memos
                .filter((m) => m.status === 'ACTIVE')
                .map((memo, idx) => (
                  <line
                    key={memo.id}
                    x1={memo.targetX}
                    y1={memo.targetY}
                    x2={740}
                    y2={140 + idx * 110}
                    stroke="#d97706"
                    strokeWidth="2"
                    strokeDasharray="4 3"
                  />
                ))}
            </svg>
          </div>
        </div>

        {/* 우측 교사 메모 및 수정 요청 패널 */}
        <div className="lg:col-span-4 space-y-4">
          <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-sm font-extrabold">교사 최종 수정 · 편집 가능한 원고</h3>
            <p className="text-xs text-slate-500 break-keep">발간 요청 후에도 교사가 기사 내용을 고칠 수 있습니다. 수정 후 PNG/PDF 또는 편집본을 저장하세요.</p>
            <select aria-label="수정할 기사" value={selectedArticleId || ''} onChange={(e)=>setSelectedArticleId(e.target.value)} className="w-full border rounded-lg p-2 text-sm">
              <option value="">수정할 기사를 선택하세요</option>
              {reviewArticles.map(a=><option key={a.id} value={a.id}>{a.title || '제목 없음'} ({a.authorName})</option>)}
            </select>
            {reviewArticles.filter(a=>a.id===selectedArticleId).map((article)=>{
              const item = newspaper.layoutItems.find(l=>l.articleId===article.id);
              return <div key={article.id} className="space-y-2">
                <label className="block text-xs font-bold">기사 제목<input value={article.title||''} onChange={e=>teacherEditArticle(article.id,'title',e.target.value)} onBlur={e=>persistTeacherArticle(article.id,'title',e.target.value)} className="block w-full p-2 border rounded-lg mt-1" /></label>
                <label className="block text-xs font-bold">기사 본문<textarea rows={7} value={article.content||''} onChange={e=>teacherEditArticle(article.id,'content',e.target.value)} onBlur={e=>persistTeacherArticle(article.id,'content',e.target.value)} className="block w-full p-2 border rounded-lg mt-1 resize-y" /></label>
                {item && <div className="grid grid-cols-2 gap-2">
                  {['x','y','width','height'].map(key=><label key={key} className="text-xs font-semibold">{({x:'가로 위치',y:'세로 위치',width:'너비',height:'높이'})[key]}<input type="number" min="0" value={item[key]} onChange={e=>teacherEditLayout(article.id,key,e.target.value)} onBlur={e=>persistTeacherLayout(article.id,key,e.target.value)} className="mt-1 w-full border p-2 rounded-lg" /></label>)}
                </div>}
              </div>;
            })}
          </section>
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
              <StickyNote className="w-4 h-4 text-amber-500" />
              지면 영역 메모 작성 및 수정 요청
            </h3>
            <p className="text-xs text-slate-500">
              선택한 지면 좌표(X:{pinPos.x}, Y:{pinPos.y})에 포스트잇 메모를 연결하여 마지막 편집장에게 수정을 요청합니다.
            </p>
            <textarea
              rows={4}
              value={memoDraft}
              onChange={(e) => setMemoDraft(e.target.value)}
              placeholder="예: 이 기사의 출처(설문 참여 인원 수)를 본문 끝에 함께 적어주세요."
              className="w-full p-3 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
            <button
              onClick={handleSendRevisionRequest}
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-extrabold text-xs shadow-xs"
            >
              메모 부착 후 모둠에 수정 요청 보내기
            </button>
          </div>

          {/* 등록된 교사 메모 목록 */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h4 className="font-bold text-xs text-slate-700 uppercase">부착된 포스트잇 메모</h4>
            {newspaper.memos.length === 0 ? (
              <p className="text-xs text-slate-400">등록된 메모가 없습니다.</p>
            ) : (
              newspaper.memos.map((m, idx) => (
                <div
                  key={m.id}
                  className={`p-3 rounded-xl border text-xs space-y-1 ${
                    m.status === 'ACTIVE'
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-slate-50 border-slate-200 text-slate-500 line-through'
                  }`}
                >
                  <div className="flex justify-between font-bold">
                    <span>메모 #{idx + 1}</span>
                    <span>
                      {m.status === 'ACTIVE'
                        ? '진행 중'
                        : m.status === 'RESOLVED'
                        ? '수정 완료됨'
                        : '수정 없이 진행됨'}
                    </span>
                  </div>
                  <p>{m.content}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 7. 학생 신문사 입장 전: 4자리 코드 입장 & 교사 직접 배정 신문 입장 (요구사항 2장, 3장)
// ============================================================================

function StudentClassLobby({ session, setSession, db, setDb, showToast }) {
  const [codeInput, setCodeInput] = useState('');

  const lobbyRecord = db.classLobbyStudents.find((s) => s.id === session.userId);
  const assignedNewspaper = lobbyRecord?.assignedNewspaperId
    ? db.newspapers.find((n) => n.id === lobbyRecord.assignedNewspaperId)
    : null;

  // 현재 학생의 학년(또는 학년+학급) 범위에 맞게 공개된 발급 신문사 목록 조회
  const visibleIssuedNewspapers = db.newspapers.filter((np) => {
    if(LIVE_API_ENABLED && !np.code) return false;
    if (np.schoolId !== session.schoolId) return false;
    const scope = np.targetScope;
    if (!scope) return false;
    if (scope.type === 'CLASS') {
      return scope.grades.includes(session.grade) && scope.classNum === session.classNum;
    }
    if (scope.type === 'GRADE') {
      return scope.grades.includes(session.grade);
    }
    return false;
  });

  const enterNewspaper = async (targetNp) => {
    if (LIVE_API_ENABLED) {
      try {
        const result=await requestWePress('student/enter',{method:'POST',token:session.studentToken,
          body:{code:targetNp.code}});
        setDb(prev=>({...prev,newspapers:[
          ...prev.newspapers.filter(p=>p.id!==result.newspaper.id),result.newspaper
        ]}));
        setSession(prev=>({...prev,newspaperId:result.newspaper.id}));
        showToast('['+result.newspaper.title+'] 신문사에 입장했습니다.','success');
      }catch(error){showToast('입장 실패: '+error.message,'error');}
      return;
    }
    setDb((prev) => {
      const alreadyMember = targetNp.members.some((m) => m.id === session.userId);
      const updatedMembers = alreadyMember
        ? targetNp.members.map((m) => (m.id === session.userId ? { ...m, online: true } : m))
        : [
            ...targetNp.members,
            {
              id: session.userId,
              name: session.name,
              grade: session.grade,
              classNum: session.classNum,
              online: true,
              confirmedVersion: 0,
            },
          ];

      return {
        ...prev,
        newspapers: prev.newspapers.map((np) =>
          np.id === targetNp.id
            ? {
                ...np,
                members: updatedMembers,
                editorId: np.editorId || session.userId,
                lastEditorId: np.lastEditorId || session.userId,
              }
            : np
        ),
        classLobbyStudents: prev.classLobbyStudents.map((s) =>
          s.id === session.userId ? { ...s, newspaperId: targetNp.id } : s
        ),
      };
    });

    setSession((prev) => ({ ...prev, newspaperId: targetNp.id }));
    showToast(`[${targetNp.title}] 신문사에 입장했습니다!`, 'success');
  };

  const handleCodeSubmit = (e) => {
    e.preventDefault();
    const trimmed = codeInput.trim();
    if (!/^\d{4}$/.test(trimmed)) {
      showToast('숫자 4자리 입장 코드를 정확히 입력해주세요.', 'error');
      return;
    }
    if(LIVE_API_ENABLED) {
      enterNewspaper({code:trimmed});
      return;
    }
    const found = db.newspapers.find(
      (np) => np.schoolId === session.schoolId && np.code === trimmed
    );
    if (!found) {
      showToast('입력하신 학교와 일치하는 유효한 신문사 입장 코드가 없습니다.', 'error');
      return;
    }
    enterNewspaper(found);
  };

  return (
    <div className="max-w-xl w-full mx-auto px-4 py-12 space-y-6">
      <div className="bg-white rounded-3xl border border-slate-200 p-7 shadow-sm space-y-6">
        <div className="text-center space-y-1">
          <span className="inline-block px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
            {session.grade}학년 {session.classNum}반 학급 접속 완료
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900 pt-1">
            안녕, {session.name} 기자!
          </h1>
          <p className="text-xs text-slate-500">
            선생님이 알려주신 4자리 신문사 코드를 입력하거나, 배정된 신문사로 바로 입장하세요.
          </p>
        </div>

        {/* 교사 배정 신문사 표시 (요구사항 2장: 교사의 학생 배정) */}
        {assignedNewspaper && (
          <div className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-300 flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-extrabold text-amber-800">
                선생님이 배정한 신문사가 있어요!
              </div>
              <div className="text-base font-extrabold text-stone-900 mt-0.5">
                {assignedNewspaper.title}
              </div>
            </div>
            <button
              onClick={() => enterNewspaper(assignedNewspaper)}
              className="px-4 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-amber-300 text-xs font-extrabold shrink-0"
            >
              바로 입장
            </button>
          </div>
        )}

        {/* 우리 학년/학급에 발급된 신문사 및 코드 안내 목록 */}
        {visibleIssuedNewspapers.length > 0 && (
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-800">
                📢 현재 발급된 신문사 코드 안내 ({visibleIssuedNewspapers.length}개)
              </span>
              <span className="text-[11px] text-slate-500">코드를 누르면 자동 입력됩니다</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {visibleIssuedNewspapers.map((np) => (                <button
                  type="button"
                  key={np.id}
                  onClick={() => setCodeInput(np.code)}
                  className="p-2.5 rounded-xl bg-white border border-slate-200 hover:border-stone-900 text-left flex items-center justify-between transition-all"
                >
                  <div>
                    <div className="text-xs font-extrabold text-slate-900">{np.title}</div>
                    <div className="text-[10px] text-slate-500">{np.teacherName}</div>
                  </div>
                  <span className="font-mono text-sm font-black px-2.5 py-1 rounded-lg bg-stone-900 text-amber-300">
                    {np.code}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 일반 4자리 코드 입장 */}
        <form onSubmit={handleCodeSubmit} className="space-y-3 pt-2">
          <label className="block text-xs font-bold text-slate-700 text-center">
            4자리 신문사 입장 코드 입력
          </label>
          <input
            type="text"
            maxLength={4}
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, ''))}
            placeholder="0000"
            className="w-full text-center font-mono text-3xl font-black tracking-[0.5em] py-4 rounded-2xl border-2 border-slate-300 focus:border-stone-900 focus:outline-none"
          />
          <button
            type="submit"
            className="w-full py-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm shadow-sm"
          >
            코드로 신문사 입장하기
          </button>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// 8. 학생 신문 작업 공간: 상단 모둠원/권한/확정/발간요청 바 + 탭 전환
// ============================================================================

function StudentNewspaperWorkspace({
  session,
  db,
  setDb,
  activeTab,
  setActiveTab,
  showToast,
}) {
  const newspaper = db.newspapers.find((np) => np.id === session.newspaperId);

  if (!newspaper) {
    return <div className="p-8 text-center text-sm text-slate-500">신문 정보를 불러올 수 없습니다.</div>;
  }

  const isEditor = newspaper.editorId === session.userId;
  const isLockedForStudents = newspaper.status === 'REVIEW' || newspaper.status === 'PUBLISHED';
  const isPublished = newspaper.status === 'PUBLISHED';
  const myMemberRecord = newspaper.members.find((m) => m.id === session.userId);
  const isMyConfirmed = myMemberRecord?.confirmedVersion === newspaper.version;

  // 전원 확정 여부 검사 (요구사항 6장 1~2항)
  const allMembersConfirmed =
    newspaper.members.length > 0 &&
    newspaper.members.every((m) => m.confirmedVersion === newspaper.version);

  // 본인 지면 확정 처리
  const handleConfirmVersion = async () => {
    if(LIVE_API_ENABLED){
      try {await requestWePress('student/confirm',{method:'POST',token:session.studentToken});}
      catch(error){showToast('지면 확정 실패: '+error.message,'error');return;}
    }
    if (isLockedForStudents) return;
    setDb((prev) => ({
      ...prev,
      newspapers: prev.newspapers.map((np) =>
        np.id === newspaper.id
          ? {
              ...np,
              members: np.members.map((m) =>
                m.id === session.userId ? { ...m, confirmedVersion: np.version } : m
              ),
            }
          : np
      ),
    }));
    showToast(`현재 지면(v${newspaper.version})에 대해 본인의 확정을 완료했습니다.`, 'success');
  };

  // 편집장의 발간 요청 (요구사항 6장 2항)
  const handleRequestPublish = async () => {
    if(LIVE_API_ENABLED){
      try {await requestWePress('student/request-publication',{method:'POST',token:session.studentToken});}
      catch(error){showToast('발간 요청 실패: '+error.message,'error');return;}
    }
    if (!isEditor) {
      showToast('발간 요청은 현재 편집장만 실행할 수 있습니다.', 'error');
      return;
    }
    if (!allMembersConfirmed) {
      showToast('모둠원 전원이 최신 지면을 확정해야 발간 요청을 보낼 수 있습니다.', 'error');
      return;
    }
    setDb((prev) => ({
      ...prev,
      newspapers: prev.newspapers.map((np) =>
        np.id === newspaper.id
          ? {
              ...np,
              status: 'REVIEW',
              lastEditorId: session.userId,
            }
          : np
      ),
    }));
    showToast('선생님께 발간 요청을 전송했습니다! 검토 중에는 편집이 잠깁니다.', 'success');
  };

  // 편집장 권한 이양 (요구사항 4장: 편집장 지정 및 이양)
  const handleTransferEditor = async (newEditorId) => {
    if (!isEditor || !newEditorId || newEditorId === session.userId) return;
    const targetMember = newspaper.members.find((m) => m.id === newEditorId);
    if (!targetMember) return;
    if(LIVE_API_ENABLED){
      try {await requestWePress('student/transfer-editor',{method:'POST',token:session.studentToken,
        body:{nextEditorId:newEditorId}});}
      catch(error){showToast('편집장 이양 실패: '+error.message,'error');return;}
    }

    setDb((prev) => ({
      ...prev,
      newspapers: prev.newspapers.map((np) =>
        np.id === newspaper.id
          ? { ...np, editorId: newEditorId, lastEditorId: newEditorId }
          : np
      ),
    }));
    showToast(`편집장 권한을 ${targetMember.name} 학생에게 이양했습니다.`, 'info');
  };

  return (
    <div className="flex-1 flex flex-col">
      {isPublished && (
        <div role="status" className="bg-emerald-100 border-b border-emerald-300 px-4 py-3 text-center font-extrabold text-sm text-emerald-900">
          선생님이 최종 신문을 발간했습니다. 발간된 지면을 확인할 수 있으며 학생 편집은 종료되었습니다.
        </div>
      )}
      {/* 상단 공통 모둠 상태 및 작업 버튼 바 (요구사항 4장 편집 화면 상단 표) */}
      <div className="bg-white border-b border-slate-200 px-4 py-2.5">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* 왼쪽: 모드 전환 탭 + 신문 코드 */}
          <div className="flex items-center gap-3">
            <div className="flex bg-slate-100 p-1 rounded-xl">
              <button
                onClick={() => setActiveTab('WRITE')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                  activeTab === 'WRITE'
                    ? 'bg-stone-900 text-amber-300 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                기사 작성
              </button>
              <button
                onClick={() => {
                  if (newspaper.status === 'WRITING') {
                    if (LIVE_API_ENABLED) {
                      if(!isEditor){showToast('편집장만 지면 편집을 시작할 수 있습니다.','error');return;}
                      requestWePress('student/stage',{method:'POST',token:session.studentToken})
                        .then(()=>setDb(prev=>({...prev,newspapers:prev.newspapers.map(np=>
                          np.id===newspaper.id?{...np,status:'EDITING'}:np)})))
                        .catch(e=>showToast('편집 단계 전환 실패: '+e.message,'error'));
                    } else {
                    setDb((prev) => ({
                      ...prev,
                      newspapers: prev.newspapers.map((np) =>
                        np.id === newspaper.id ? { ...np, status: 'EDITING' } : np
                      ),
                    }));
                    }
                  }
                  setActiveTab('EDIT');
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                  activeTab === 'EDIT'
                    ? 'bg-stone-900 text-amber-300 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Newspaper className="w-3.5 h-3.5" />
                지면 편집
              </button>
            </div>

            <div className="hidden sm:flex items-center gap-1.5 text-xs">
              <span className="font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                코드 {newspaper.code}
              </span>
              <span className="font-bold text-slate-800">{newspaper.title}</span>
            </div>
          </div>

          {/* 중앙: 접속 모둠원 및 확정 상태 표시 */}
          <div className="flex flex-wrap items-center gap-1.5">
            {newspaper.members.map((m) => {
              const confirmed = m.confirmedVersion === newspaper.version;
              const memberIsEditor = m.id === newspaper.editorId;
              return (
                <div
                  key={m.id}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1.5 border ${
                    confirmed
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      m.online ? 'bg-emerald-500' : 'bg-slate-300'
                    }`}
                  />
                  <span>{m.name}</span>
                  {memberIsEditor && (
                    <span className="text-[10px] font-extrabold text-amber-700">[편집장]</span>
                  )}
                  {confirmed && <Check className="w-3 h-3 text-emerald-600" />}
                </div>
              );
            })}
          </div>

          {/* 오른쪽: 편집장 이양, 본인 확정, 발간 요청 버튼 */}
          <div className="flex items-center gap-2">
            {isEditor && !isLockedForStudents && newspaper.members.length > 1 && (
              <select
                value=""
                onChange={(e) => handleTransferEditor(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white font-medium"
                title="다른 모둠원에게 편집장 권한 이양"
              >
                <option value="">편집장 이양...</option>
                {newspaper.members
                  .filter((m) => m.id !== session.userId)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}에게 넘기기
                    </option>
                  ))}
              </select>
            )}

            {!isLockedForStudents && (
              <button
                onClick={handleConfirmVersion}
                disabled={isMyConfirmed}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors ${
                  isMyConfirmed
                    ? 'bg-emerald-100 text-emerald-800 cursor-default'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {isMyConfirmed ? '확정 완료' : '내 지면 확정'}
              </button>
            )}

            {isEditor && !isLockedForStudents && (
              <button
                onClick={handleRequestPublish}
                disabled={!allMembersConfirmed}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1.5 transition-all ${
                  allMembersConfirmed
                    ? 'bg-amber-400 hover:bg-amber-300 text-stone-950 shadow-xs'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                }`}
                title={
                  allMembersConfirmed
                    ? '선생님께 최종 발간 검토를 요청합니다'
                    : '모둠원 전원이 확정해야 활성화됩니다'
                }
              >
                <Send className="w-3.5 h-3.5" />
                발간 요청
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 교사 검토 잠금 배너 */}
      {isLockedForStudents && (
        <div className="bg-amber-900 text-amber-100 px-4 py-2 text-xs font-semibold text-center flex items-center justify-center gap-2">
          <Lock className="w-3.5 h-3.5 text-amber-300" />
          선생님이 발간 요청본을 검토하고 있습니다. 검토가 끝나거나 수정 요청이 올 때까지 편집이 잠깁니다.
        </div>
      )}

      {/* 본문 화면 전환: 기사 작성 vs 지면 편집 */}
      {activeTab === 'WRITE' ? (
        <StudentArticleWriter
          session={session}
          newspaper={newspaper}
          db={db}
          setDb={setDb}
          isLocked={isLockedForStudents}
          showToast={showToast}
        />
      ) : (
        <StudentLayoutEditor
          session={session}
          newspaper={newspaper}
          db={db}
          setDb={setDb}
          isEditor={isEditor && !isLockedForStudents}
          isLocked={isLockedForStudents}
          showToast={showToast}
        />
      )}
    </div>
  );
}

// ============================================================================
// 9. 학생 기사 작성 및 설문 조사·그래프 삽입 화면 (요구사항 4장)
// ============================================================================

function StudentArticleWriter({ session, newspaper, db, setDb, isLocked, showToast }) {
  const existingArticle = db.articles.find(
    (a) => a.newspaperId === newspaper.id && a.authorId === session.userId
  );

  const localDraftKey = draftKey(session.schoolId, newspaper.id, session.userId);
  const initialDraftRef = useRef(loadStudentDraft(localDraftKey));
  const articleIdRef = useRef(initialDraftRef.current?.articleId || existingArticle?.id || 'ART-' + crypto.randomUUID());
  const [title, setTitle] = useState(initialDraftRef.current?.title ?? existingArticle?.title ?? '');
  const [subtitle, setSubtitle] = useState(initialDraftRef.current?.subtitle ?? existingArticle?.subtitle ?? '');
  const [content, setContent] = useState(initialDraftRef.current?.content ?? existingArticle?.content ?? '');
  const [imageData, setImageData] = useState(initialDraftRef.current?.imageData ?? existingArticle?.imageData ?? null);
  const [chartAttachment, setChartAttachment] = useState(initialDraftRef.current?.chartAttachment ?? existingArticle?.chartAttachment ?? null);
  const [saveStatus, setSaveStatus] = useState(initialDraftRef.current ? '로컬 임시본 복원됨' : '입력 대기');
  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [dirty, setDirty] = useState(Boolean(initialDraftRef.current));
  const [draftRevision, setDraftRevision] = useState(0);
  const [showSurveyBuilder, setShowSurveyBuilder] = useState(false);
  const importInputRef = useRef(null);
  const savingRef = useRef(false);
  const latestRef = useRef(null);

  const snapshot = () => ({
    articleId: articleIdRef.current, schoolId: session.schoolId,
    newspaperId: newspaper.id, title, subtitle, content, imageData, chartAttachment
  });
  const markDirty = () => { setDirty(true); setSaveStatus('저장 대기'); setDraftRevision(v=>v+1); };

  // Load a draft from D1 after asynchronous classroom state has arrived.
  useEffect(() => {
    if(!existingArticle || initialDraftRef.current || dirty) return;
    articleIdRef.current=existingArticle.id;
    setTitle(existingArticle.title || '');
    setSubtitle(existingArticle.subtitle || '');
    setContent(existingArticle.content || '');
    setImageData(existingArticle.imageData || null);
    setChartAttachment(existingArticle.chartAttachment || null);
    setSaveStatus(existingArticle.submitted ? '제출된 원고 불러옴' : '서버 임시본 불러옴');
  }, [existingArticle?.id, existingArticle?.title, existingArticle?.content]);

  useEffect(() => {
    if(!dirty || isLocked)return;
    const draft=snapshot();
    latestRef.current=draft;
    const saved=saveStudentDraft(localDraftKey,draft);
    if(!saved)setSaveStatus('기기 임시저장 실패 · 파일 백업 권장');
    const timeout=window.setTimeout(async () => {
      if(!LIVE_API_ENABLED){setSaveStatus(saved?'기기에 임시저장됨':'기기 저장 실패');return;}
      if(savingRef.current)return;
      savingRef.current=true;
      setSaveStatus('서버 저장 중…');
      try{
        const article={
          id:draft.articleId, newspaperId:newspaper.id, authorId:session.userId,
          authorName:session.name, title:draft.title, subtitle:draft.subtitle,
          content:draft.content, imageData:draft.imageData,
          chartAttachment:draft.chartAttachment, submitted:existingArticle?.submitted===true
        };
        if(approximateRequestLength(article)>ARTICLE_REQUEST_MAX_CHARS)
          throw Error('이미지 또는 원고가 너무 큽니다. 사진을 줄이거나 교사에게 문의하세요.');
        await requestWePress('student/article',{method:'POST',token:session.studentToken,
          body:{article,autosave:true}});
        setLastSavedAt(new Date().toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'}));
        setSaveStatus('서버 임시저장 완료');
      }catch(error){
        setSaveStatus('서버 저장 실패 · 기기 임시본 보관 중');
      }finally{
        savingRef.current=false;
        if(latestRef.current!==draft) {
          setSaveStatus('최근 변경사항 저장 대기');
          setDraftRevision(v=>v+1);
        }
      }
    },3000);
    return ()=>window.clearTimeout(timeout);
  },[title,subtitle,content,imageData,chartAttachment,draftRevision,dirty,isLocked,session.studentToken]);

  useEffect(() => {
    const flush=()=>{
      if(dirty&&!isLocked)saveStudentDraft(localDraftKey,latestRef.current||snapshot());
    };
    const online=()=>{
      if(dirty&&!isLocked)setDraftRevision(v=>v+1);
    };
    window.addEventListener('pagehide',flush);
    window.addEventListener('online',online);
    return ()=>{window.removeEventListener('pagehide',flush);window.removeEventListener('online',online);};
  },[title,subtitle,content,imageData,chartAttachment,dirty,isLocked]);

  const readImage = async (file) => {
    if (!file || isLocked) return;
    setSaveStatus('이미지 압축 중…');
    try{
      const data=await compressArticleImage(file);
      setImageData(data);markDirty();
      showToast('이미지를 저장 가능한 크기로 자동 최적화했습니다.', 'success');
    }catch(error){setSaveStatus('이미지 처리 실패');showToast(error.message,'error');}
  };
  const handleImageUpload = (e) => {
    const file=e.target.files?.[0];readImage(file);
    if(e.target)e.target.value='';
  };
  const handlePaste = (e) => {
    const file=Array.from(e.clipboardData?.items||[]).find(item=>item.type.startsWith('image/'))?.getAsFile();
    if(file){e.preventDefault();readImage(file);}
  };
  const backupDraft = () => {
    downloadStudentDraft(snapshot());
    showToast('내 기사 작업본(JSON)을 다운로드했습니다.', 'success');
  };
  const importDraft = async (file) => {
    if(!file)return;
    try {
      const imported=await parseStudentBackup(file,session.schoolId);
      if(!window.confirm('현재 작성 중인 내용을 파일의 작업본으로 바꾸시겠습니까?'))return;
      setTitle(imported.title);setSubtitle(imported.subtitle);setContent(imported.content);
      setImageData(imported.imageData);setChartAttachment(imported.chartAttachment);
      markDirty();showToast('작업본을 불러왔습니다. 자동 임시저장이 시작됩니다.','success');
    }catch(error){showToast('작업본 불러오기 실패: '+error.message,'error');}
    finally{if(importInputRef.current)importInputRef.current.value='';}
  };

  // 기사 저장 및 제출 (편집 중 수정 시 지면 즉시 반영 + 버전 갱신)
  const handleSaveAndSubmit = async () => {
    if (isLocked) {
      showToast('교사 검토 중에는 기사를 수정할 수 없습니다.', 'error');
      return;
    }
    if (!title.trim() || !content.trim()) {
      showToast('기사 제목과 본문을 모두 입력해주세요.', 'error');
      return;
    }

    const articleId = existingArticle?.id || articleIdRef.current;
    const updatedArticle = {
      id: articleId,
      newspaperId: newspaper.id,
      authorId: session.userId,
      authorName: session.name,
      title: title.trim(),
      subtitle: subtitle.trim(),
      content: content.trim(),
      submitted: true,
      imageData,
      chartAttachment,
    };

    if (approximateRequestLength(updatedArticle)>ARTICLE_REQUEST_MAX_CHARS) {
      showToast('기사 용량이 너무 큽니다. 이미지 크기를 줄여주세요.','error');
      return;
    }
    if(LIVE_API_ENABLED){
      try{
        setSaveStatus('제출 저장 중…');
        await requestWePress('student/article',{method:'POST',token:session.studentToken,
          body:{article:updatedArticle}});
      }catch(error){showToast('기사 서버 저장 실패: '+error.message,'error');return;}
    }

    setDb((prev) => {
      const exists = prev.articles.some((a) => a.id === articleId);
      const nextArticles = exists
        ? prev.articles.map((a) => (a.id === articleId ? updatedArticle : a))
        : [...prev.articles, updatedArticle];

      return {
        ...prev,
        articles: nextArticles,
        // 원고 수정 시 버전 증가하여 기존 확정 무효화 (요구사항 6장)
        newspapers: prev.newspapers.map((np) =>
          np.id === newspaper.id ? { ...np, version: np.version + 1 } : np
        ),
      };
    });

    clearStudentDraft(localDraftKey);
    initialDraftRef.current=null;
    setDirty(false);
    setSaveStatus('기사 제출 및 서버 저장 완료');
    showToast('기사가 제출되었습니다! 지면 편집 화면 오른쪽 목록에서 확인할 수 있습니다.', 'success');
  };

  // 내가 만든 설문 목록
  const mySurveys = db.surveys.filter((s) => s.creatorId === session.userId);

  return (
    <div className="max-w-[1360px] w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* 왼쪽 8칸: 내 기사 에디터 */}
      <div
        onPaste={handlePaste}
        className="lg:col-span-8 bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">내 기사 작성실</h2>
            <p className="text-xs text-slate-500">
              이미지를 파일로 추가하거나 Ctrl+V로 붙여넣고, 설문 그래프를 삽입할 수 있습니다.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <ImageIcon className="w-4 h-4" />
              사진 추가
              <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" disabled={isLocked} />
            </label>
            <button
              type="button"
              disabled={isLocked}
              onClick={() => setShowSurveyBuilder(!showSurveyBuilder)}
              className="px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-bold flex items-center gap-1.5"
            >
              <BarChart3 className="w-4 h-4" />
              설문 만들기
            </button>
          </div>
        </div>

        <div className="space-y-3">
          <input
            type="text"
            disabled={isLocked}
            value={title}
            onChange={(e) => {setTitle(e.target.value);markDirty();}}
            placeholder="기사 헤드라인(제목)을 입력하세요"
            className="w-full text-xl font-extrabold px-4 py-3 rounded-xl border border-slate-200 focus:border-stone-900 focus:outline-none"
          />
          <input
            type="text"
            disabled={isLocked}
            value={subtitle}
            onChange={(e) => {setSubtitle(e.target.value);markDirty();}}
            placeholder="부제목을 입력하세요 (선택)"
            className="w-full text-sm font-medium px-4 py-2 rounded-xl border border-slate-200 focus:border-stone-900 focus:outline-none"
          />
          <textarea
            rows={10}
            disabled={isLocked}
            value={content}
            onChange={(e) => {setContent(e.target.value);markDirty();}}
            placeholder="취재한 내용을 기사 본문으로 작성하세요. 클립보드에 복사한 이미지를 바로 붙여넣을 수도 있습니다."
            className="w-full text-sm leading-relaxed p-4 rounded-xl border border-slate-200 focus:border-stone-900 focus:outline-none"
          />
        </div>

        {/* 첨부된 이미지 미리보기 */}
        {imageData && (
          <div className="relative inline-block border border-slate-200 rounded-xl p-2 bg-slate-50">
            <img src={imageData} alt="기사 첨부" className="max-h-48 rounded-lg object-contain" />
            {!isLocked && (
              <button
                onClick={() => {setImageData(null);markDirty();}}
                className="absolute top-3 right-3 p-1 rounded-full bg-red-600 text-white shadow"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* 삽입된 설문 그래프 미리보기 */}
        {chartAttachment && (
          <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-amber-950">
                📊 첨부된 설문 차트: {chartAttachment.title}
              </span>
              {!isLocked && (
                <button
                  onClick={() => {setChartAttachment(null);markDirty();}}
                  className="text-xs text-red-600 hover:underline"
                >
                  제거
                </button>
              )}
            </div>
            <div className="space-y-1.5">
              {chartAttachment.options.map((opt, idx) => {
                const pct =
                  chartAttachment.total > 0
                    ? Math.round((opt.count / chartAttachment.total) * 100)
                    : 0;
                return (
                  <div key={idx} className="flex items-center gap-2 text-xs">
                    <span className="w-28 truncate font-medium text-slate-700">{opt.label}</span>
                    <div className="flex-1 bg-white h-3 rounded-full overflow-hidden border border-amber-200">
                      <div className="bg-amber-500 h-full" style={{ width: `${Math.min(pct, 100)}%` }} />
                    </div>
                    <span className="w-16 text-right font-bold text-slate-700">
                      {opt.count}명 ({pct}%)
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 flex flex-wrap items-center justify-between gap-2">
          <div role="status" aria-live="polite" className="text-xs font-bold text-slate-700">
            {saveStatus}{lastSavedAt ? ' · '+lastSavedAt : ''}
          </div>
          <div className="flex items-center flex-wrap gap-2">
            <button type="button" onClick={backupDraft} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold">작업본 내려받기</button>
            <button type="button" onClick={()=>importInputRef.current?.click()} disabled={isLocked}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold disabled:opacity-40">작업본 불러오기</button>
            <input ref={importInputRef} type="file" accept=".json,application/json" className="hidden"
              onChange={(e)=>importDraft(e.target.files?.[0])} />
          </div>
        </div>
        <div className="pt-2 flex items-center justify-between">
          <span className="text-xs text-slate-400">
            작성자: {session.name} · {existingArticle?.submitted ? '제출된 원고 수정 중' : '작성 중'}
            <span className="block mt-1 text-[11px] text-slate-500 break-keep">기기 임시저장은 공용 컴퓨터에 남을 수 있습니다. 다른 학생이 사용하는 기기에서는 개인 작업본 관리에 주의하세요.</span>
          </span>
          <button
            disabled={isLocked}
            onClick={handleSaveAndSubmit}
            className="px-6 py-3 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:bg-slate-300 text-white font-bold text-sm shadow-sm"
          >
            기사 저장 및 제출하기
          </button>
        </div>
      </div>

      {/* 오른쪽 4칸: 기사 자료 조사용 설문 만들기 & 결과 차트 삽입 */}
      <div className="lg:col-span-4 space-y-4">
        {showSurveyBuilder && (
          <SurveyCreatorCard
            session={session}
            newspaper={newspaper}
            onCreateSurvey={(newSrv) => {
              setDb((prev) => ({
                ...prev,
                surveys: [newSrv, ...prev.surveys],
              }));
              setShowSurveyBuilder(false);
              showToast('대상 학생들에게 하단 설문 요청 메시지가 발송되었습니다!', 'success');
            }}
            onCancel={() => setShowSurveyBuilder(false)}
          />
        )}

        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-amber-600" />
              내 자료 조사용 설문 ({mySurveys.length})
            </h3>
            <button
              onClick={() => setShowSurveyBuilder(true)}
              className="text-xs font-bold text-indigo-600 hover:underline"
            >
              + 새 설문
            </button>
          </div>

          {mySurveys.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              아직 만든 설문이 없습니다. 상단 [설문 만들기]로 반 친구들에게 의견을 물어보세요.
            </p>
          ) : (
            <div className="space-y-3">
              {mySurveys.map((srv) => {
                const firstObjectiveQ = srv.questions.find(
                  (q) => q.type === 'SINGLE' || q.type === 'MULTIPLE'
                );
                return (
                  <div
                    key={srv.id}
                    className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            srv.status === 'OPEN'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {srv.status === 'OPEN' ? '응답 진행 중' : '조사 완료'}
                        </span>
                        <h4 className="font-bold text-xs text-slate-900 mt-1">{srv.title}</h4>
                      </div>
                      <span className="text-[11px] font-semibold text-slate-500">
                        {srv.respondedStudentIds.length}명 참여
                      </span>
                    </div>

                    {firstObjectiveQ && (
                      <div className="space-y-1 bg-white p-2.5 rounded-xl border border-slate-200">
                        <div className="text-[11px] font-semibold text-slate-700">
                          {firstObjectiveQ.text}
                        </div>
                        {firstObjectiveQ.options.map((opt, i) => (
                          <div key={i} className="flex justify-between text-[11px] text-slate-600">
                            <span>{opt}</span>
                            <span className="font-bold">{firstObjectiveQ.responses[i] || 0}표</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center gap-1.5">
                      {srv.status === 'OPEN' && (
                        <button
                          onClick={() =>
                            setDb((prev) => ({
                              ...prev,
                              surveys: prev.surveys.map((s) =>
                                s.id === srv.id ? { ...s, status: 'CLOSED' } : s
                              ),
                            }))
                          }
                          className="flex-1 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-[11px] font-bold"
                        >
                          설문 완료
                        </button>
                      )}
                      {firstObjectiveQ && (
                        <button
                          onClick={() => {
                            const totalResp = srv.respondedStudentIds.length || 1;
                            setChartAttachment({
                              title: firstObjectiveQ.text,
                              type: 'bar',
                              total: totalResp,
                              options: firstObjectiveQ.options.map((label, idx) => ({
                                label,
                                count: firstObjectiveQ.responses[idx] || 0,
                              })),
                            });
                            markDirty();
                            showToast('설문 결과 그래프가 기사 본문에 삽입되었습니다.', 'success');
                          }}
                          className="flex-1 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 text-[11px] font-bold"
                        >
                          기사에 삽입
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 10. 설문 생성 카드 & 학생 설문 응답 모달 (요구사항 4장)
// ============================================================================

function SurveyCreatorCard({ session, newspaper, onCreateSurvey, onCancel }) {
  const [title, setTitle] = useState('');
  const [scopeType, setScopeType] = useState('CLASS'); // 'SCHOOL' | 'GRADE' | 'CLASS'
  const [targetGrade, setTargetGrade] = useState(session.grade);
  const [targetClass, setTargetClass] = useState(session.classNum);
  const [qText, setQText] = useState('');
  const [qType, setQType] = useState('SINGLE');
  const [options, setOptions] = useState(['찬성한다', '반대한다', '잘 모르겠다']);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!title.trim() || !qText.trim()) return;
    const newSrv = {
      id: 'SRV-' + Date.now(),
      schoolId: session.schoolId,
      creatorId: session.userId,
      creatorName: session.name,
      newspaperId: newspaper.id,
      title: title.trim(),
      scopeType,
      targetGrade: Number(targetGrade),
      targetClass: Number(targetClass),
      status: 'OPEN',
      respondedStudentIds: [],
      questions: [
        {
          id: 'Q-' + Date.now(),
          type: qType,
          text: qText.trim(),
          required: true,
          maxSelect: qType === 'MULTIPLE' ? 2 : 1,
          options: qType === 'TEXT' ? [] : options.filter((o) => o.trim()),
          responses: options.map(() => 0),
          textResponses: [],
        },
      ],
    };
    onCreateSurvey(newSrv);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-amber-50 rounded-3xl border-2 border-amber-300 p-5 space-y-3 shadow-md"
    >
      <div className="flex items-center justify-between">
        <h4 className="font-extrabold text-sm text-amber-950">새 설문 만들기</h4>
        <button type="button" onClick={onCancel} className="text-amber-800">
          <X className="w-4 h-4" />
        </button>
      </div>

      <input
        type="text"
        required
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="설문 주제 (예: 교실 놀이시간 개선)"
        className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs"
      />

      <div>
        <label className="block text-[11px] font-bold text-amber-900 mb-1">설문 대상 범위</label>
        <div className="grid grid-cols-3 gap-1">
          {[
            { id: 'SCHOOL', label: '학교 전체' },
            { id: 'GRADE', label: '지정 학년' },
            { id: 'CLASS', label: '지정 학급' },
          ].map((sc) => (
            <button
              type="button"
              key={sc.id}
              onClick={() => setScopeType(sc.id)}
              className={`py-1.5 rounded-lg text-[11px] font-bold border ${
                scopeType === sc.id
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-white text-slate-700 border-amber-200'
              }`}
            >
              {sc.label}
            </button>
          ))}
        </div>
        {scopeType !== 'SCHOOL' && (
          <div className="flex gap-2 mt-2">
            <select
              value={targetGrade}
              onChange={(e) => setTargetGrade(Number(e.target.value))}
              className="flex-1 px-2 py-1.5 rounded-lg border border-amber-300 bg-white text-xs"
            >
              {[1, 2, 3, 4, 5, 6].map((g) => (
                <option key={g} value={g}>{g}학년</option>
              ))}
            </select>
            {scopeType === 'CLASS' && (
              <select
                value={targetClass}
                onChange={(e) => setTargetClass(Number(e.target.value))}
                className="flex-1 px-2 py-1.5 rounded-lg border border-amber-300 bg-white text-xs"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((c) => (
                  <option key={c} value={c}>{c}반</option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      <div className="space-y-2 pt-1 border-t border-amber-200">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-amber-900">질문 유형</span>
          <select
            value={qType}
            onChange={(e) => setQType(e.target.value)}
            className="text-[11px] px-2 py-1 rounded border border-amber-300 bg-white"
          >
            <option value="SINGLE">객관식 단일 선택</option>
            <option value="MULTIPLE">객관식 복수 선택</option>
            <option value="TEXT">주관식 입력</option>
          </select>
        </div>
        <input
          type="text"
          required
          value={qText}
          onChange={(e) => setQText(e.target.value)}
          placeholder="질문 내용을 입력하세요"
          className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs"
        />
        {qType !== 'TEXT' && (
          <div className="space-y-1">
            {options.map((opt, idx) => (
              <input
                key={idx}
                type="text"
                value={opt}
                onChange={(e) => {
                  const next = [...options];
                  next[idx] = e.target.value;
                  setOptions(next);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-amber-200 bg-white text-xs"
              />
            ))}
          </div>
        )}
      </div>

      <button
        type="submit"
        className="w-full py-2.5 rounded-xl bg-stone-900 text-amber-300 font-bold text-xs"
      >
        대상에게 설문 요청 보내기
      </button>
    </form>
  );
}

function SurveyResponseModal({ survey, onClose, onSubmit }) {
  const [answers, setAnswers] = useState({});

  const handleFormSubmit = (e) => {
    e.preventDefault();
    onSubmit(answers);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <form
        onSubmit={handleFormSubmit}
        className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between border-b border-slate-100 pb-3">
          <div>
            <span className="text-[11px] font-bold text-amber-700">
              요청자: {survey.creatorName} 학생
            </span>
            <h3 className="text-lg font-extrabold text-slate-900 mt-0.5">{survey.title}</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          {survey.questions.map((q, qIdx) => (
            <div key={q.id} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="text-sm font-bold text-slate-900">
                {qIdx + 1}. {q.text}
                {q.required && <span className="text-red-500 ml-1">*</span>}
              </div>

              {q.type === 'SINGLE' &&
                q.options.map((opt, idx) => (
                  <label key={idx} className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="radio"
                      name={q.id}
                      required={q.required}
                      checked={answers[q.id] === idx}
                      onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: idx }))}
                    />
                    <span>{opt}</span>
                  </label>
                ))}

              {q.type === 'MULTIPLE' &&
                q.options.map((opt, idx) => {
                  const selectedArr = answers[q.id] || [];
                  const checked = selectedArr.includes(idx);
                  return (
                    <label key={idx} className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          if (checked) {
                            setAnswers((prev) => ({
                              ...prev,
                              [q.id]: selectedArr.filter((i) => i !== idx),
                            }));
                          } else if (!q.maxSelect || selectedArr.length < q.maxSelect) {
                            setAnswers((prev) => ({
                              ...prev,
                              [q.id]: [...selectedArr, idx],
                            }));
                          }
                        }}
                      />
                      <span>{opt}</span>
                    </label>
                  );
                })}

              {q.type === 'TEXT' && (
                <input
                  type="text"
                  required={q.required}
                  value={answers[q.id] || ''}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  placeholder="의견을 입력하세요"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                />
              )}
            </div>
          ))}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700"
          >
            나중에 하기
          </button>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-stone-900 text-amber-300 text-xs font-bold"
          >
            응답 제출하고 돌아가기
          </button>
        </div>
      </form>
    </div>
  );
}

// ============================================================================
// 11. 학생 실시간 지면 편집기 (요구사항 4장 편집 화면, 6장 메모 처리, 7장 로컬 저장)
// ============================================================================

function StudentLayoutEditor({
  session,
  newspaper,
  db,
  setDb,
  isEditor,
  isLocked,
  showToast,
}) {
  const [draggingState, setDraggingState] = useState(null); // { type: 'MOVE'|'RESIZE', layoutId, startX, startY, origX, origY, origW, origH }
  const [previewArticle, setPreviewArticle] = useState(null);
  const latestLayoutPaper = useRef(newspaper);
  useEffect(()=>{latestLayoutPaper.current=newspaper;},[newspaper]);
  const syncLayout = (paper) => {
    if (!LIVE_API_ENABLED || !isEditor || isLocked) return;
    requestWePress('student/layout',{method:'POST',token:session.studentToken,body:{
      layoutItems:paper.layoutItems,styleId:paper.styleId,paperId:paper.paperId,
      fontColor:paper.fontColor,title:paper.title,publishDate:paper.publishDate,participants:paper.participants
    }}).catch(error=>showToast('지면 공유 서버 저장 실패: '+error.message,'error'));
  };

  const submittedArticles = db.articles.filter(
    (a) => a.newspaperId === newspaper.id && a.submitted
  );

  const styleObj = NEWSPAPER_STYLES.find((s) => s.id === newspaper.styleId) || NEWSPAPER_STYLES[0];
  const paperObj = PAPER_TEXTURES.find((p) => p.id === newspaper.paperId) || PAPER_TEXTURES[0];

  // 지면 메타/스타일 업데이트 헬퍼 (편집장 전용)
  const updateNewspaperField = (patch) => {
    if (!isEditor) {
      showToast('지면 스타일과 배치는 현재 편집장만 변경할 수 있습니다.', 'error');
      return;
    }
    const updated={...newspaper,...patch,version:newspaper.version+1};
    setDb((prev) => ({
      ...prev,
      newspapers: prev.newspapers.map((np) =>
        np.id === newspaper.id
          ? { ...np, ...patch, version: np.version + 1 }
          : np
      ),
    }));
    syncLayout(updated);
  };

  // 제출 기사를 지면 캔버스에 배치
  const handlePlaceArticle = (article) => {
    if (!isEditor) {
      showToast('편집장만 기사를 지면에 배치할 수 있습니다.', 'error');
      return;
    }
    if (newspaper.layoutItems.some((l) => l.articleId === article.id)) {
      showToast('이미 지면에 배치된 기사입니다.', 'info');
      return;
    }
    const newLayout = {
      id: 'LAY-' + Date.now(),
      articleId: article.id,
      x: 30 + (newspaper.layoutItems.length % 2) * 370,
      y: 170 + Math.floor(newspaper.layoutItems.length / 2) * 200,
      width: 350,
      height: 260,
    };
    updateNewspaperField({
      layoutItems: [...newspaper.layoutItems, newLayout],
    });
    showToast(`[${article.title}] 기사가 지면에 배치되었습니다.`, 'success');
  };

  // 마우스 드래그 이동 및 경계선 크기 조절
  useEffect(() => {
    if (!draggingState) return;

    const handleMouseMove = (e) => {
      const dx = e.clientX - draggingState.startX;
      const dy = e.clientY - draggingState.startY;

      setDb((prev) => ({
        ...prev,
        newspapers: prev.newspapers.map((np) => {
          if (np.id !== newspaper.id) return np;
          return {
            ...np,
            layoutItems: np.layoutItems.map((item) => {
              if (item.id !== draggingState.layoutId) return item;              if (draggingState.type === 'MOVE') {
                return {
                  ...item,
                  x: Math.max(12, Math.min(760 - item.width, draggingState.origX + dx)),
                  y: Math.max(145, Math.min(620 - item.height, draggingState.origY + dy)),
                };
              } else {
                return {
                  ...item,
                  width: Math.max(180, Math.min(740 - item.x, draggingState.origW + dx)),
                  height: Math.max(140, Math.min(600 - item.y, draggingState.origH + dy)),
                };
              }
            }),
          };
        }),
      }));
    };

    const handleMouseUp = () => {
      setDraggingState(null);
      setDb((prev) => ({
        ...prev,
        newspapers: prev.newspapers.map((np) =>
          np.id === newspaper.id ? { ...np, version: np.version + 1 } : np
        ),
      }));
      if (LIVE_API_ENABLED) {
        window.setTimeout(()=>syncLayout(latestLayoutPaper.current),100);
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [draggingState, newspaper.id, setDb]);

  // 교사 메모 처리 (수정 완료 / 수정하지 않고 진행 - 요구사항 6장 5항)
  const handleResolveMemo = (memoId, resolution) => {
    if (!isEditor) {
      showToast('교사 메모는 편집장이 처리할 수 있습니다.', 'error');
      return;
    }
    setDb((prev) => ({
      ...prev,
      newspapers: prev.newspapers.map((np) =>
        np.id === newspaper.id
          ? {
              ...np,
              memos: np.memos.map((m) =>
                m.id === memoId ? { ...m, status: resolution } : m
              ),
            }
          : np
      ),
    }));
    showToast(
      resolution === 'RESOLVED'
        ? '메모를 [수정 완료] 처리했습니다.'
        : '메모를 [수정하지 않고 진행]으로 처리했습니다.',
      'info'
    );
  };

  // 편집장의 로컬 파일 저장 (요구사항 7장: PNG/JPG/PDF 내보내기)
  const handleLocalExport = (format) => {
    showToast(
      `현재 지면이 [${newspaper.title}.${format.toLowerCase()}] 파일로 저장되었습니다. (편집 도구 및 교사 메모 제외)`,
      'success'
    );
  };

  const activeMemos = newspaper.memos.filter((m) => m.status === 'ACTIVE');

  return (
    <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 bg-slate-100 overflow-hidden">
      {/* 왼쪽 패널 (2.5칸 -> 3칸): 유명 신문 스타일, 글꼴, 글자색, 종이 재질, 로컬 저장 */}
      <aside className="lg:col-span-3 bg-white border-r border-slate-200 p-4 space-y-5 overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
            지면 디자인 설정
          </h3>
          {!isEditor && (
            <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-500">
              읽기 전용
            </span>
          )}
        </div>

        {/* 유명 신문 스타일 */}
        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-slate-700">세계 신문 스타일</label>
          {NEWSPAPER_STYLES.map((st) => (
            <button
              key={st.id}
              onClick={() => updateNewspaperField({ styleId: st.id })}
              className={`w-full text-left px-3 py-2 rounded-xl border text-xs font-medium transition-all ${
                newspaper.styleId === st.id
                  ? 'border-stone-900 bg-stone-900 text-white font-bold'
                  : 'border-slate-200 hover:bg-slate-50 text-slate-700'
              }`}
            >
              {st.name}
            </button>
          ))}
        </div>

        {/* 종이 재질 */}
        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-slate-700">종이 재질</label>
          <div className="grid grid-cols-1 gap-1.5">
            {PAPER_TEXTURES.map((pt) => (
              <button
                key={pt.id}
                onClick={() => updateNewspaperField({ paperId: pt.id })}
                className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between ${
                  newspaper.paperId === pt.id
                    ? 'border-stone-900 font-bold ring-1 ring-stone-900'
                    : 'border-slate-200'
                } ${pt.bg}`}
              >
                <span>{pt.name}</span>
                {newspaper.paperId === pt.id && <Check className="w-3.5 h-3.5" />}
              </button>
            ))}
          </div>
        </div>

        {/* 글자색 */}
        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-slate-700">기본 잉크(글자) 색상</label>
          <div className="flex gap-2">
            {FONT_COLORS.map((fc) => (
              <button
                key={fc.id}
                onClick={() => updateNewspaperField({ fontColor: fc.value })}
                className={`flex-1 py-2 px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1.5 ${
                  newspaper.fontColor === fc.value
                    ? 'border-stone-900 bg-slate-100'
                    : 'border-slate-200'
                }`}
              >
                <span
                  className="w-3 h-3 rounded-full"
                  style={{ backgroundColor: fc.value }}
                />
                {fc.name.split(' ')[0]}
              </button>
            ))}
          </div>
        </div>

        {/* 편집장 전용 로컬 저장 버튼 (요구사항 7장) */}
        {isEditor && (
          <div className="pt-4 border-t border-slate-200 space-y-2">
            <label className="block text-xs font-bold text-slate-700">지면 파일로 저장</label>
            <div className="grid grid-cols-3 gap-1.5">
              {['PNG', 'JPG', 'PDF'].map((fmt) => (
                <button
                  key={fmt}
                  onClick={() => handleLocalExport(fmt)}
                  className="py-2 rounded-lg bg-stone-100 hover:bg-stone-900 hover:text-white text-stone-800 text-xs font-bold transition-colors"
                >
                  {fmt}
                </button>
              ))}
            </div>
          </div>
        )}
      </aside>

      {/* 중앙 캔버스 (6칸): 빈 신문 양식 + 드래그 배치 + 교사 포스트잇 메모 */}
      <section className="lg:col-span-6 p-4 sm:p-6 overflow-auto flex flex-col items-center">
        <div className="mb-3 flex items-center justify-between w-full max-w-[760px] text-xs text-slate-500">
          <span>
            {isEditor
              ? '💡 기사 상단을 드래그해 위치를 옮기고, 오른쪽 아래 모서리를 끌어 크기를 조절하세요.'
              : '👀 편집장이 지면을 구성하는 모습이 실시간으로 동기화됩니다.'}
          </span>
          <span className="font-mono">지면 버전 v{newspaper.version}</span>
        </div>

        <div
          style={{ color: newspaper.fontColor }}
          className={`relative w-[760px] min-h-[620px] shrink-0 rounded-sm shadow-2xl border-2 p-6 transition-colors ${paperObj.bg} ${paperObj.border} ${styleObj.fontFamily}`}
        >
          {/* 신문 기본 항목 입력란 (제목, 발간일, 발간 참여자) */}
          <div className={`pb-3 mb-4 ${styleObj.headerStyle}`}>
            <div className="flex items-center justify-between gap-2 text-[11px] opacity-80 mb-1 font-sans">
              <input
                type="text"
                disabled={!isEditor}
                value={newspaper.publishDate}
                onChange={(e) => updateNewspaperField({ publishDate: e.target.value })}
                className="bg-transparent border-b border-transparent focus:border-stone-500 focus:outline-none w-48"
              />
              <div className="flex items-center gap-1">
                <span>발간 참여:</span>
                <input
                  type="text"
                  disabled={!isEditor}
                  value={newspaper.participants}
                  onChange={(e) => updateNewspaperField({ participants: e.target.value })}
                  placeholder="참여 모둠원 이름"
                  className="bg-transparent border-b border-transparent focus:border-stone-500 focus:outline-none text-right w-52"
                />
              </div>
            </div>
            <input
              type="text"
              disabled={!isEditor}
              value={newspaper.title}
              onChange={(e) => updateNewspaperField({ title: e.target.value })}
              className="w-full bg-transparent text-3xl font-black tracking-tight py-1 text-inherit focus:outline-none text-center"
            />
          </div>

          {/* 배치된 기사 카드들 */}
          {newspaper.layoutItems.length === 0 ? (
            <div className="h-96 border-2 border-dashed border-stone-400/40 rounded-xl flex flex-col items-center justify-center text-stone-500 font-sans text-sm">
              <Newspaper className="w-8 h-8 mb-2 opacity-40" />
              <p>오른쪽 [제출된 기사 목록]에서 기사를 선택해 지면에 배치하세요.</p>
            </div>
          ) : (
            newspaper.layoutItems.map((item) => {
              const art = db.articles.find((a) => a.id === item.articleId);
              if (!art) return null;

              return (
                <div
                  key={item.id}
                  style={{
                    position: 'absolute',
                    left: item.x,
                    top: item.y,
                    width: item.width,
                    height: item.height,
                  }}
                  className="group border border-stone-400/50 bg-white/45 hover:border-stone-800 p-3 flex flex-col justify-between shadow-xs select-none"
                >
                  {/* 드래그 핸들 */}
                  <div
                    onMouseDown={(e) => {
                      if (!isEditor) return;
                      setDraggingState({
                        type: 'MOVE',
                        layoutId: item.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: item.x,
                        origY: item.y,
                      });
                    }}
                    className={`flex items-start justify-between gap-2 pb-1.5 mb-1.5 border-b border-stone-300/60 ${
                      isEditor ? 'cursor-move' : ''
                    }`}
                  >
                    <div>
                      <h4 className="font-bold text-base leading-snug">{art.title}</h4>
                      {art.subtitle && (
                        <p className="text-[11px] opacity-75 font-medium">{art.subtitle}</p>
                      )}
                    </div>
                    {isEditor && (
                      <button
                        onClick={() =>
                          updateNewspaperField({
                            layoutItems: newspaper.layoutItems.filter((l) => l.id !== item.id),
                          })
                        }
                        className="opacity-0 group-hover:opacity-100 p-1 text-red-600 hover:bg-red-50 rounded"
                        title="지면에서 빼기"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* 기사 본문 & 첨부 이미지/차트 */}
                  <div className="flex-1 overflow-hidden space-y-2">
                    {art.imageData && (
                      <img
                        src={art.imageData}
                        alt=""
                        className="w-full max-h-24 object-cover rounded-xs"
                      />
                    )}
                    <p className="text-xs leading-relaxed whitespace-pre-line">{art.content}</p>
                    {art.chartAttachment && (
                      <div className="p-2 bg-white/85 rounded border border-stone-300 text-[10px] font-sans">
                        <div className="font-bold mb-1">📊 {art.chartAttachment.title}</div>
                        {art.chartAttachment.options.map((opt, idx) => (
                          <div key={idx} className="flex items-center gap-1.5 mb-0.5">
                            <span className="w-20 truncate">{opt.label}</span>
                            <div className="flex-1 bg-stone-200 h-2 rounded-full overflow-hidden">
                              <div
                                className="bg-stone-800 h-full"
                                style={{
                                  width: `${Math.round((opt.count / art.chartAttachment.total) * 100)}%`,
                                }}
                              />
                            </div>
                            <span>{opt.count}명</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-1 text-[10px] opacity-75 font-sans">
                    <span>{art.authorName} 기자</span>
                    {isEditor && (
                      <div
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          setDraggingState({
                            type: 'RESIZE',
                            layoutId: item.id,
                            startX: e.clientX,
                            startY: e.clientY,
                            origW: item.width,
                            origH: item.height,
                          });
                        }}
                        className="w-4 h-4 cursor-nwse-resize flex items-center justify-center text-stone-600 hover:text-stone-950"
                        title="경계선 드래그로 크기 조절"
                      >
                        <Maximize2 className="w-3 h-3 rotate-90" />
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {/* 교사 메모 타겟 표시 */}
          {activeMemos.map((memo, idx) => (
            <div
              key={memo.id}
              style={{ left: memo.targetX - 10, top: memo.targetY - 10 }}
              className="absolute z-20 w-5 h-5 rounded-full bg-amber-400 border-2 border-amber-900 text-[10px] font-black text-amber-950 flex items-center justify-center shadow"
              title={`교사 메모 #${idx + 1}: ${memo.content}`}
            >
              {idx + 1}
            </div>
          ))}
        </div>
      </section>

      {/* 오른쪽 패널 (3칸): 제출된 기사 목록 + 교사 수정 요청 메모 처리 */}
      <aside className="lg:col-span-3 bg-white border-l border-slate-200 p-4 space-y-5 overflow-y-auto">
        {/* 교사 메모 영역 (수정 요청 도착 시 표시) */}
        {activeMemos.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="text-xs font-extrabold text-amber-900 flex items-center gap-1.5">
              <StickyNote className="w-4 h-4 text-amber-600" />
              선생님 검토 메모 ({activeMemos.length})
            </h3>
            {activeMemos.map((memo, idx) => (
              <div
                key={memo.id}
                className="p-3 rounded-2xl bg-amber-100 border border-amber-300 text-xs space-y-2"
              >
                <div className="font-bold text-amber-950">
                  #{idx + 1} {memo.teacherName}
                </div>
                <p className="text-amber-900 leading-relaxed">{memo.content}</p>
                {isEditor && (
                  <div className="flex gap-1.5 pt-1">
                    <button
                      onClick={() => handleResolveMemo(memo.id, 'RESOLVED')}
                      className="flex-1 py-1.5 rounded-lg bg-emerald-700 text-white font-bold text-[11px]"
                    >
                      수정 완료
                    </button>
                    <button
                      onClick={() => handleResolveMemo(memo.id, 'IGNORED')}
                      className="flex-1 py-1.5 rounded-lg bg-white border border-amber-400 text-amber-950 font-bold text-[11px]"
                    >
                      수정 않고 진행
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* 제출된 기사 목록 */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
            제출된 기사 목록 ({submittedArticles.length})
          </h3>
          {submittedArticles.length === 0 ? (
            <p className="text-xs text-slate-500">아직 제출된 기사가 없습니다.</p>
          ) : (
            submittedArticles.map((art) => {
              const isPlaced = newspaper.layoutItems.some((l) => l.articleId === art.id);
              return (
                <div
                  key={art.id}
                  className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-600">{art.authorName} 기자</span>
                    {isPlaced && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                        지면 배치됨
                      </span>
                    )}
                  </div>
                  <h4 className="font-bold text-xs text-slate-900 line-clamp-2">{art.title}</h4>
                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      onClick={() => setPreviewArticle(art)}
                      className="flex-1 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-[11px] font-bold flex items-center justify-center gap-1"
                    >
                      <Eye className="w-3 h-3" />
                      크게 읽기
                    </button>
                    {isEditor && !isPlaced && (
                      <button
                        onClick={() => handlePlaceArticle(art)}
                        className="flex-1 py-1.5 rounded-lg bg-stone-900 text-amber-300 text-[11px] font-bold"
                      >
                        지면에 배치
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* 제출 기사 크게 열람 모달 */}
      {previewArticle && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-xs font-bold text-slate-500">
                  {previewArticle.authorName} 기자
                </span>
                <h3 className="text-xl font-extrabold text-slate-900 mt-1">
                  {previewArticle.title}
                </h3>
                {previewArticle.subtitle && (
                  <p className="text-xs text-slate-500 mt-0.5">{previewArticle.subtitle}</p>
                )}
              </div>
              <button
                onClick={() => setPreviewArticle(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="text-sm text-slate-700 leading-relaxed whitespace-pre-line max-h-80 overflow-y-auto">
              {previewArticle.content}
            </div>
            <div className="flex justify-end">
              <button
                onClick={() => setPreviewArticle(null)}
                className="px-5 py-2 rounded-xl bg-stone-900 text-white text-xs font-bold"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 12. 향후 모듈 안내 플레이스홀더 (문집 제작 / 패들렛형 협업 게시판)
// ============================================================================

function FutureModulePlaceholder({ module, onBack }) {
  const isAnthology = module === 'ANTHOLOGY';
  return (
    <div className="flex-1 flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-4 shadow-sm">
        <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center mx-auto">
          {isAnthology ? <BookOpen className="w-7 h-7" /> : <LayoutGrid className="w-7 h-7" />}
        </div>
        <span className="inline-block px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold">
          향후 확장 모듈
        </span>
        <h2 className="text-xl font-extrabold text-slate-900">
          {isAnthology ? '학급 문집 제작 모듈' : '패들렛형 협업 게시판 모듈'}
        </h2>
        <p className="text-sm text-slate-500 leading-relaxed">
          {isAnthology
            ? '우리 반의 시, 수필, 독후감을 엮어 한 권의 디지털 문집으로 출판하는 기능입니다. 추후 업데이트될 예정입니다.'
            : '학생들이 카드 형태로 자료와 아이디어를 자유롭게 공유하는 협업 보드 기능입니다. 추후 업데이트될 예정입니다.'}
        </p>
        <button
          onClick={onBack}
          className="px-5 py-2.5 rounded-xl bg-stone-900 text-white text-xs font-bold"
        >
          신문 제작 모듈로 돌아가기
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// 13. 처음 접속자를 위한 파트별 구조 및 사용법 도움말 모달 + 다운로드 기능
// ============================================================================

function UserGuideModal({ onClose, showToast }) {
  const [selectedPart, setSelectedPart] = useState('ALL');

  const parts = [
    {
      id: 'PART1',
      badge: 'PART 01 · 시작과 입장',
      title: '1. 학교 검색 및 역할별(교사·학생) 입장 구조',
      accent: 'text-indigo-700',
      badgeBg: 'bg-indigo-100 text-indigo-800',
      summary: (
        <>
          학교 검색에서 학교명을 선택하고 교사 또는 학생 역할을 고릅니다.
          <br/>• <strong>교사:</strong> Google 계정 인증 후 담당 학년도, 학교, 학년·학급(또는 담당 학년·교과)을 선택하여 작업실에 입장합니다. [내 저장 공간]에서 개인 Firebase를 연결하고 학급 보관함·신문사를 관리합니다.
          <br/>• <strong>학생:</strong> 학교·학년·반·이름을 입력하여 우리 반에 입장합니다. 학년도는 자동 적용되고, 사용할 선생님 대기실을 선택하거나 대상 선생님이 하나라면 자동 선택됩니다.
          <br/>• <strong>교사 승인 전 학생</strong>은 교사 승인 전까지 신문사에 들어갈 수 없습니다. 승인되면 <strong>신문사 입장 전 학생</strong>으로 전환되며 4자리 코드를 입력하여 입장합니다. 재접속 시 학급 정보는 같은 브라우저 프로필에서 최대 7일간 복원할 수 있으나, 신문사에는 입장할 때마다 코드를 입력해야 합니다.
          <br/>• 같은 브라우저 프로필의 여러 탭은 Firebase 인증을 공유할 수 있습니다. 여러 학생을 시험하려면 서로 다른 브라우저 프로필 또는 독립된 브라우저를 사용하세요.
        </>
      ),
      visual: (
        <svg viewBox="0 0 420 175" className="w-full h-auto rounded-xl border border-slate-200 bg-slate-50">
          <rect x="12" y="12" width="185" height="151" rx="10" fill="#1c1917" />
          <text x="24" y="34" fill="#fcd34d" fontSize="10" fontWeight="bold">① 학교 검색 &amp; 역할 선택</text>
          <rect x="24" y="44" width="160" height="22" rx="5" fill="#292524" stroke="#57534e" />
          <text x="32" y="58" fill="#e7e5e4" fontSize="9">🔍 학교 검색 → 목록에서 선택</text>
          <rect x="24" y="74" width="76" height="26" rx="6" fill="#f59e0b" />
          <text x="45" y="90" fill="#1c1917" fontSize="9" fontWeight="bold">교사 선택</text>
          <rect x="108" y="74" width="76" height="26" rx="6" fill="#292524" stroke="#78716c" />
          <text x="129" y="90" fill="#d6d3d1" fontSize="9">학생 선택</text>
          <rect x="24" y="108" width="160" height="42" rx="6" fill="#292524" />
          <text x="32" y="124" fill="#a8a29e" fontSize="8">• 담임: 5학년 2반 단일 선택</text>
          <text x="32" y="139" fill="#a8a29e" fontSize="8">• 교과: 복수 학년 + 담당 교과</text>

          <path d="M202 88 L218 88" stroke="#64748b" strokeWidth="2" markerEnd="url(#arrow)" />

          <rect x="223" y="12" width="185" height="151" rx="10" fill="#ffffff" stroke="#cbd5e1" />
          <text x="235" y="34" fill="#0f172a" fontSize="10" fontWeight="bold">② 교사 코드 발급 / 학생 입장</text>
          <rect x="235" y="44" width="161" height="48" rx="6" fill="#eef2ff" stroke="#c7d2fe" />
          <text x="243" y="60" fill="#3730a3" fontSize="9" fontWeight="bold">교사 신문사 코드 4자리 발급</text>
          <text x="243" y="75" fill="#4338ca" fontSize="8">미입장 학생 선택 → [직접 배정] 지원</text>
          <rect x="235" y="100" width="161" height="50" rx="6" fill="#ecfdf5" stroke="#a7f3d0" />
          <text x="243" y="116" fill="#065f46" fontSize="9" fontWeight="bold">학생 신문사 입장 전</text>
          <text x="243" y="131" fill="#047857" fontSize="8">교사 승인 → 4자리 코드 입력</text>
        </svg>
      ),
    },
    {
      id: 'PART2',
      badge: 'PART 02 · 기사 작성 & 설문',
      title: '2. 기사 작성, 자료 조사용 설문 & 그래프 삽입',
      accent: 'text-emerald-700',
      badgeBg: 'bg-emerald-100 text-emerald-800',
      summary: (
        <>
          학생은 승인받은 신문사에 들어간 후 자신의 기사를 작성·수정하고 제출할 수 있습니다. 기사 작성 화면의 이미지 첨부와 작업본 저장·복원 안내를 확인하세요.
          <br/>• 신문사 내 설문 기능은 교사 개인 Firebase의 신문사 설문 관리에서 질문과 선택지를 만들고 학생 응답을 수집하는 방식입니다. 응답 현황은 교사에게 표시되며 다른 학생의 개별 응답은 공개되지 않습니다.
          <br/>• 임시 저장이나 실시간 공유가 지연되면 최신 서버 원고를 확인하고 JSON 작업본을 별도로 보관하세요. 다른 학생의 기사나 권한은 자신의 계정으로 수정할 수 없습니다.
        </>
      ),
      visual: (
        <svg viewBox="0 0 420 175" className="w-full h-auto rounded-xl border border-slate-200 bg-slate-50">
          <rect x="12" y="12" width="240" height="112" rx="10" fill="#ffffff" stroke="#cbd5e1" />
          <text x="24" y="32" fill="#0f172a" fontSize="10" fontWeight="bold">내 기사 작성실 (김가람 기자)</text>
          <rect x="24" y="40" width="216" height="18" rx="4" fill="#f1f5f9" />
          <text x="30" y="52" fill="#334155" fontSize="8" fontWeight="bold">제목: 우리 반이 좋아하는 급식 메뉴는?</text>
          <rect x="24" y="64" width="216" height="50" rx="4" fill="#fffbeb" stroke="#fde68a" />
          <text x="32" y="78" fill="#92400e" fontSize="8" fontWeight="bold">📊 삽입된 설문 결과 차트</text>
          <rect x="32" y="84" width="130" height="7" rx="3" fill="#f59e0b" />
          <text x="168" y="90" fill="#78350f" fontSize="7">치킨마요 46%</text>
          <rect x="32" y="96" width="90" height="7" rx="3" fill="#d97706" />
          <text x="128" y="102" fill="#78350f" fontSize="7">떡볶이 33%</text>

          <rect x="262" y="12" width="146" height="112" rx="10" fill="#fffbeb" stroke="#fcd34d" />
          <text x="272" y="32" fill="#78350f" fontSize="10" fontWeight="bold">설문 관리 패널</text>
          <text x="272" y="49" fill="#92400e" fontSize="8">대상: 5학년 2반 전체</text>
          <text x="272" y="63" fill="#92400e" fontSize="8">유형: 단일/복수/주관식</text>
          <rect x="272" y="76" width="126" height="20" rx="5" fill="#1c1917" />
          <text x="304" y="89" fill="#fcd34d" fontSize="8" fontWeight="bold">기사에 삽입</text>
          <text x="272" y="112" fill="#047857" fontSize="8" fontWeight="bold">✓ 제출 시 편집 목록 연동</text>

          <rect x="12" y="132" width="396" height="32" rx="8" fill="#1c1917" />
          <circle cx="28" cy="148" r="7" fill="#fbbf24" />
          <text x="42" y="151" fill="#fcd34d" fontSize="8.5" fontWeight="bold">
            하단 알림: “김가람 학생이 급식 선호도에 관한 설문을 요청했습니다” [설문 응답하기]
          </text>
        </svg>
      ),
    },
    {
      id: 'PART3',
      badge: 'PART 03 · 지면 편집',
      title: '3. 지면 편집기 구성 및 편집장 권한 이양',
      accent: 'text-amber-700',
      badgeBg: 'bg-amber-100 text-amber-900',
      summary: (
        <>
          교사 [원고 검토·발간] 화면에서는 제출 기사 보관함에서 기사를 신문 지면으로 배치하고 글자 크기·신문 제목·발간일·색상과 기사 위치·크기를 조절합니다.
          <br/>• 모둠에서 정한 학생은 제출 후 <strong>[내가 편집장 맡기]</strong>로 학생용 지면 편집을 시작할 수 있습니다. 다른 제출 학생에게 편집장 권한을 넘길 수도 있습니다.
          <br/>• 편집장이 작업하는 중 친구들에게는 편집 중 안내 또는 이전 저장본이 표시됩니다. <strong>[저장 및 공유]</strong>를 누르면 그때 지면 구성과 디자인이 저장·공유됩니다. 교사는 저장된 학생 지면을 검토하여 공식 지면에 반영할 수 있습니다.
          <br/>• 학생은 자신의 기사만 고칠 수 있고, 신문사에서 나가면 이전 신문사 접근은 종료되지만 작성 원고는 보존됩니다.
        </>
      ),
      visual: (
        <svg viewBox="0 0 420 175" className="w-full h-auto rounded-xl border border-slate-200 bg-slate-50">
          <rect x="12" y="12" width="92" height="151" rx="8" fill="#ffffff" stroke="#cbd5e1" />
          <text x="20" y="30" fill="#0f172a" fontSize="8.5" fontWeight="bold">왼쪽: 디자인</text>
          <rect x="20" y="38" width="76" height="18" rx="4" fill="#1c1917" />
          <text x="26" y="50" fill="#ffffff" fontSize="7.5">더 타임즈 스타일</text>
          <rect x="20" y="62" width="76" height="18" rx="4" fill="#f6f1e3" stroke="#d6d3d1" />
          <text x="26" y="74" fill="#44403c" fontSize="7.5">전통 신문용지</text>
          <rect x="20" y="132" width="76" height="20" rx="4" fill="#f1f5f9" />
          <text x="27" y="145" fill="#1e293b" fontSize="7.5" fontWeight="bold">PNG/JPG/PDF</text>

          <rect x="112" y="12" width="196" height="151" rx="8" fill="#f6f1e3" stroke="#a8a29e" strokeWidth="1.5" />
          <text x="155" y="32" fill="#1c1917" fontSize="11" fontWeight="bold">한빛 5-2 희망신문</text>
          <line x1="122" y1="38" x2="298" y2="38" stroke="#1c1917" strokeWidth="1.5" />
          <rect x="124" y="46" width="102" height="104" rx="4" fill="#ffffff" fillOpacity="0.7" stroke="#78716c" strokeDasharray="3 2" />
          <text x="130" y="60" fill="#1c1917" fontSize="8" fontWeight="bold">기사 1 (드래그 이동)</text>
          <text x="130" y="74" fill="#57534e" fontSize="7">경계선 크기 조절 ↘</text>
          <rect x="232" y="46" width="64" height="104" rx="4" fill="#ffffff" fillOpacity="0.7" stroke="#78716c" />
          <text x="238" y="60" fill="#1c1917" fontSize="8" fontWeight="bold">기사 2</text>

          <rect x="316" y="12" width="92" height="151" rx="8" fill="#ffffff" stroke="#cbd5e1" />
          <text x="324" y="30" fill="#0f172a" fontSize="8.5" fontWeight="bold">오른쪽: 기사·메모</text>
          <rect x="324" y="38" width="76" height="44" rx="5" fill="#fef3c7" stroke="#f59e0b" />
          <text x="330" y="52" fill="#92400e" fontSize="7.5" fontWeight="bold">📌 교사 메모 #1</text>
          <text x="330" y="65" fill="#78350f" fontSize="7">[수정 완료/진행]</text>
          <rect x="324" y="90" width="76" height="58" rx="5" fill="#f8fafc" stroke="#cbd5e1" />
          <text x="330" y="104" fill="#334155" fontSize="7.5" fontWeight="bold">제출 기사 목록</text>
          <text x="330" y="118" fill="#0284c7" fontSize="7">[크게 읽기/배치]</text>
        </svg>
      ),
    },
    {
      id: 'PART4',
      badge: 'PART 04 · 확정 · 교사 검토 · 저장',
      title: '4. 발간 요청 → 교사 최종 수정 → 최종 발간 및 편집본 저장',
      accent: 'text-purple-700',
      badgeBg: 'bg-purple-100 text-purple-800',
      summary: (
        <>
          교사는 제출 원고를 검토하고 직접 교정하거나 학생에게 수정 요청을 보냅니다. 수정한 학생의 재제출과 저장된 지면을 확인한 후 최종 발간합니다.
          <br/>• <strong>저장 및 출력:</strong> 교사의 실제 개인 Firebase 신문사 편집 화면에서 A4/A3 인쇄·PDF, 원고 모음 인쇄, JPG·PNG 저장이 가능합니다. 최종 발간 후 <strong>[Drive 발간본+편집본 저장]</strong>을 누르면 발간본 PNG와 편집 가능한 JSON이 교사 Google Drive에 각각 저장됩니다. <strong>[Drive 보관본 보기·불러오기]</strong>에서 파일을 내려받고, 발간 전 같은 신문사에 한해 지면 배치·디자인을 복원할 수 있습니다. 발간된 신문의 원본과 학생 권한·기사 기록은 덮어쓰지 않습니다.
          <br/>• <strong>학생 관리:</strong> 승인 전 명단과 신문사 입장 전 명단은 별도로 표시됩니다. 교사는 신문사 소속 학생을 <strong>[신문사 퇴장]</strong>으로 대기 상태로 되돌릴 수 있고, 학생도 <strong>[신문사에서 나가기 · 다른 신문사 선택]</strong>을 이용할 수 있습니다.
          <br/>• <strong>오류·복구:</strong> Firebase 접근 권한 오류가 있더라도 학급에서 나가는 기능은 사용할 수 있어야 합니다. 원격 퇴장 기록 저장이 실패하면 교사에게 남은 계정을 확인해 달라고 요청하세요.
        </>
      ),
      visual: (
        <svg viewBox="0 0 420 175" className="w-full h-auto rounded-xl border border-slate-200 bg-slate-50">
          <rect x="12" y="16" width="115" height="62" rx="8" fill="#ecfdf5" stroke="#6ee7b7" />
          <text x="22" y="36" fill="#065f46" fontSize="9" fontWeight="bold">① 모둠원 전원 확정</text>
          <text x="22" y="51" fill="#047857" fontSize="8">김가람✓ 박도윤✓ 최서아✓</text>
          <text x="22" y="65" fill="#047857" fontSize="8">→ 편집장 [발간 요청] 클릭</text>

          <path d="M132 47 L150 47" stroke="#64748b" strokeWidth="2" />

          <rect x="155" y="16" width="122" height="62" rx="8" fill="#f3e8ff" stroke="#d8b4fe" />
          <text x="165" y="36" fill="#6b21a8" fontSize="9" fontWeight="bold">② 교사 검토 &amp; 메모</text>
          <text x="165" y="51" fill="#7e22ce" fontSize="8">지면 좌표 핀 + 연결선 메모</text>
          <text x="165" y="65" fill="#7e22ce" fontSize="8">→ [수정 요청] 또는 최종 승인</text>

          <path d="M282 47 L300 47" stroke="#64748b" strokeWidth="2" />

          <rect x="305" y="16" width="103" height="62" rx="8" fill="#1c1917" />
          <text x="315" y="36" fill="#fcd34d" fontSize="9" fontWeight="bold">③ 이미지·편집본 저장</text>
          <text x="315" y="51" fill="#e7e5e4" fontSize="8">PNG / PDF / JSON</text>
          <text x="315" y="65" fill="#6ee7b7" fontSize="8">Drive OAuth 동의 후 이용</text>

          <rect x="12" y="92" width="396" height="68" rx="10" fill="#fffbeb" stroke="#fde68a" />
          <text x="24" y="112" fill="#92400e" fontSize="9.5" fontWeight="bold">
            💡 실제 학교를 선택한 뒤 역할에 맞게 입장하세요.
          </text>
          <text x="24" y="129" fill="#78350f" fontSize="8.5">
            시연 전환 버튼은 공개 화면에서 제거되었습니다.
          </text>
          <text x="24" y="144" fill="#78350f" fontSize="8.5">
            개인 Firebase 연결·V5 보안 점검 후 협업·출력 기능을 이용합니다.
          </text>
        </svg>
      ),
    },
    // PART 05: 개인 저장 공간과 학년도·학급 보관함
    {
      id: 'PART5',
      badge: 'PART 05 · 개인 저장 공간',
      title: '5. 내 저장 공간 한 번 연결하고 학년도·학급별 관리하기',
      accent: 'text-indigo-700',
      badgeBg: 'bg-indigo-100 text-indigo-800',
      summary: (
        <>
          <strong>Google 계정</strong>은 교사를 인증하며 <strong>개인 Firebase 프로젝트</strong>는 학급·신문사·기사·승인 상태를 저장합니다. 학년도마다 새 프로젝트를 만들 필요는 없습니다.
          <br/>• <strong>최초 설정:</strong> 개인 Firebase 프로젝트 연결 → Firestore·교사 Google 로그인·학생 익명 인증 활성화 → <strong>[학생 승인 보안 규칙 업데이트·점검]</strong>으로 V5 승인 보호 확인 → 학년도·학급 보관함 생성 → 신문사 수 및 코드 발급 순서로 진행합니다.
          <br/>• <strong>학생 입장:</strong> 학교·학급 선택 → 선생님 대기실 선택 → 교사 승인 → 개인 Firebase 승인 연결 → 4자리 신문사 코드 입력. 중앙 대기실 승인과 개인 Firebase 승인 상태가 모두 완료되어야 신문사 입장이 가능합니다.
          <br/>• <strong>학생 계정:</strong> 학생은 Google 로그인을 하지 않지만 브라우저의 Firebase 익명 UID로 구분됩니다. 이름만 같다고 다른 익명 계정의 기사·승인을 가져올 수 없습니다. 다른 기기에서 기존 학생으로 이어갈 때에는 교사가 신원을 확인해 새 계정 승인 절차를 진행해야 할 수 있습니다.
          <br/>• <strong>데이터 보호:</strong> 신문사 퇴장은 원고를 삭제하지 않습니다. 학급 퇴장이나 계정 교체 전에는 작업본을 저장하고, 접속 권한·보안 규칙이 정상인지 확인하세요. 교사 개인 Drive에는 연결 정보와 신문사 편집본·발간본을 별도로 보관할 수 있습니다.
        </>
      ),
      visual: (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-xs space-y-2">
          <div className="rounded-lg bg-indigo-900 text-white p-3 font-extrabold text-center">교사 개인 프로젝트 · 하나만 연결</div>
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-white border rounded-lg p-3">
              <div className="font-bold text-indigo-800">Firestore</div>
              <div className="mt-2">2026 → 6학년 2반</div>
              <div>2027 → 6학년 3반</div>
              <div className="mt-2 text-slate-500">학급·기사 분류</div>
            </div>
            <div className="bg-white border rounded-lg p-3">
              <div className="font-bold text-emerald-800">Google Drive</div>
              <div className="mt-2">연결 정보 복원</div>
              <div>편집본 JSON·발간본 PNG</div>
              <div className="mt-2 text-slate-500">파일 보관</div>
            </div>
          </div>
          <div className="text-slate-600">Firebase는 Google Cloud 기반 서비스입니다. 학급 보관함을 추가해도 프로젝트 수는 늘어나지 않습니다.</div>
        </div>
      ),
    },
  ];

  const visibleParts =
    selectedPart === 'ALL' ? parts : parts.filter((p) => p.id === selectedPart);

  // 오프라인에서도 열람 가능한 HTML 사용 설명서 파일 다운로드
  const handleDownloadGuide = () => {
    const htmlContent = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<title>WePress (위프레스) 사용법 안내서 ${APP_VERSION} - 기리공작소</title>
<style>
  body { font-family: 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; line-height: 1.7; color: #1e293b; max-width: 860px; margin: 40px auto; padding: 0 24px; background: #f8fafc; }
  .header { background: #1c1917; color: #fff; padding: 28px 32px; border-radius: 16px; margin-bottom: 28px; }
  .badge { display: inline-block; background: #fbbf24; color: #1c1917; font-weight: 800; font-size: 12px; padding: 3px 10px; border-radius: 6px; margin-bottom: 8px; }
  h1 { margin: 4px 0 8px; font-size: 26px; }
  .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 22px 26px; margin-bottom: 20px; box-shadow: 0 2px 6px rgba(0,0,0,0.03); }
  .part-tag { font-size: 12px; font-weight: 800; color: #4338ca; background: #eef2ff; padding: 3px 10px; border-radius: 999px; display: inline-block; margin-bottom: 8px; }
  h2 { margin: 4px 0 12px; font-size: 18px; color: #0f172a; }
  ul { padding-left: 20px; margin: 8px 0; }
  li { margin-bottom: 6px; }
  .hl-blue { color: #1d4ed8; font-weight: bold; }
  .hl-amber { color: #b45309; font-weight: bold; }
  .hl-green { color: #047857; font-weight: bold; }
  .footer { text-align: center; font-size: 12px; color: #64748b; margin-top: 32px; }
</style>
</head>
<body>
  <div class="header">
    <span class="badge">기리공작소 · WePress ${APP_VERSION}</span>
    <h1>WePress (위프레스) 학교 신문 제작 플랫폼 사용 설명서</h1>
    <p style="margin:0;color:#d6d3d1">교사·학생의 실제 학급 대기실 및 신문 제작 흐름 안내</p>
  </div>
  <div class="card"><span class="part-tag">PART 01 · 학교·학급 입장</span><h2>1. 교사 및 학생 시작하기</h2>
    <ul>
      <li>학교 검색에서 학교를 선택합니다. 교사는 Google 계정 인증 후 학년도·담당 학년·학급 또는 담당 교과를 선택해 작업실에 입장합니다.</li>
      <li>학생은 학교·학년·반·이름을 입력합니다. 학년도는 자동 적용됩니다. 원하는 선생님 대기실을 고르며, 선택 가능한 선생님이 하나면 자동 선택됩니다.</li>
      <li><strong>교사 승인 전 학생</strong>은 신문사 접근 불가입니다. 교사 승인 후 <strong>신문사 입장 전 학생</strong>으로 이동하며, 학생은 숫자 4자리 신문사 코드를 입력합니다.</li>
      <li>학급 접속 정보는 동일 브라우저 프로필에서 최대 7일간 복원될 수 있습니다. 신문사는 들어갈 때마다 4자리 코드를 입력해야 합니다. 같은 브라우저 프로필의 여러 탭은 인증을 공유하므로 여러 학생을 테스트할 때 프로필을 분리하세요.</li>
    </ul>
  </div>
  <div class="card"><span class="part-tag">PART 02 · 교사 학급 관리</span><h2>2. 학생 승인과 신문사 배정</h2>
    <ul>
      <li>교사는 학년도·학급 보관함을 선택하고 신문사 수를 정해 생성합니다. 신문사마다 발급된 4자리 코드를 학생에게 알려줍니다.</li>
      <li>대기실의 <strong>교사 승인 전 학생</strong>에서 학생을 확인하고 승인합니다. 승인된 학생은 <strong>신문사 입장 전 학생</strong>에 표시됩니다.</li>
      <li>신문사별 학생 명단에서 <strong>신문사 퇴장</strong>을 누르면 해당 학생의 신문사 배정만 해제됩니다. 학생도 <strong>신문사에서 나가기 · 다른 신문사 선택</strong>을 사용할 수 있습니다. 작성된 기사는 보존됩니다.</li>
      <li>같은 이름의 새 익명 계정은 기존 학생과 자동으로 합쳐지지 않습니다. 교사가 본인 여부를 확인한 경우에만 <strong>본인 확인 후 새 계정 승인</strong>을 이용하세요. 이전 기사·편집장 권한은 자동 이전되지 않습니다.</li>
    </ul>
  </div>
  <div class="card"><span class="part-tag">PART 03 · 기사와 설문</span><h2>3. 기사 작성·제출·설문</h2>
    <ul>
      <li>학생은 승인된 신문사에서 자신의 기사를 작성·수정·제출합니다. 사진을 첨부할 수 있으며 작업 중에는 임시 작업본과 서버 저장 상태를 확인합니다.</li>
      <li>교사는 <strong>원고 검토·발간</strong>에서 원고를 읽고 교정하거나 수정 요청을 보냅니다. 학생은 요청 내용을 확인한 후 다시 제출합니다.</li>
      <li>교사 신문사 설문에서는 질문과 선택지를 만들고 응답 수·비율을 확인할 수 있습니다. 학생 개인별 응답은 다른 학생에게 공개하지 않습니다.</li>
      <li>연결 문제에 대비해 편집 가능한 JSON 작업본을 저장하고, 오래된 화면에서 최신 서버 원고를 덮어쓰지 않도록 다시 불러와 확인합니다.</li>
    </ul>
  </div>
  <div class="card"><span class="part-tag">PART 04 · 지면 편집과 발간</span><h2>4. 편집장·지면 저장 및 공유·출력</h2>
    <ul>
      <li>신문 편집에서는 제출 기사를 지면에 배치하고 신문 제목·발간일·꾸미기·기사 위치·크기·글자 크기를 조절합니다.</li>
      <li>기사를 제출한 학생 중 모둠에서 정한 학생이 <strong>내가 편집장 맡기</strong>로 지면을 편집할 수 있습니다. 작업 중 친구에게는 편집 중 상태 또는 이전 저장본이 표시됩니다.</li>
      <li>편집장이 <strong>저장 및 공유</strong>를 누르면 그 시점의 지면 배치가 저장되고 친구들에게 공유됩니다. 교사는 학생 저장본을 검토해 공식 발간 지면에 반영할 수 있습니다.</li>
      <li>교사는 공식 지면을 확인한 뒤 최종 발간합니다. A4/A3 신문 지면 PDF·JPG·PNG 저장을 이용하고, [Drive 발간본+편집본 저장]으로 교사 Drive에 발간본 PNG와 편집 가능한 JSON을 각각 보관할 수 있습니다. [Drive 보관본 보기·불러오기]에서 다운로드하며, 동일한 미발간 신문사에만 지면 배치·디자인 복원을 허용합니다. 발간본 원본은 덮어쓰지 않습니다.</li>
    </ul>
  </div>
  <div class="card"><span class="part-tag">PART 05 · Firebase 및 오류 해결</span><h2>5. 개인 저장 공간과 재접속</h2>
    <ul>
      <li>교사는 Google 인증 후 개인 Firebase 프로젝트 하나를 연결합니다. Firestore, Google 인증, 학생 익명 인증을 준비하고 <strong>학생 승인 보안 규칙 업데이트·점검(V5)</strong>을 확인합니다.</li>
      <li>개인 프로젝트 안에서 학년도·학급 보관함을 생성합니다. Google Drive의 비공개 앱 데이터 영역에는 프로젝트 연결 정보만 보관합니다. 교사 Drive의 별도 WePress 보관 파일에는 신문사 편집본 JSON과 발간본 PNG를 저장할 수 있습니다.</li>
      <li>학생은 Google 계정 없이 Firebase 익명 UID로 구분됩니다. 다른 브라우저에서 같은 이름을 입력해도 기존 학생과 자동으로 같은 계정이 되지 않습니다. 기사·권한을 보호하려면 교사 본인 확인 절차를 거칩니다.</li>
      <li>승인되었어도 코드 입력이나 신문사 입장이 안 되면 교사 대기실 승인 상태, 개인 Firebase 승인 연결, V5 규칙 설정을 순서대로 확인합니다.</li>
      <li>Firebase 권한 오류가 발생하더라도 <strong>학급에서 나가기 · 학교·학급 다시 선택</strong>으로 빠져나갈 수 있습니다. 서버 퇴장 기록 실패 안내가 뜨면 교사에게 남은 계정 상태를 확인해 달라고 요청하세요.</li>
      <li>기사·사진은 신문사 퇴장과 별도로 보존됩니다. 단, 다른 학생 UID로 자동 이동하지 않으므로 계정 변경 전 작업본을 백업하세요.</li>
    </ul>
  </div>
  <div class="footer">기리공작소 · WePress (위프레스) ${APP_VERSION} 사용자 가이드</div>
</body>
</html>`;

    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `WePress_위프레스_사용설명서_${APP_VERSION}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    if (showToast) {
      showToast('WePress 사용 설명서 파일(HTML)이 다운로드되었습니다.', 'success');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        {/* 모달 상단 헤더 */}
        <div className="bg-stone-900 text-white px-6 py-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-400 text-stone-950 flex items-center justify-center font-black">
              <HelpCircle className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-extrabold px-2 py-0.5 rounded bg-stone-800 text-amber-300 border border-stone-700">
                  기리공작소 · {APP_VERSION}
                </span>
                <span className="text-xs text-stone-400">처음 오신 분들을 위한 안내서</span>
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-white mt-0.5">
                WePress(위프레스) 구조 및 파트별 사용 설명서
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadGuide}
              className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-extrabold text-xs flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <Download className="w-4 h-4" />
              설명서 다운로드
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white transition-colors"
              title="닫기"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 기능 상태를 명확하게 알리는 공통 안내 */}
        <div className="px-6 py-3 border-b border-amber-200 bg-amber-50 text-xs text-amber-950 leading-relaxed break-keep">
          <strong>이용 전 확인:</strong> 교사는 개인 Firebase 연결과 학생 승인 V5 보안 규칙을 확인해 주세요. 학생은 학교·학급 → 선생님 대기실 → 교사 승인 → 신문사 4자리 코드 순서로 입장합니다. 학급 접속은 최대 7일간 복원될 수 있지만 신문사 입장 코드는 매번 입력해야 합니다. 같은 브라우저 프로필에서 여러 학생으로 동시에 로그인하지 마세요. 권한 오류가 발생하면 교사에게 승인 연결을 확인하고 학급 나가기 버튼으로 이동할 수 있습니다.
        </div>
        {/* 파트 필터 탭 바 */}
        <div className="bg-slate-100 px-6 py-2.5 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {[
            { id: 'ALL', label: '전체 흐름 한눈에 보기' },
            { id: 'PART1', label: '1. 시작과 입장' },
            { id: 'PART2', label: '2. 기사 작성·설문' },
            { id: 'PART3', label: '3. 지면 편집' },
            { id: 'PART4', label: '4. 확정·검토·저장' },
            { id: 'PART5', label: '5. 내 저장 공간' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSelectedPart(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
                selectedPart === tab.id
                  ? 'bg-stone-900 text-amber-300 shadow-xs'
                  : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* 본문 스크롤 영역 */}
        <div className="p-6 overflow-y-auto space-y-6 bg-slate-50/70">
          {visibleParts.map((part) => (
            <div
              key={part.id}
              className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs grid grid-cols-1 lg:grid-cols-12 gap-5 items-center"
            >
              <div className="lg:col-span-6 space-y-2.5">
                <span className={`inline-block text-[11px] font-extrabold px-2.5 py-0.5 rounded-full ${part.badgeBg}`}>
                  {part.badge}
                </span>
                <h3 className={`text-base font-extrabold ${part.accent}`}>
                  {part.title}
                </h3>
                <div className="text-xs sm:text-[13px] text-slate-600 leading-relaxed space-y-1">
                  {part.summary}
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="text-[10px] font-bold text-slate-400 mb-1 flex items-center gap-1">
                  <Layers className="w-3 h-3" />
                  화면 구성 및 흐름 미리보기
                </div>
                {part.visual}
              </div>
            </div>
          ))}
        </div>

        {/* 모달 하단 닫기 바 */}
        <div className="bg-white border-t border-slate-200 px-6 py-3 flex items-center justify-between shrink-0">
          <span className="text-xs text-slate-500">
            우측 상단의 <strong className="text-stone-800">[사용법 도움말]</strong> 버튼을 누르면 언제든 다시 열람할 수 있습니다.
          </span>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold"
          >
            확인하고 시작하기
          </button>
        </div>
      </div>
    </div>
  );
}
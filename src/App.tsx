import { APP_VERSION } from './version';
import {USER_GUIDE_SECTIONS,QUICK_START,GUIDE_FLOW_STEPS,GUIDE_TROUBLESHOOTING,renderUserGuideHtml,type UserGuideSection} from './lib/userGuideContent';
import React, { useState, useEffect, useRef } from 'react';
import {
  Newspaper, BookOpen, LayoutGrid, Users, Search, CheckCircle2,
  Send, MessageSquarePlus, Sparkles, Download, UserCheck, ShieldAlert,
  FileText, BarChart3, Image as ImageIcon, Plus, Trash2, ArrowRightLeft,
  Check, X, Edit3, Eye, Lock, Unlock, RefreshCw, School, GraduationCap,
  ChevronRight, Bell, Move, Maximize2, StickyNote, FolderDown, LogOut,
  HelpCircle, Layers, CheckSquare, ExternalLink
} from 'lucide-react';
import {firebaseConnectionKey, getFirebaseConnection, saveFirebaseConnection, startTeacherFirebaseSetup, connectExistingTeacherFirebase, FirebaseLinkBlocked, retryFirebaseLink} from './lib/firebaseProvisioning';
import {storeConnectionInDrive, restoreConnectionFromDrive} from './lib/firebaseConnectionDrive';
import {numberedStudent} from './lib/roomStudentIdentity';
import TeacherStorageStatus,{StorageRoles,primaryAction} from './TeacherStorageStatus';
import {forgetLink,linkKeys,readFlag,storageErrorMessage,storageFailure} from './lib/teacherStorage';
import {preparePersonalFirestore,verifyPersonalGoogleAuthProvider,inspectPersonalFirestoreRules,WEPRESS_PERSONAL_RULES_VERSION} from './lib/firebaseFirestoreSetup';
import TeacherSetupHelp,{FirebaseFirstUse,FirebaseTermsLink} from './TeacherSetupHelp';
import PersonalClassFolders, {StorageTip} from './PersonalClassFolders';
import PersonalNewspapersPanel from './PersonalNewspapersPanel';
import ClassNumberSelect,{isValidClassNumber} from './ClassNumberSelect';
import {currentSchoolYear,readTeacherRecentClasses,rememberTeacherRecentClass,forgetTeacherRecentClass,recentIdentity} from './lib/teacherRecentClasses';
import {searchSchoolsCloudflare} from './lib/schoolLookupFirebase';
import FirebaseUsageMonitor from './FirebaseUsageMonitor';

// 교사·학생 입장 화면에서 사용하는 교과 목록
const SUBJECTS = ['국어', '도덕', '사회', '수학', '과학', '실과', '체육', '음악', '미술', '영어'];

// ============================================================================
// Firebase 기반 공통 랜딩 및 교사 작업실
// ============================================================================

export default function App({onClassroomJoin}:{onClassroomJoin?:(entry:{schoolId:string;schoolName:string;grade:number;classNum:number;name:string})=>Promise<void>}={}) {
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
  // 학생은 Firebase 학급 입장(ClassroomEntry)만 사용합니다.
  const [session, setSession] = useState(restoreTeacherSession);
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

  // 화면 전환 상태
  const [selectedModule, setSelectedModule] = useState('NEWSPAPER'); // 'NEWSPAPER' | 'ANTHOLOGY' | 'BOARD'

  // 전역 토스트 알림 메시지 (alert 대체)
  const [toast, setToast] = useState(null);
  const showToast = (message, type = 'info') => {
    setToast(message ? { message, type, id: Date.now() } : null);
  };

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  // 사용법 도움말 모달 상태
  const [showHelpModal, setShowHelpModal] = useState(false);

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
              title="WePress 쉬운 사용법 보기" aria-label="사용법 도움말 열기"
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
                : toast.type==='warning' ? 'bg-amber-100 text-amber-950 border-amber-400'
                : toast.type === 'success'
                ? 'bg-emerald-950 text-white border-emerald-800'
                : 'bg-stone-900 text-white border-stone-700'
            }`}
          >
            <Bell className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{toast.message}</span>
            <button onClick={() => setToast(null)} className="ml-2 opacity-80 hover:opacity-100" aria-label="알림 닫기">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* 메인 콘텐츠 영역 */}
      <main className="flex-1 flex flex-col">
        {selectedModule !== 'NEWSPAPER' ? (
          <FutureModulePlaceholder
            module={selectedModule}
            onBack={() => setSelectedModule('NEWSPAPER')}
          />
        ) : !session ? (
          <OnboardingLanding
            onClassroomJoin={onClassroomJoin}
            onCompleteSession={(newSession) => {
              if(newSession.role!=='TEACHER')return;
              setSession(newSession);
              if(window.location.hash!=='#/teacher')
                window.history.pushState({wepressStep:'#/teacher'},'','#/teacher');
              window.dispatchEvent(new Event('wepress:navigate'));
            }}
            showToast={showToast}
          />
        ) : session.role === 'TEACHER' ? (
          <TeacherWorkspace key={session.userId} session={session} showToast={showToast}/>
        ) : (
          <div role="alert" className="m-6 p-4 border rounded-xl text-amber-950 bg-amber-50">
            학생은 Firebase 학급 입장 화면을 이용해 주세요.
          </div>
        )}
      </main>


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

function OnboardingLanding({ onCompleteSession, showToast, onClassroomJoin }) {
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
  const [teacherType, setTeacherType] = useState<'HOMEROOM'|'SUBJECT'>('HOMEROOM');
  const [teacherYear,setTeacherYear]=useState(String(currentSchoolYear()));
  const [newTeacherProfile,setNewTeacherProfile]=useState(false);
  const [recentProfiles,setRecentProfiles]=useState([]); // 'HOMEROOM' | 'SUBJECT'
  const [grade, setGrade] = useState<number|''>('');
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

  const enterTeacherWorkspace = () => {
    onCompleteSession({
      role:'TEACHER',userId:googleUser.sub,name:userName.trim(),
      schoolId:selectedSchool.id,schoolName:selectedSchool.name,teacherType,
      year:Number(teacherYear),
      grade:grade?Number(grade):null,classNum:classNum?Number(classNum):null,
      grades:selectedGrades,subjects:selectedSubjects,
      loggedInGoogle:true,googleEmail:googleUser.email,googleCredential:googleUser.credential
    });
  };
  // 신문사 생성과 학급 관리는 교사의 개인 Firebase 작업실에서 수행합니다.

  // 학생 전용 설정 상태 (학년·학급 기본 미선택)
  const [studentGrade, setStudentGrade] = useState('');
  const [studentNumber,setStudentNumber]=useState('');
  const [studentClass, setStudentClass] = useState('');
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
  // 화면에서 바로 시연 데이터를 생성하지 않고 Firebase 학급 보관함을 사용합니다.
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
            선생님이 학교·학급별 신문사를 만들면, 학생은 학교·학년·반·번호·이름으로 입장합니다. 모둠별 신문사 코드를 입력하거나 개인 신문을 배정받아 기사를 쓰고 편집할 수 있습니다.
          </p>

          <div className="space-y-3 pt-2 border-t border-stone-800 text-xs text-stone-300">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>학급별로 신문사를 만들고 모둠마다 입장 코드 4자리 받기</span>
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
                <p className="text-xs text-slate-500">교사로 로그인한 후 학년도와 학급을 선택해 신문사를 만드세요.</p>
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
                  name:numberedStudent(studentNumber,userName)
                });
              }catch(error){
                showToast('학급 입장 실패: '+(error?.message||'교사에게 학급 등록을 확인해 주세요.'),'error');
              }finally{setClassroomJoinBusy(false);}
            }}>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-1">
                <h3 className="font-extrabold text-emerald-950">학생 학급 입장</h3>
                <p className="text-sm text-emerald-900 break-keep">
                  학교·학년·반·번호·이름을 입력하세요. 전에 쓰던 브라우저라면 진행 중인 신문을 바로 엽니다.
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
              <div className="grid grid-cols-[minmax(6rem,1fr)_2fr] gap-3">
              <label className="block text-xs font-bold text-slate-700">학생 번호
                <input value={studentNumber} onChange={e=>setStudentNumber(e.target.value.replace(/\D/g,'').slice(0,2))}
                  required inputMode="numeric" maxLength={2} pattern="0?[1-9]|[1-9][0-9]" placeholder="예: 10" autoComplete="off"
                  className="block mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm"/>
              </label>
              <label className="block text-xs font-bold text-slate-700">학생 이름
                <input value={userName} onChange={e=>setUserName(e.target.value)}
                  maxLength={36} required placeholder="예: 홍길동"
                  autoComplete="off"
                  className="block mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm"/>
              </label>
              </div>
              <p className="text-xs text-slate-500">
                1번은 1 또는 01로 입력해요. 이 브라우저는 입장 정보를 최대 7일간 기억해요. 처음 입장하거나 기기가 바뀌면 선생님이 확인해요.
              </p>
              <button type="submit" disabled={classroomJoinBusy||!selectedSchool||!studentGrade||!isValidClassNumber(studentClass)||!Number(studentNumber)||!userName.trim()}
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

function TeacherFirebaseSetup({ session, showToast, onStorageChanged, health, reportHealth,area,finish,reportRules }) {
  const [open,setOpen] = useState(false);
  const [wizardStep,setWizardStep] = useState(-1);
  const [stepDirection,setStepDirection] = useState('next');
  const steps=['먼저 읽어보기','Firebase 연결','로그인 설정','보안 규칙·저장 확인','학급 보관함'];

  const [mode,setMode] = useState('create');
  const [blockedLink,setBlockedLink]=useState<FirebaseLinkBlocked|null>(null);
  const [projectId,setProjectId] = useState(()=>'wepress-'+crypto.randomUUID().slice(0,8));
  const [projectIdMode,setProjectIdMode] = useState('auto');
  const [customProjectSuffix,setCustomProjectSuffix] = useState('');
  const validCustomSuffix = /^[a-z0-9][a-z0-9-]{1,21}[a-z0-9]$/.test(customProjectSuffix);
  const [busy,setBusy] = useState(false);
  const [progress,setProgress] = useState('');
  const [connection,setConnection] = useState(()=>getFirebaseConnection(session.userId));
  const flags=project=>linkKeys(session.userId,project,WEPRESS_PERSONAL_RULES_VERSION);
  const [savedOnDrive,setSavedOnDrive]=useState(()=>!!connection&&readFlag(flags(connection.projectId).backup,'yes'));
  const [driveBusy,setDriveBusy] = useState(false);
  const [providerChecking,setProviderChecking] = useState(false);
  const [providerReady,setProviderReady] = useState(false);
  const [providerMessage,setProviderMessage] = useState('');
  const [firestoreCheck,setFirestoreCheck]=useState('idle');
  const [firestoreMessage,setFirestoreMessage]=useState('');
  const [preparingFirestore,setPreparingFirestore]=useState(false);
  const verified=connection?.status==='READY'&&health==='connected';
  const needsRepair=connection?.status==='READY'&&health==='invalid';
  const canCheckRules=verified||connection?.status==='READY'&&health==='denied';
  const storageReady=verified&&firestoreCheck!=='error'&&firestoreCheck!=='checking';
  const canPrepare=!!connection&&!needsRepair&&(providerReady||canCheckRules||firestoreCheck==='ready');
  const rulesCheckKey=project=>flags(project).rules;
  const [rulesStatus,setRulesStatus]=useState(()=>
    connection?.status==='READY'&&readFlag(rulesCheckKey(connection.projectId))?'checked-on-device':'needs-check');
  const [rulesChecking,setRulesChecking]=useState(false);
  const [rulesNotice,setRulesNotice]=useState('');
  const [rulesBannerDismissed,setRulesBannerDismissed]=useState(false);
  const [rulesJustUpdated,setRulesJustUpdated]=useState(false);
  useEffect(()=>{reportRules(['outdated','unconfigured','custom','check-failed'].includes(rulesStatus));},[rulesStatus,reportRules]);
  const openRulesWizard=()=>{
    setRulesBannerDismissed(false);
    setWizardStep(canPrepare?2:1);
    setStepDirection('next');
    setOpen(true);
  };
  const confirmRulesVersion=async()=>{
    if(!connection||!session.googleCredential||!session.googleEmail||isWorking||!canCheckRules)return;
    setRulesChecking(true);setRulesNotice('');setRulesBannerDismissed(false);setRulesJustUpdated(false);
    try{
      const result=await inspectPersonalFirestoreRules({
        connection,clientId:GOOGLE_CLIENT_ID,ownerSub:session.userId,
        googleIdToken:session.googleCredential,email:session.googleEmail
      });
      if(result.status==='current'){
        try{localStorage.setItem(rulesCheckKey(connection.projectId),'verified');}catch{}
        setRulesStatus('checked-on-device');
        setRulesNotice('Firebase 서버의 보안 규칙 V'+result.version+' 게시를 확인했습니다.');
        setRulesJustUpdated(true);
      }else{
        try{localStorage.removeItem(rulesCheckKey(connection.projectId));}catch{}
        setRulesStatus(result.status);
        setRulesNotice(result.status==='outdated'
          ? '현재 규칙은 V'+(result.version??'미확인')+'입니다. V'+WEPRESS_PERSONAL_RULES_VERSION+' 업데이트가 필요합니다.'
          :result.status==='custom'
            ? 'WePress가 만든 보안 규칙이 아닙니다. 기존 사용자 설정을 보호하기 위해 자동으로 변경하지 않습니다.'
            :'Firestore 규칙이 아직 게시되지 않았습니다. 개인 Firebase 설정에서 먼저 준비하세요.');
      }
    }catch(error){
      try{localStorage.removeItem(rulesCheckKey(connection.projectId));}catch{}
      setRulesStatus('check-failed');
      setRulesNotice(storageErrorMessage(error));
      if(storageFailure(error)==='invalid')reportHealth('invalid');
    }finally{setRulesChecking(false);}
  };

  const isWorking=busy||driveBusy||preparingFirestore||providerChecking||rulesChecking;
  const recover=(choice)=>{
    if(!connection||isWorking)return;
    if(window.location.hash.startsWith('#/teacher/review/')){showToast('신문 편집을 저장하고 편집창을 닫은 뒤 변경하세요.','info');return;}
    const previous=connection.projectId;
    const next=choice==='existing'?'기존 Firebase를 다시 선택합니다.':choice==='create'?'새 Firebase 설정을 시작합니다. 기존 자료는 자동으로 옮겨지지 않습니다.':'이 브라우저에서 설정을 처음부터 시작합니다.';
    if(!window.confirm(previous+' 연결을 이 브라우저에서 해제할까요?\n'+next+'\nFirebase 자료와 Drive 백업은 삭제되지 않습니다. 다른 창에서 편집 중이라면 먼저 저장하세요.'))return;
    try{forgetLink(session.userId,connection,WEPRESS_PERSONAL_RULES_VERSION);}
    catch(e){showToast(storageErrorMessage(e),'error');return;}
    setConnection(null);setSavedOnDrive(false);setProviderReady(false);setProviderMessage('');
    setFirestoreCheck('idle');setFirestoreMessage('');setRulesStatus('needs-check');setRulesNotice('');
    setRulesBannerDismissed(false);setRulesJustUpdated(false);setProgress('');setCustomProjectSuffix('');setProjectIdMode('auto');
    setMode(choice==='existing'?'existing':'create');
    setProjectId(choice==='existing'?previous:'wepress-'+crypto.randomUUID().slice(0,8));
    setWizardStep(choice==='forget'?-1:0);setStepDirection('previous');setOpen(choice!=='forget');
    onStorageChanged();showToast('이 브라우저의 Firebase 연결을 해제했습니다.','success');
  };
  const setStep=(next)=>{
    if(next<-1||next>3||isWorking)return;
    if(next>=1&&!connection)return;
    if(next>=2&&!canPrepare){
      showToast('2단계에서 Firebase Google·익명 로그인 제공업체 설정을 확인해 주세요.','error');return;
    }
    if(next===3&&!storageReady){
      showToast('3단계 보안 규칙 및 저장 확인을 완료해야 학급 보관함을 사용할 수 있습니다.','error');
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

  // Browser best-effort close warning while teacher-approved rules are
  // being published. The server must still be rechecked after interruption.
  useEffect(()=>{
    if(!preparingFirestore)return;
    const warn=(event)=>{
      event.preventDefault();
      event.returnValue='';
    };
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[preparingFirestore]);

  // Initial setup and its real read/write/security smoke check form one step.
  // Reopening an already READY project performs a non-destructive smoke check.
  const runStorageCheck = async () => {
    if(!connection||!session.googleCredential||!session.googleEmail){
      showToast('개인 프로젝트 연결과 교사 Google 로그인을 먼저 완료해 주세요.','error');
      return;
    }
    if(isWorking||rulesStatus==='custom')return;
    if(!canPrepare){
      showToast('2단계 Google·익명 로그인 사전 확인을 완료해 주세요.','error');setWizardStep(1);return;
    }
    if(!window.confirm(
      connection.status==='READY'
        ? '승인된 학생만 신문사에 접근하도록 개인 Firebase 보안 규칙을 업데이트합니다. 기존 신문사·기사 데이터는 보존됩니다. Google 관리 권한 승인 후 진행할까요?'
        : '현재 연결된 개인 프로젝트에 데이터베이스·인증·보안 규칙을 준비합니다. 기존 사용자 지정 규칙은 덮어쓰지 않습니다. 계속할까요?'
    ))return;
    showToast(null);
    setPreparingFirestore(true);
    setRulesBannerDismissed(false);setRulesJustUpdated(false);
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
      const ready={...connection,status:'READY' as const};
      if(!saveFirebaseConnection(ready,connection))throw Error('이 브라우저에서 설정을 저장할 수 없습니다. 사이트 저장 권한을 확인하세요.');
      setConnection(ready);
      setFirestoreMessage('개인 데이터베이스·보안 규칙 V'+WEPRESS_PERSONAL_RULES_VERSION+'·저장 검증 완료');
      try{localStorage.setItem(rulesCheckKey(ready.projectId),'verified');}catch{}
      setRulesStatus('checked-on-device');setRulesNotice('최신 보안 규칙과 실제 저장을 확인했습니다.');
      setRulesJustUpdated(true);
      onStorageChanged?.();
      setFirestoreCheck('ready');
      setProgress('모든 저장 공간 점검 완료');
      showToast('저장 공간 준비 및 검증이 완료되었습니다.','success');
    }catch(e){
      const message=storageErrorMessage(e);
      if(storageFailure(e)==='invalid')reportHealth('invalid');
      setFirestoreCheck('error');
      try{localStorage.removeItem(rulesCheckKey(connection.projectId));}catch{}
      setRulesStatus('check-failed');setRulesJustUpdated(false);
      setRulesNotice('업데이트가 완료되지 않았습니다. '+message+' · 기존 자료는 유지됩니다.');
      setFirestoreMessage('설정 중단 · '+message);
      setProgress('설정 중단 · 기존 저장 공간과 데이터는 그대로 유지됩니다.');
      if(e?.name==='ApprovalInterrupted'){
        setRulesStatus('needs-check');setRulesNotice('');
        setProgress('');setFirestoreMessage(message);
        showToast(message,'warning');
      }else showToast('저장 공간 점검 실패: '+message,'error');
    }finally{
      setPreparingFirestore(false);
    }
  };
  const createOrConnect = async () => {
    const name = blockedLink?.projectId ?? (mode==='create' && projectIdMode==='custom'
      ? 'wepress-'+customProjectSuffix : projectId).trim();
    if(!blockedLink && mode==='create' && projectIdMode==='custom' && !validCustomSuffix){
      showToast('직접 입력하는 ID 뒷부분은 3~23자의 영문 소문자·숫자·하이픈이어야 하며 처음과 끝은 영문 또는 숫자여야 합니다.','error');
      return;
    }
    if(!name){showToast('프로젝트 ID가 필요합니다.','error');return;}
    if(isWorking)return;
    if(connection){showToast('이미 연결된 Firebase를 사용합니다.','info');return;}
    if(!window.confirm(
      blockedLink ? name+' 프로젝트에 Firebase 연결을 다시 시도합니다. 새 프로젝트는 만들지 않습니다. 계속할까요?'
      : mode==='create'
        ? '현재 Google 계정의 Cloud 프로젝트를 새로 만들고 Firebase 서비스를 추가합니다. Google 관리자 권한 동의가 필요하며 Google의 프로젝트 생성 정책이 적용됩니다. 계속할까요?'
        : '기존 Firebase 프로젝트에 대한 Google 계정의 관리 권한을 확인하고 WePress 연결 정보를 가져옵니다. 계속할까요?'
    ))return;
    setBusy(true);setProgress('Google 인증 요청 준비 중');
    try {
      const args={clientId:GOOGLE_CLIENT_ID,ownerSub:session.userId,projectId:name,onProgress:setProgress};
      const item=blockedLink
        ? await retryFirebaseLink(blockedLink,GOOGLE_CLIENT_ID,session.userId,setProgress)
        : mode==='create'
        ? await startTeacherFirebaseSetup({...args,displayName:'WePress '+name})
        : await connectExistingTeacherFirebase(args);
      setBlockedLink(null);
      setConnection(item);
      setRulesStatus('needs-check');setRulesNotice('');
      onStorageChanged?.();
      setFirestoreCheck('idle');setProviderReady(false);setProviderMessage('');
      setSavedOnDrive(false);
      setWizardStep(1);setStepDirection('next');setProgress('');
      showToast('Firebase를 등록했습니다. 이제 선생님과 학생 로그인을 설정하세요.','success');
    } catch(e) {
      showToast(storageErrorMessage(e),'error');
      if(e instanceof FirebaseLinkBlocked){
        setBlockedLink(e);
        setProgress('');
      }else{
        setProgress(storageErrorMessage(e)+(!blockedLink&&mode==='create'?' 프로젝트가 이미 만들어졌다면 [이전에 쓰던 공간 연결]을 선택하세요.':''));
      }
    } finally {setBusy(false);}
  };
  const verifyGoogleProvider=async()=>{
    if(!connection||isWorking)return;
    setProviderChecking(true);setProviderReady(false);setProviderMessage('');
    setProgress('Firebase Google 로그인 제공업체 확인 중');
    try{
      await verifyPersonalGoogleAuthProvider({connection,clientId:GOOGLE_CLIENT_ID,ownerSub:session.userId,googleIdToken:session.googleCredential,email:session.googleEmail});
      setProviderReady(true);
      setProviderMessage('선생님과 학생의 로그인 준비가 끝났습니다. 3단계에서 저장을 확인하세요.');
      setProgress('Google·익명 로그인 및 교사 Firebase 실제 인증 점검 통과');
    }catch(e){
      setProviderMessage(storageErrorMessage(e));
      setProgress('로그인 방법을 확인한 뒤 다시 시도하세요.');
    }finally{setProviderChecking(false);}
  };
  const saveLinkToDrive=async()=>{
    if(!connection||isWorking)return;
    setDriveBusy(true);setProgress('개인 Google Drive 앱 설정 영역 연결 요청');
    try{
      await storeConnectionInDrive(GOOGLE_CLIENT_ID,connection);
      setSavedOnDrive(true);
      try{localStorage.setItem(flags(connection.projectId).backup,'yes');}catch{}
      setProgress('개인 Google Drive에 연결 정보 저장 완료');
      showToast('다른 기기에서도 Google 로그인 후 설정을 복원할 수 있습니다.','success');
    }catch(e){showToast('Drive 저장 실패 · '+storageErrorMessage(e),'error');}
    finally{setDriveBusy(false);}
  };
  const restoreLinkFromDrive=async()=>{
    if(isWorking||connection)return;
    setDriveBusy(true);setProgress('개인 Google Drive의 연결 정보 확인');
    try{
      const item=await restoreConnectionFromDrive(GOOGLE_CLIENT_ID,session.userId);
      if(!item){showToast('이 Google 계정에는 저장된 Firebase 연결 정보가 없습니다.','info');return;}
      setConnection(item);
      setFirestoreCheck('idle');setProviderReady(false);setProviderMessage('');setFirestoreMessage('');
      setSavedOnDrive(true);setProjectId(item.projectId);setRulesStatus('needs-check');setRulesBannerDismissed(false);
      try{localStorage.setItem(flags(item.projectId).backup,'yes');}catch{}
      setProgress('');onStorageChanged();
      if(item.status==='READY')setOpen(false);else setWizardStep(1);
      showToast('Drive에서 연결 정보를 불러왔습니다. Firebase 연결을 확인하세요.','info');
    }catch(e){showToast('Drive 복원 실패 · '+storageErrorMessage(e),'error');}
    finally{setDriveBusy(false);}
  };
  return (
    <>
    {verified&&area==='drive'&&<section className="desk-card space-y-3">
      <h2 className="text-lg font-bold">Google Drive 백업</h2>
      <p>다른 컴퓨터에서 같은 수업용 Firebase를 연결할 수 있도록 연결 정보를 저장합니다.</p>
      <button type="button" className="desk-primary" disabled={isWorking} onClick={saveLinkToDrive}>
        {driveBusy?'저장 중…':savedOnDrive?'연결 정보 다시 저장':'연결 정보 백업'}</button>
      <p className="text-sm">완성된 신문과 편집본은 [발간·보관]에서 신문을 열어 [인쇄 및 Drive 보관]을 선택하세요.</p>
    </section>}
    <section hidden={verified&&area!=='firebase'} aria-label="수업 준비" className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
      <h3 className="font-extrabold text-base text-slate-900">수업 준비</h3>
      {verified?<details className="text-sm">
        <summary className="cursor-pointer font-bold text-indigo-900">수업용 Firebase와 Google Drive 백업의 차이</summary>
        <div className="pt-3"><StorageRoles/></div>
      </details>:<StorageRoles/>}
      {!connection?<div className="space-y-3">
        <h4 className="text-sm font-bold text-slate-900">처음 사용하신다면 선생님의 Google 계정으로 Firebase를 한 번만 설정하세요.</h4>
        <ol className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
          <li className="font-bold text-indigo-900">1. Firebase 연결</li>
          <li>2. 교사·학생 로그인 설정</li>
          <li>3. 보안 규칙과 저장 확인</li>
          <li>4. 학급과 신문사 준비</li>
        </ol>
        <button type="button" disabled={isWorking} onClick={()=>{setWizardStep(blockedLink?0:-1);setStepDirection('next');setOpen(true);}}
          className={primaryAction}>{blockedLink?'Firebase 설정 이어하기':'Firebase 설정 시작하기'}</button>
        <p className="text-xs text-slate-600">다른 컴퓨터에서 사용하셨다면 1단계에서 기존 Firebase를 연결하세요.</p>
      </div>:<TeacherStorageStatus project={connection.projectId}
        health={connection.status==='READY'?health:'setup'} busy={isWorking}
        retry={onStorageChanged} change={recover} inspect={confirmRulesVersion}
        openSetup={()=>{setWizardStep(storageReady?3:1);setStepDirection('next');setOpen(true);}}
        version={WEPRESS_PERSONAL_RULES_VERSION} checked={rulesStatus==='checked-on-device'}/>}
      {!open&&canCheckRules&&(!rulesBannerDismissed||preparingFirestore||rulesChecking)&&
        (rulesStatus!=='checked-on-device'||rulesJustUpdated||preparingFirestore||rulesChecking)&&
        <aside role="status" aria-live="polite" aria-label="WePress 보안 규칙 업데이트"
          className="rounded-xl border border-indigo-200 bg-white px-4 py-3 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-slate-900">
                {preparingFirestore?'보안 규칙 업데이트 진행 중':
                  rulesChecking?'Firebase 보안 규칙 확인 중':
                  rulesJustUpdated&&rulesStatus==='checked-on-device'?'✓ 보안 규칙 확인 완료':
                  rulesStatus==='check-failed'?'업데이트 상태를 확인해 주세요':
                  rulesStatus==='outdated'?'새 보안 규칙이 필요합니다':
                  rulesStatus==='custom'?'직접 설정한 규칙이 있습니다':rulesStatus==='unconfigured'?'보안 규칙 설정이 필요합니다':'보안 규칙 버전을 확인해 주세요'}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-700">
                {preparingFirestore?'Firebase 서버에 보안 규칙을 적용하고 저장 기능을 확인하고 있습니다.':
                  rulesChecking?'교사 계정으로 실제 서버에 게시된 규칙을 확인하고 있습니다.':
                  rulesJustUpdated&&rulesStatus==='checked-on-device'?'최신 규칙 V'+WEPRESS_PERSONAL_RULES_VERSION+' 확인이 완료됐습니다.':
                  rulesStatus==='custom'?'사용자 지정 규칙을 발견했습니다. 자동으로 덮어쓰지 않습니다.':
                  rulesStatus==='check-failed'?'실제 확인이나 업데이트를 완료하지 못했습니다. 다시 점검할 수 있습니다.':
                  rulesStatus==='outdated'||rulesStatus==='unconfigured'?'학생과 기사를 주고받기 전에 설정을 마쳐 주세요.':
                  '이 브라우저에는 최신 규칙 V'+WEPRESS_PERSONAL_RULES_VERSION+' 확인 기록이 없습니다. [실제 규칙 확인]은 적용된 규칙을 읽기만 합니다.'}
              </p>
            </div>
            {!preparingFirestore&&!rulesChecking&&
              <button type="button" aria-label="업데이트 알림 닫기"
                onClick={()=>{setRulesBannerDismissed(true);setRulesJustUpdated(false);}}
                className="shrink-0 rounded-md border border-slate-200 px-2 py-1 text-slate-600 hover:bg-slate-100">
                ×
              </button>}
          </div>
          {(preparingFirestore||rulesChecking)&&<>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100" aria-label="업데이트 작업 중">
              <div className="h-full w-1/2 animate-pulse rounded-full bg-indigo-600"/>
            </div>
            <p className="text-xs font-semibold text-amber-800">
              완료 안내가 나타날 때까지 브라우저를 닫거나 기기를 끄지 마세요.
            </p>
            {preparingFirestore&&progress&&<p className="text-[11px] text-slate-600">{progress}</p>}
          </>}
          {!preparingFirestore&&!rulesChecking&&rulesNotice&&
            <p className="text-xs text-slate-700 break-words">{rulesNotice}</p>}
          {!preparingFirestore&&!rulesChecking&&!(rulesJustUpdated&&rulesStatus==='checked-on-device')&&
            <div className="flex flex-wrap justify-end gap-2">
              {(rulesStatus==='outdated'||rulesStatus==='unconfigured')&&
                <button type="button" onClick={openRulesWizard} disabled={isWorking}
                  className="rounded-lg bg-indigo-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">
                  보안 규칙 업데이트
                </button>}
            </div>}
        </aside>}
    </section>
      {open&&<div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/65 p-3 sm:p-6"
          role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)closeWizard();}}>
        <div role="dialog" aria-modal="true" aria-labelledby="wepress-firebase-wizard-title"
          className="w-full max-w-2xl max-h-[min(88vh,850px)] min-h-[420px] bg-white rounded-2xl shadow-2xl border border-indigo-200 flex flex-col overflow-hidden">
          <div className="shrink-0 border-b border-slate-200 px-4 sm:px-6 pt-4 pb-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 id="wepress-firebase-wizard-title" className="font-extrabold text-base text-indigo-950">개인 Firebase 설정</h2>
                <p className="text-xs text-slate-600">{wizardStep===-1?'시작 안내 · 설정은 네 단계로 진행해요':(wizardStep+1)+' / 4단계 · '+steps[wizardStep+1]}</p>
              </div>
              <button type="button" aria-label="설정 창 닫기" disabled={isWorking}
                onClick={closeWizard} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-bold disabled:opacity-40">닫기 ×</button>
            </div>
            <div className="grid grid-cols-5 gap-1 mt-4" role="list" aria-label="설정 진행 상황">
              {steps.map((name,index)=>{
                const target=index-1;
                const complete=index===0?wizardStep>=0:index===1?!!connection:index===2?canPrepare:index===3?storageReady:false;
                const allowed=index<=1||(index===2&&!!connection)||(index===3&&canPrepare)||(index===4&&storageReady);
                return <button key={name} type="button" disabled={!allowed||isWorking}
                  onClick={()=>setStep(target)} role="listitem"
                  aria-current={wizardStep===target?'step':undefined}
                  className={'rounded-lg border px-1 py-2 text-[10px] sm:text-xs font-bold min-w-0 disabled:opacity-50 '+
                    (wizardStep===target?'bg-indigo-900 text-white border-indigo-900':
                      complete?'bg-emerald-50 text-emerald-900 border-emerald-300':'bg-slate-50 text-slate-600 border-slate-200')}>
                  <span className="block">{complete?'✓':index===0?'안내':index}</span>
                  <span className="block break-keep">{name}</span>
                </button>;
              })}
            </div>
            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden mt-3">
              <div className="h-full bg-indigo-600 transition-all duration-300"
                style={{width:((wizardStep+2)/steps.length*100)+'%'}}/>
            </div>
          </div>
          <div className="relative flex-1 overflow-y-auto overflow-x-hidden px-4 sm:px-6 py-5" aria-live="polite">
            <div key={wizardStep}
              className={stepDirection==='next'?'wepress-wizard-next':'wepress-wizard-previous'}>
              {!(wizardStep===0&&(connection||blockedLink))&&<TeacherSetupHelp step={wizardStep}/>}
              {wizardStep===-1&&<div className="space-y-4">
                {!connection&&!blockedLink&&<FirebaseFirstUse/>}
                <StorageRoles/>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 space-y-1">
                  <p className="font-extrabold text-sm text-emerald-950">학생 작업물은 누구의 공간에 저장되나요?</p>
                  <p className="text-xs leading-relaxed text-emerald-950">학생의 기사·편집 데이터는 <strong>교사 개인 Firebase</strong>에 저장되며, 개발자 계정의 중앙 작업물 저장소에 모아 보관하지 않습니다. Drive 백업도 선생님 본인 계정에 저장됩니다.</p>
                  <p className="text-[11px] leading-relaxed text-emerald-900">※ 학급 검색·교사 선택·학생 승인 대기에 필요한 기본 연결 정보는 별도 운영 시스템에서 처리합니다. 기사와 편집본이 중앙에 저장된다는 뜻은 아닙니다.</p>
                </div>
              </div>}
              {wizardStep===0&&<div><div className="space-y-3">
            <h3 className="font-extrabold text-sm text-slate-900">1 · 수업용 Firebase 연결 <StorageTip topic="project"/></h3>
            {connection?<div className="space-y-2">
              <p className="text-sm">같은 Firebase를 계속 쓰려면 다음 단계로 이동하세요.</p>
              <TeacherStorageStatus project={connection.projectId} health={connection.status==='READY'?health:'setup'}
                busy={isWorking} retry={()=>{setOpen(false);onStorageChanged();}} change={recover}
                inspect={()=>{setOpen(false);void confirmRulesVersion();}} version={WEPRESS_PERSONAL_RULES_VERSION} checked={rulesStatus==='checked-on-device'}/>
            </div>:blockedLink?<div className="space-y-3">
              <FirebaseFirstUse project={blockedLink.projectId}/>
              <button type="button" className={primaryAction} disabled={isWorking} onClick={createOrConnect}>
                {busy?'연결 확인 중…':'같은 프로젝트로 다시 시도'}
              </button>
              <button type="button" className="block text-xs text-slate-600 underline" disabled={isWorking}
                onClick={()=>{setProjectId(blockedLink.projectId);setMode('existing');setBlockedLink(null);setProgress('');}}>
                이미 Firebase 연결을 마쳤거나 다른 프로젝트를 사용하려면 기존 프로젝트 선택
              </button>
            </div>:<>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
              <span>처음이라면 같은 Google 계정으로 약관을 먼저 확인하세요.</span>
              <FirebaseTermsLink/>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" aria-pressed={mode==='create'} onClick={()=>{if(mode!=='create')setProjectId('wepress-'+crypto.randomUUID().slice(0,8));setMode('create');setProgress('');}} disabled={isWorking}
                className={`rounded-lg px-3 py-2 text-xs font-bold border ${mode==='create'?'bg-indigo-900 text-white border-indigo-900':'bg-white text-slate-700 border-slate-300'}`}>
                처음 사용 · 새로 만들기
              </button>
              <button type="button" aria-pressed={mode==='existing'} onClick={()=>{if(mode!=='existing')setProjectId('');setMode('existing');setProgress('');}} disabled={isWorking}
                className={`rounded-lg px-3 py-2 text-xs font-bold border ${mode==='existing'?'bg-indigo-900 text-white border-indigo-900':'bg-white text-slate-700 border-slate-300'}`}>
                이전에 쓰던 공간 연결
              </button>
              <button type="button" disabled={busy||driveBusy} onClick={restoreLinkFromDrive}
                className="rounded-lg border px-3 py-2 text-xs font-bold disabled:opacity-50">
                Google Drive에 저장한 연결 정보 불러오기
              </button>
            </div>
            <p className="text-xs leading-relaxed text-slate-600 break-keep">
              선생님 계정에 저장 공간을 만들거나 연결하려면 Google의 관리 권한을 허용해야 합니다. 학교 계정 설정에 따라 자동으로 만들 수 없는 경우도 있습니다.
              Google 계정마다 만들 수 있는 공간 수에 제한이 있습니다. 새 학년에는 기존 공간에서 학급만 추가하세요.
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
                    value={projectId}
                    readOnly={mode==='create'}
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
                {busy?'Google 확인 중…':mode==='create'?'새 Firebase 만들기':'기존 Firebase 연결'}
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
            </>}
          </div></div>}
              {wizardStep===1&&<div>
                <div className="space-y-3">
            <h3 className="font-extrabold text-sm text-slate-900">2 · 선생님과 학생 로그인 설정 <StorageTip topic="drive"/></h3>
          </div>
                <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3">
                  <h4 className="text-sm font-extrabold text-amber-950">필수 · Google에서 두 가지 로그인 방법 켜기</h4>
                  <p className="text-xs text-amber-950">아래 링크로 설정 화면을 열고 순서대로 따라 하세요. 완료 후 이 창으로 돌아오세요.</p>
                  <ol className="list-decimal pl-5 text-xs text-amber-950 space-y-1.5">
                    <li>
                      <span>아래 링크로 연결한 Firebase 프로젝트를 엽니다.</span>
                      {connection&&<div className="mt-2"><a href={'https://console.firebase.google.com/project/'+encodeURIComponent(connection.projectId)+'/authentication/providers'}
                        target="_blank" rel="noreferrer" className="inline-block text-xs font-bold underline text-indigo-900">
                        내 Firebase 프로젝트 [로그인 방법] 열기 ↗
                      </a></div>}
                    </li>
                    <li>왼쪽 <strong>[Authentication]</strong>(로그인 관리) 메뉴를 누릅니다. 처음 사용하는 프로젝트라면 <strong>[시작하기]</strong>를 먼저 누릅니다.</li>
                    <li>
                      <strong>Google 로그인 설정</strong> — <strong>[로그인 방법]</strong> 탭에서 <strong>[Google]</strong>을 선택하여 먼저 저장하고, 다시 열어 위프레스 ID를 등록합니다.
                      <div className="mt-2 space-y-2">
                        <div><strong>3-1.</strong> <strong>[사용 설정]</strong>을 켜고 프로젝트 지원 이메일을 선택한 다음, 화면 아래 <strong>[저장]</strong>을 누릅니다. 제공업체 목록으로 돌아오면 <strong>[Google]</strong>을 다시 클릭하여 설정 화면을 엽니다.</div>
                        <div><strong>3-2.</strong> 다시 연 Google 설정 화면에서 <strong>[외부 프로젝트의 클라이언트 ID 허용 목록]</strong>(Safelist client IDs from external projects)을 펼쳐 아래 WePress OAuth 클라이언트 ID를 추가하고 <strong>[저장]</strong>을 누릅니다.
                          <div className="mt-2 rounded-lg bg-white border border-amber-300 p-2">
                            <p className="font-bold mb-1">아래 ID를 복사해 붙여 넣으세요. 위프레스를 로그인 가능한 앱으로 등록하는 값입니다.</p>
                            <code className="block break-all select-all text-[11px]">{GOOGLE_CLIENT_ID}</code>
                            <button type="button" className="mt-2 rounded bg-indigo-900 px-2 py-1.5 text-white font-bold"
                              onClick={()=>navigator.clipboard?.writeText(GOOGLE_CLIENT_ID).then(()=>showToast('OAuth 클라이언트 ID를 복사했습니다.','success')).catch(()=>showToast('클라이언트 ID를 직접 선택해 복사해 주세요.','info'))}>ID 복사</button>
                          </div>
                        </div>
                      </div>
                    </li>
                    <li><strong>[Google]</strong> 저장 후 제공업체 목록에서 <strong>[새 제공업체 추가]</strong>를 누릅니다. 선택 화면에서 <strong>[익명]</strong>을 선택하고 <strong>[사용 설정] → [저장]</strong>합니다. 이미 활성화되어 있으면 건너뜁니다.
                      <div className="mt-2 rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm leading-relaxed">
                        <strong>익명 로그인은 켜고, ‘익명 사용자 자동 정리’는 꺼 두세요.</strong>
                        <p>자동 정리 항목이 보이면 선택하지 마세요. 계정을 만든 지 30일이 지나면 수업 중인 학생도 기존 작업에 다시 연결하기 어려울 수 있습니다. 항목이 없으면 그대로 진행하세요.</p>
                      </div>
                    </li>
                    <li>WePress로 돌아와 아래 <strong>[Google·익명 로그인 설정 확인]</strong>을 누릅니다. 선생님 계정으로 실제로 들어갈 수 있는지 확인합니다.</li>
                  </ol>

                  <p className="text-xs text-amber-950">확인할 때 Google 관리 권한을 요청합니다. 로그인 방법이 꺼져 있으면 위프레스가 사용 설정을 시도합니다.</p>
                  <div><button type="button" disabled={!connection||isWorking} onClick={verifyGoogleProvider}
                    className="rounded-lg bg-amber-800 px-4 py-2.5 text-white text-xs font-extrabold disabled:opacity-40">
                    {providerChecking?'Google·익명 로그인 확인 중…':'Google·익명 로그인 설정 확인'}
                  </button></div>
                  {providerMessage&&<div role="status" aria-live="polite" className={'rounded-lg border p-3 text-sm font-semibold leading-relaxed break-words '+(providerReady?'border-emerald-300 bg-emerald-50 text-emerald-900':'border-rose-300 bg-rose-50 text-rose-900')}><strong className="block mb-1">{providerReady?'✓ 로그인 설정 확인 완료':'⚠ 로그인 설정 확인 실패'}</strong>{providerMessage}</div>}
                  {!canPrepare&&<p className="text-xs font-semibold text-amber-950">Google·익명 로그인 확인 완료 후 다음 단계로 이동할 수 있습니다.</p>}
                </div>
                <details className="mt-3 rounded-xl border p-3 text-xs leading-relaxed">
                  <summary className="cursor-pointer font-bold text-indigo-900">선택 · 다른 컴퓨터에서 연결 정보를 다시 쓰려면</summary>
                  <p className="my-2">내 Google Drive에 Firebase에 연결하는 정보만 보관합니다. 다른 컴퓨터에서 같은 계정으로 로그인하고 1단계에서 불러오세요. 이 과정은 건너뛰어도 됩니다.</p>
                  <button type="button" disabled={!connection||isWorking} onClick={saveLinkToDrive}
                    className="rounded-lg bg-emerald-800 px-4 py-2 text-white font-bold disabled:opacity-40">
                    {savedOnDrive?'내 Drive에 연결 정보 다시 저장':'내 Drive에 연결 정보 저장'}
                  </button>
                </details>
              </div>}
              {wizardStep===2&&<div><div className="space-y-3">
            <h3 className="font-extrabold text-sm text-slate-900">3 · 저장 공간 준비 및 연결 확인 <StorageTip topic="firestore"/></h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Google 승인 창이 뜨면 저장 공간을 만든 계정을 선택하세요. 기사와 지면을 기록하는 곳을 Google에서 Firestore라고 부릅니다.
              처음 만드는 저장 공간의 위치는 서울입니다. 기존 저장 공간의 위치는 바뀌지 않습니다.
            </p>
            <p className="text-xs font-semibold text-slate-700">{rulesStatus==='custom'?'직접 설정한 규칙은 변경하지 않습니다. 해당 프로젝트 관리자에게 확인하세요.':'완료될 때까지 이 창을 열어 두세요.'}</p>
            <button type="button" disabled={!connection||!session.googleCredential||isWorking||!canPrepare||rulesStatus==='custom'}
              onClick={runStorageCheck}
              className="rounded-lg bg-indigo-900 px-4 py-2.5 text-white text-xs font-extrabold disabled:opacity-40">
                {preparingFirestore?'저장 공간 준비·점검 중…':firestoreCheck==='error'?'다시 시도':connection?.status==='READY'?'학생 승인 보안 규칙 업데이트·점검':'저장 공간 준비 및 연결 확인'}
            </button>
            {preparingFirestore&&<p role="status" className="text-xs text-indigo-800">현재 단계: {progress||'준비 중…'} · 완료 전까지 창을 닫지 마세요.</p>}
            {firestoreMessage && <p role="status" className={`text-xs ${firestoreCheck==='ready'?'text-emerald-800':'text-amber-800'}`}>{firestoreMessage}</p>}
            {firestoreCheck==='error'&&connection&&<div className="space-y-2 text-sm">
              <p>로그인 설정이 맞지 않으면 2단계를, 프로젝트를 바꾸려면 1단계를 선택하세요.</p>
              <button type="button" disabled={isWorking} className="rounded-lg border px-3 py-2 font-bold" onClick={()=>setStep(1)}>로그인 설정 다시 확인</button>
              <button type="button" disabled={isWorking} className="rounded-lg border px-3 py-2 font-bold" onClick={()=>setStep(0)}>저장 공간 확인·변경</button>
            </div>}
          </div></div>}
              {wizardStep===3&&<div className="space-y-4">
                <h3 className="font-extrabold text-sm text-slate-900">4 · 학급 보관함 관리</h3>
                <p className="text-xs text-slate-600">개인 저장 공간의 보안 설정을 완료했습니다. 학년도·학급 보관함을 추가하거나 확인할 수 있습니다.</p>
                {storageReady&&<PersonalClassFolders
                  connection={connection} session={session} showToast={showToast} onFolderAdded={onStorageChanged}/>}
              </div>}
              {progress&&<p role="status" className="mt-4 text-xs font-semibold text-indigo-700 break-words">{progress}</p>}
            </div>
          </div>
          <div className="shrink-0 border-t border-slate-200 bg-slate-50 px-4 sm:px-6 py-3 flex justify-between items-center gap-2">
            <button type="button" disabled={wizardStep===-1||isWorking}
              onClick={()=>setStep(wizardStep-1)}
              className="rounded-lg border border-slate-300 bg-white text-slate-700 px-4 py-2.5 text-xs font-bold disabled:opacity-40">
              ← 이전 단계
            </button>
            {wizardStep===3?
            <button type="button" disabled={isWorking} onClick={()=>{closeWizard();finish();}}
                className="rounded-lg bg-emerald-800 text-white px-4 py-2.5 text-xs font-bold disabled:opacity-40">
                설정 마치기 ✓
              </button>:
              <button type="button" disabled={isWorking||(wizardStep===0&&(!connection||needsRepair))||(wizardStep===1&&!canPrepare)||(wizardStep===2&&!storageReady)}
                onClick={()=>setStep(wizardStep+1)}
                className="rounded-lg bg-indigo-900 text-white px-4 py-2.5 text-xs font-bold disabled:opacity-40">
                {wizardStep===-1?'확인하고 설정 시작하기 →':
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
    </>
  );
}

export function TeacherWorkspace({ session, showToast }) {
  const [storageRevision,setStorageRevision] = useState(0);
  const [health,setHealth]=useState('checking');
  const [externalChange,setExternalChange]=useState(false);
  const [area,setArea]=useState('');
  const [rulesWarning,setRulesWarning]=useState(false);
  const refreshPersonalStorage=()=>{setHealth('checking');setStorageRevision(v=>v+1);};
  useEffect(()=>{
    const changed=(e)=>{if(e.storageArea===localStorage&&(e.key===null||e.key===firebaseConnectionKey(session.userId)))setExternalChange(true);};
    window.addEventListener('storage',changed);
    return ()=>window.removeEventListener('storage',changed);
  },[session.userId]);
  if(externalChange)return <div role="alert" className="m-6 p-5 rounded-xl bg-amber-50 text-amber-950">
    다른 탭에서 저장 공간 연결이 변경되었습니다. 새로고침해서 사용할 공간을 확인하세요.
    <button type="button" className="ml-3 underline font-bold" onClick={()=>window.location.reload()}>새로고침</button>
  </div>;
  return (
    <div className="wp-desk max-w-7xl mx-auto w-full px-3 sm:px-5 py-4">
      {health!=='connected'&&<h1 className="text-xl font-extrabold mb-3">{session.name}의 신문 제작실</h1>}
      <PersonalNewspapersPanel key={storageRevision} session={session} showToast={showToast} reportHealth={setHealth}
        area={area} setArea={setArea} rulesWarning={rulesWarning}/>
      <TeacherFirebaseSetup session={session} showToast={showToast} health={health} reportHealth={setHealth}
        area={area} reportRules={setRulesWarning} finish={()=>setArea('')} onStorageChanged={refreshPersonalStorage}/>
      {health==='connected'&&area==='usage'&&<FirebaseUsageMonitor ownerSub={session.userId} clientId={GOOGLE_CLIENT_ID}/>} 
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

function GuideSummary({section}:{section:UserGuideSection}){
  return <div className="space-y-2">
    <p className="font-medium text-slate-700">{section.intro}</p>
    <ol className="list-decimal pl-5 space-y-1.5">
      {section.steps.map(step=><li key={step.label}>
        <strong className="text-slate-800">{step.label}</strong> — {step.description}
      </li>)}
    </ol>
    {section.note&&<p className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] sm:text-xs text-slate-600">
      {section.note}
    </p>}
  </div>;
}

function GuideFlow({steps}:{steps:readonly string[]}){
  return <div className="rounded-xl border border-indigo-100 bg-indigo-50/80 p-4">
    <p className="text-xs font-extrabold text-indigo-900 mb-3">한눈에 보는 순서</p>
    <ol className="space-y-2" aria-label="이용 순서">
      {steps.map((step,index)=><li key={step} className="flex items-center gap-3 rounded-lg border border-indigo-100 bg-white p-2.5">
        <span className="w-7 h-7 rounded-full bg-indigo-900 text-white flex items-center justify-center text-xs font-bold shrink-0">{index+1}</span>
        <span className="text-xs sm:text-sm font-semibold text-indigo-950">{step}</span>
      </li>)}
    </ol>
  </div>;
}

function UserGuideModal({ onClose, showToast }) {
  const [selectedPart, setSelectedPart] = useState('ALL');

  const parts = [
    {
      id: 'PART1',
      badge: '1 · 교사와 학생 입장',
      title: USER_GUIDE_SECTIONS[0].title,
      accent: 'text-indigo-700',
      badgeBg: 'bg-indigo-100 text-indigo-800',
      summary: <GuideSummary section={USER_GUIDE_SECTIONS[0]}/>,
      visual: <GuideFlow steps={GUIDE_FLOW_STEPS.PART1}/>,
    },
    {
      id: 'PART2',
      badge: '2 · 기사와 설문',
      title: USER_GUIDE_SECTIONS[1].title,
      accent: 'text-emerald-700',
      badgeBg: 'bg-emerald-100 text-emerald-800',
      summary: <GuideSummary section={USER_GUIDE_SECTIONS[1]}/>,
      visual: <GuideFlow steps={GUIDE_FLOW_STEPS.PART2}/>,
    },
    {
      id: 'PART3',
      badge: '3 · 신문 꾸미기',
      title: USER_GUIDE_SECTIONS[2].title,
      accent: 'text-amber-700',
      badgeBg: 'bg-amber-100 text-amber-900',
      summary: <GuideSummary section={USER_GUIDE_SECTIONS[2]}/>,
      visual: <GuideFlow steps={GUIDE_FLOW_STEPS.PART3}/>,
    },
    {
      id: 'PART4',
      badge: '4 · 검토와 발간',
      title: USER_GUIDE_SECTIONS[3].title,
      accent: 'text-purple-700',
      badgeBg: 'bg-purple-100 text-purple-800',
      summary: <GuideSummary section={USER_GUIDE_SECTIONS[3]}/>,
      visual: <GuideFlow steps={GUIDE_FLOW_STEPS.PART4}/>,
    },
    // PART 05: 개인 저장 공간과 학년도·학급 보관함
    {
      id: 'PART5',
      badge: '5 · 첫 설정',
      title: USER_GUIDE_SECTIONS[4].title,
      accent: 'text-indigo-700',
      badgeBg: 'bg-indigo-100 text-indigo-800',
      summary: <GuideSummary section={USER_GUIDE_SECTIONS[4]}/>,
      visual: <GuideFlow steps={GUIDE_FLOW_STEPS.PART5}/>,
    },
  ];

  const visibleParts =
    selectedPart === 'ALL' ? parts : parts.filter((p) => p.id === selectedPart);

  // 오프라인에서도 열람 가능한 HTML 사용 설명서 파일 다운로드
  const handleDownloadGuide = () => {
    const htmlContent = renderUserGuideHtml(APP_VERSION);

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
      <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden" role="dialog" aria-modal="true" aria-label="WePress 사용법 도움말">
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
                WePress(위프레스) 쉬운 사용법
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button type="button"
              onClick={()=>{
                // Bookmarkable help route works on both /WePress/ and /WePress/test/.
                // No account information or student work is shared with this page.
                const url=new URL(window.location.pathname,window.location.origin);
                url.searchParams.set('guide','1');
                window.open(url.toString(),'_blank','noopener,noreferrer,width=980,height=800');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-600 bg-stone-800 px-2.5 sm:px-3.5 py-2 text-xs font-bold text-white hover:bg-stone-700 transition-colors"
              title="사용법을 새 창에서 열어 보면서 따라 하기"
              aria-label="사용법을 새 창에서 열기"
            >
              <ExternalLink className="w-4 h-4" aria-hidden="true"/>
              <span className="hidden sm:inline">새 창에서 보기</span>
            </button>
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
              title="닫기" aria-label="사용법 도움말 닫기"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 파트 필터 탭 바 */}
        <div className="bg-slate-100 px-6 py-2.5 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {[
            { id: 'ALL', label: '처음 시작하기' },
            { id: 'PART1', label: '1. 교사·학생 입장' },
            { id: 'PART2', label: '2. 기사·설문' },
            { id: 'PART3', label: '3. 지면 꾸미기' },
            { id: 'PART4', label: '4. 발간·파일 저장' },
            { id: 'PART5', label: '5. 수업용 Firebase 설정' },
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
        <div className="p-3 sm:p-6 overflow-y-auto space-y-4 sm:space-y-6 bg-slate-50/70">
          {selectedPart==='ALL'&&<section aria-label="처음 시작하는 방법" className="space-y-3">
            <div>
              <h3 className="font-extrabold text-base sm:text-lg text-slate-900">처음 사용하나요? 이렇게 시작하면 됩니다.</h3>
              <p className="text-xs sm:text-sm text-slate-600">선생님은 첫 설정을 한 번만 진행하면 됩니다. 필요한 안내는 설정 화면에서 순서대로 보여드립니다.</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-2xl border border-indigo-200 bg-white p-4 space-y-2">
                <div className="flex items-center gap-2 text-indigo-950 font-extrabold text-sm">
                  <School className="w-4 h-4"/> 선생님
                </div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">{QUICK_START.teacher}</p>
                <p className="text-xs text-slate-600">교사 화면의 <strong>[수업 준비]</strong>에서 <strong>[Firebase 설정 시작하기]</strong>를 누르세요.</p>
                <button type="button" onClick={()=>setSelectedPart('PART5')}
                  className="text-xs font-bold rounded-lg bg-indigo-900 text-white px-3 py-2 hover:bg-indigo-800">
                  설정 위치와 순서 자세히 보기
                </button>
              </div>
              <div className="rounded-2xl border border-emerald-200 bg-white p-4 space-y-2">
                <div className="flex items-center gap-2 text-emerald-950 font-extrabold text-sm">
                  <GraduationCap className="w-4 h-4"/> 학생
                </div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">{QUICK_START.student}</p>
                <p className="text-xs text-slate-600">선생님의 승인을 기다린 후, 알려주신 <strong>신문사 4자리 코드</strong>를 입력하면 됩니다.</p>
              </div>
            </div>
          </section>}
          {(selectedPart==='ALL'||selectedPart==='PART5')&&<details className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs sm:text-sm">
            <summary className="font-bold text-slate-800 cursor-pointer">입장하거나 저장하는 데 문제가 있나요?</summary>
            <ul className="mt-3 space-y-2 list-disc pl-5 text-slate-700">
              {GUIDE_TROUBLESHOOTING.map(item=><li key={item.label}><strong>{item.label}</strong> — {item.description}</li>)}
            </ul>
          </details>}
          {visibleParts.map((part) => (
            <div
              key={part.id}
              className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
            >
              <div className="lg:col-span-6 space-y-2.5">
                <span className={`inline-block text-[11px] font-extrabold px-2.5 py-0.5 rounded-full ${part.badgeBg}`}>
                  {part.badge}
                </span>
                <h3 className={`text-base font-extrabold ${part.accent}`}>
                  {part.title}
                </h3>
                <div className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">
                  {part.summary}
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="text-[10px] font-bold text-slate-400 mb-1 flex items-center gap-1">
                  <Layers className="w-3 h-3" />
                  쉽게 보는 이용 순서
                </div>
                {part.visual}
              </div>
            </div>
          ))}
        </div>

        {/* 모달 하단 닫기 바 */}
        <div className="bg-white border-t border-slate-200 px-6 py-3 flex items-center justify-between shrink-0">
          <span className="text-xs text-slate-500">
            화면 위쪽 <strong className="text-stone-800">[사용법 도움말]</strong>에서 언제든 다시 확인할 수 있습니다.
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

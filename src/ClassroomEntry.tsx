import React,{useEffect,useState} from 'react';
import App from './App';
import {getApps} from 'firebase/app';
import {getAuth,signOut,signInAnonymously} from 'firebase/auth';
import {preLobbyStudentApp} from './lib/firebaseClassDirectory';
import ClassroomStudentLobby from './ClassroomStudentLobby';
import {enterYearClass,registeredYearClass,type YearClassIdentity} from './lib/teacherRoomDirectory';
import {currentSchoolYear} from './lib/teacherRecentClasses';
import {canRestoreStudent} from './lib/studentSessionGuards';

const SESSION_KEY='wepress-classroom-view-v2';
const TAB_IDENTITY_KEY='wepress-student-tab-uid-v1';
function tabUid():string{
  try{return sessionStorage.getItem(TAB_IDENTITY_KEY)||'';}catch{return '';}
}
function bindTabIdentity(uid:string){
  try{sessionStorage.setItem(TAB_IDENTITY_KEY,uid);}catch{}
}
function clearTabIdentity(){
  try{sessionStorage.removeItem(TAB_IDENTITY_KEY);}catch{}
}
const SEVEN_DAYS=7*24*60*60*1000;
type SavedClass={identity:YearClassIdentity;expiresAt:number};
export const classroomPath=()=>{
  const hash=window.location.hash;
  return hash==='#/teacher'||hash.startsWith('#/teacher/review/')||hash==='#/classroom'||hash==='#/newspaper'?(hash.startsWith('#/teacher/review/')?'#/teacher':hash):'#/home';
};
export const navigateClassroom=(path:'#/home'|'#/teacher'|'#/classroom'|'#/newspaper')=>{
  if(classroomPath()!==path)window.history.pushState({wepressStep:path},'',path);
  window.dispatchEvent(new Event('wepress:navigate'));
};
function restoreClass():YearClassIdentity|null{
  try{
    const value=JSON.parse(localStorage.getItem(SESSION_KEY)||'null') as SavedClass|null;
    const r=value?.identity;
    if(!r||typeof value?.expiresAt!=='number'||value.expiresAt<Date.now()||
      r.year!==currentSchoolYear()||
      typeof r.uid!=='string'||typeof r.schoolId!=='string'||
      typeof r.name!=='string'||typeof r.year!=='number'||
      typeof r.grade!=='number'||typeof r.classNum!=='number'){
      localStorage.removeItem(SESSION_KEY);
      return null;
    }
    return r;
  }catch{return null;}
}
/** A saved browser route is only a navigation convenience. The shared
 * Firebase rules verify the anonymous student and teacher approval anew. */
export default function ClassroomEntry(){
  const [path,setPath]=useState(classroomPath);
  // Never render a student identity from localStorage alone. It is only a
  // candidate until the restored Firebase UID and server registration match.
  const [joined,setJoined]=useState<YearClassIdentity|null>(null);
  const [restoring,setRestoring]=useState(true);
  const [restoreNonce,setRestoreNonce]=useState(0);
  const [recoveryError,setRecoveryError]=useState('');
  const [conflict,setConflict]=useState<{registered:YearClassIdentity;requested:YearClassIdentity}|null>(null);
  const [switching,setSwitching]=useState(false);
  const [switchError,setSwitchError]=useState('');
  // Restore from any route, including direct #/classroom and #/newspaper
  // refreshes. Previously checking only #/home leaked a cached student's name
  // into the wrong browser before Firebase verified the actual account.
  useEffect(()=>{
    let cancelled=false;
    void (async()=>{
      const saved=restoreClass();
      try{
        // localStorage is shared across tabs of the same browser profile,
        // while sessionStorage binds a tab to its own original student.
        // Never silently switch a tab to another name on refresh.
        const bound=tabUid();
        if(saved&&bound&&bound!==saved.uid){
          if(!cancelled){
            setRecoveryError('다른 탭에서 학생 계정이 변경되어 이 화면을 안전하게 복원하지 않았습니다. 각각 다른 학생으로 테스트하려면 서로 다른 브라우저 프로필을 사용해 주세요.');
            if(['#/classroom','#/newspaper'].includes(classroomPath()))navigateClassroom('#/home');
          }
          return;
        }
        if(!saved){
          if(!cancelled&&['#/classroom','#/newspaper'].includes(classroomPath()))
            navigateClassroom('#/home');
          return;
        }
        const auth=getAuth(preLobbyStudentApp());
        await auth.authStateReady();
        if(cancelled)return;
        if(!auth.currentUser?.isAnonymous||auth.currentUser.uid!==saved.uid){
          localStorage.removeItem(SESSION_KEY);
          if(!cancelled){
            setRecoveryError('저장된 학생 정보와 현재 Firebase 로그인 계정이 다릅니다. 다른 학생 정보로 입장하지 않도록 자동 복원을 중단했습니다.');
            if(['#/classroom','#/newspaper'].includes(classroomPath()))navigateClassroom('#/home');
          }
          return;
        }
        // The server's own registration is authoritative. Student name and
        // class are not interchangeable even if browser storage was stale.
        const verified=await registeredYearClass(saved);
        if(cancelled)return;
        if(!canRestoreStudent(saved,auth.currentUser.uid,bound,verified)){
          localStorage.removeItem(SESSION_KEY);
          setRecoveryError('이 브라우저의 학생 이름이 Firebase 등록 정보와 일치하지 않습니다. 기존 학생 기록을 확인한 뒤 다시 입장해 주세요.');
          if(['#/classroom','#/newspaper'].includes(classroomPath()))navigateClassroom('#/home');
          return;
        }
        bindTabIdentity(verified.uid);
        setJoined(verified);
        if(classroomPath()==='#/home')navigateClassroom('#/classroom');
      }catch(error:any){
        if(!cancelled){
          // Do not silently fall back to another saved student name on network
          // or permission failures. Keep current identity unverified.
          setRecoveryError('학생 계정 확인에 실패했습니다. 안전한 재입장을 위해 새로고침하거나 로그인 정보를 확인해 주세요. '+(error?.message||''));
          // A temporary Firebase/network error is not a logout.
          // Keep the route but do not render an unverified local student.
        }
      }finally{
        if(!cancelled)setRestoring(false);
      }
    })();
    return ()=>{cancelled=true;};
  },[restoreNonce]);
  useEffect(()=>{
    const sync=()=>setPath(classroomPath());
    window.addEventListener('popstate',sync);
    window.addEventListener('hashchange',sync);
    window.addEventListener('wepress:navigate',sync);
    return ()=>{
      window.removeEventListener('popstate',sync);
      window.removeEventListener('hashchange',sync);
      window.removeEventListener('wepress:navigate',sync);
    };
  },[]);
  const completeJoin=async(identity:YearClassIdentity)=>{
    await enterYearClass(identity);
    localStorage.setItem(SESSION_KEY,JSON.stringify({
      identity,expiresAt:Date.now()+SEVEN_DAYS
    }));
    bindTabIdentity(identity.uid);
    setJoined(identity);
    setRecoveryError('');
    setConflict(null);setSwitchError('');
    navigateClassroom('#/classroom');
  };
  const resumeRegistered=async()=>{
    if(!conflict||switching)return;
    setSwitching(true);setSwitchError('');
    try{await completeJoin(conflict.registered);}
    catch(e:any){setSwitchError(e?.message||'기존 학생 입장을 이어가지 못했습니다.');}
    finally{setSwitching(false);}
  };
  const startNewStudent=async()=>{
    if(!conflict||switching)return;
    if(!window.confirm(
      '이 브라우저의 기존 익명 학생 인증을 종료하고 새로운 학생으로 시작합니다. 기존 학생의 기사·배정은 삭제되지 않지만, 이 브라우저에서 이전 계정으로 다시 접속하지 못할 수 있습니다. 기존 학생이 이어서 작업해야 한다면 취소하고 별도 브라우저 프로필을 사용하세요. 계속하시겠습니까?'
    ))return;
    setSwitching(true);setSwitchError('');
    try{
      const auth=getAuth(preLobbyStudentApp());
      // A classroom route also uses a separate anonymous auth app against
      // the teacher's Firebase project. Do not keep its previous student's UID
      // when the shared Chromebook is deliberately switched to a new student.
      const classroomApps=getApps().filter(app=>app.name.startsWith('wepress-class-student-'));
      await Promise.all([signOut(auth),...classroomApps.map(app=>signOut(getAuth(app)))]);
      localStorage.removeItem(SESSION_KEY);
      clearTabIdentity();
      const newUser=(await signInAnonymously(auth)).user;
      await completeJoin({...conflict.requested,uid:newUser.uid});
    }catch(e:any){
      setSwitchError(e?.message||'새 학생으로 입장하지 못했습니다. 다시 시도해 주세요.');
    }finally{setSwitching(false);}
  };
  const leave=async()=>{
    // Explicitly leaving (unlike closing the browser) ends the saved identity.
    // Shared Chromebooks can then be used by another student of the same class.
    localStorage.removeItem(SESSION_KEY);
    clearTabIdentity();
    try{
      const apps=[preLobbyStudentApp(),...getApps().filter(a=>a.name.startsWith('wepress-class-student-'))];
      await Promise.all(apps.map(a=>signOut(getAuth(a))));
    }catch{ /* UI still returns home; Firebase guards any remaining session. */ }
    setJoined(null);
    navigateClassroom('#/home');
  };
  if(restoring&&path!=='#/teacher'){
    return <main className="min-h-screen grid place-items-center bg-slate-50 p-6">
      <div role="status" className="rounded-2xl border bg-white p-6 text-sm text-indigo-900">
        Firebase 학생 계정과 학급 등록 정보를 확인하고 있습니다.
      </div>
    </main>;
  }
  if((path==='#/classroom'||path==='#/newspaper')&&!joined){
    return <main className="min-h-screen grid place-items-center bg-slate-50 p-6">
      <section role="alert" className="w-full max-w-lg rounded-2xl border border-amber-300 bg-white p-6 space-y-4 shadow-sm">
        <h1 className="font-extrabold text-lg text-indigo-950">학생 계정 확인이 필요합니다</h1>
        <p className="text-sm text-slate-700">
          저장된 학생 이름만으로 교실에 입장할 수 없습니다. Firebase 계정과 학급 등록을
          서버에서 다시 확인한 뒤 기존 화면으로 돌아갑니다.
        </p>
        {recoveryError&&<p className="text-xs text-amber-900 whitespace-pre-wrap">{recoveryError}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={()=>{
            setRecoveryError('');setRestoring(true);setRestoreNonce(n=>n+1);
          }} className="rounded-lg bg-indigo-900 px-4 py-2 text-sm font-bold text-white">
            기존 학생 연결 다시 확인
          </button>
          <button type="button" onClick={()=>navigateClassroom('#/home')}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
            처음 화면으로
          </button>
        </div>
        <p className="text-xs text-slate-500">
          인터넷이 복구되더라도 다른 학생의 계정으로 자동 전환하지 않습니다.
        </p>
      </section>
    </main>;
  }
  if((path==='#/classroom'||path==='#/newspaper')&&joined){
    return <ClassroomStudentLobby identity={joined}
      showNewspaper={path==='#/newspaper'}
      onNewspaperReady={()=>navigateClassroom('#/newspaper')}
      onBackToClassroom={()=>{
        if(window.history.state?.wepressStep==='#/newspaper')window.history.back();
        else{
          window.history.replaceState({wepressStep:'#/classroom'},'','#/classroom');
          window.dispatchEvent(new Event('wepress:navigate'));
        }
      }}
      onExit={leave}/>;
  }
  return <>
    {recoveryError&&<div role="alert" className="mx-auto mt-3 max-w-3xl rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      {recoveryError}
    </div>}
    <App onClassroomJoin={async entry=>{
      const auth=getAuth(preLobbyStudentApp());
      await auth.authStateReady();
      const user=auth.currentUser?.isAnonymous?auth.currentUser:(await signInAnonymously(auth)).user;
      const identity:YearClassIdentity={...entry,year:currentSchoolYear(),uid:user.uid};
      const previous=await registeredYearClass(identity);
      if(previous&&previous.name!==identity.name){
        setSwitchError('');
        setConflict({registered:previous,requested:identity});
        return;
      }
      await completeJoin(identity);
    }}/>
    {conflict&&<div role="dialog" aria-modal="true" aria-labelledby="wepress-reentry-title"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white p-5 sm:p-7 shadow-2xl space-y-4">
        <h2 id="wepress-reentry-title" className="text-lg font-extrabold text-indigo-950">이 브라우저에 기존 학생 기록이 있습니다</h2>
        <p className="text-sm text-slate-700">브라우저를 닫아도 학생의 익명 로그인은 남을 수 있습니다. 기존 기사를 안전하게 이어서 작업하려면 등록된 학생 계정으로 들어가야 합니다.</p>
        <div className="rounded-xl bg-indigo-50 p-4 space-y-2 text-sm">
          <p><strong>기존에 등록된 학생:</strong> {conflict.registered.name}</p>
          <p><strong>지금 입력한 학생:</strong> {conflict.requested.name}</p>
          <p className="text-xs text-slate-600">{conflict.registered.year}학년도 {conflict.registered.grade}학년 {conflict.registered.classNum}반</p>
        </div>
        <p className="text-xs text-amber-900">이름을 바꾸는 것만으로 다른 학생의 기존 기사나 편집장 권한을 사용할 수는 없습니다. 다른 학생이 같은 기기를 사용할 때는 별도의 브라우저 프로필을 이용하는 것이 가장 안전합니다.</p>
        {switchError&&<p role="alert" className="rounded-lg bg-red-50 p-2 text-xs text-red-800">{switchError}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={switching} onClick={()=>void resumeRegistered()}
            className="rounded-lg bg-indigo-900 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">
            {conflict.registered.name} 학생으로 이어하기
          </button>
          <button type="button" disabled={switching} onClick={()=>void startNewStudent()}
            className="rounded-lg border border-amber-400 px-4 py-2 text-sm font-bold text-amber-900 disabled:opacity-40">
            {conflict.requested.name} 학생으로 새로 시작
          </button>
          <button type="button" disabled={switching} onClick={()=>{setConflict(null);setSwitchError('');}}
            className="rounded-lg border px-4 py-2 text-sm">취소</button>
        </div>
      </div>
    </div>}
  </>;
}

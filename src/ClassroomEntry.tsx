import React,{useEffect,useState} from 'react';
import App from './App';
import ClassroomStudentLobby from './ClassroomStudentLobby';
import {findSchoolClass,type ClassroomRoute} from './lib/classroomDirectory';

type JoinedClass={route:ClassroomRoute;name:string};
const SESSION_KEY='wepress-classroom-view-v1';
export const classroomPath=()=>{
  const hash=window.location.hash;
  return hash==='#/teacher'||hash.startsWith('#/teacher/review/')||hash==='#/classroom'||hash==='#/newspaper'?(hash.startsWith('#/teacher/review/')?'#/teacher':hash):'#/home';
};
export const navigateClassroom=(path:'#/home'|'#/teacher'|'#/classroom'|'#/newspaper')=>{
  if(classroomPath()!==path)window.history.pushState({wepressStep:path},'',path);
  window.dispatchEvent(new Event('wepress:navigate'));
};
function restoreClass():JoinedClass|null{
  try{
    const value=JSON.parse(sessionStorage.getItem(SESSION_KEY)||'null');
    const r=value?.route;
    if(!r||typeof value.name!=='string'||!value.name.trim()||
      typeof r.projectId!=='string'||typeof r.teacherUid!=='string'||
      typeof r.schoolId!=='string'||typeof r.grade!=='number'||
      typeof r.classNum!=='number')return null;
    return value;
  }catch{return null;}
}
function sharedClassRoute():ClassroomRoute|null{
  try{
    if(!window.location.hash.startsWith('#/join-class?data='))return null;
    const route=JSON.parse(decodeURIComponent(window.location.hash.slice('#/join-class?data='.length)));
    if(!route||typeof route.schoolId!=='string'||typeof route.schoolName!=='string'||
      !Number.isInteger(route.year)||!Number.isInteger(route.grade)||
      !Number.isInteger(route.classNum)||!route.teacherUid||!route.projectId||
      !route.appId||!route.apiKey||!route.authDomain)return null;
    return route as ClassroomRoute;
  }catch{return null;}
}
/** Navigation is local history, not authorization: Firebase validates every
 * restored classroom and newspaper membership against the current user. */
export default function ClassroomEntry(){
  const [path,setPath]=useState(classroomPath);
  const [sharedRoute,setSharedRoute]=useState<ClassroomRoute|null>(sharedClassRoute);
  const [studentName,setStudentName]=useState('');
  const [joining,setJoining]=useState(false);
  const [joinError,setJoinError]=useState('');
  const [joined,setJoined]=useState<JoinedClass|null>(()=>{
    return ['#/classroom','#/newspaper'].includes(classroomPath())?restoreClass():null;
  });
  useEffect(()=>{
    const sync=()=>{setPath(classroomPath());setSharedRoute(sharedClassRoute());};
    window.addEventListener('popstate',sync);
    window.addEventListener('hashchange',sync);
    window.addEventListener('wepress:navigate',sync);
    return ()=>{
      window.removeEventListener('popstate',sync);
      window.removeEventListener('hashchange',sync);
      window.removeEventListener('wepress:navigate',sync);
    };
  },[]);
  const leave=()=>{
    sessionStorage.removeItem(SESSION_KEY);
    setJoined(null);
    navigateClassroom('#/home');
  };
  if((path==='#/classroom'||path==='#/newspaper')&&joined){
    return <ClassroomStudentLobby
      route={joined.route} name={joined.name}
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
  if(sharedRoute){
    return <main className="min-h-screen bg-stone-100 p-4 sm:p-8">
      <form className="max-w-lg mx-auto bg-white rounded-2xl shadow border border-indigo-200 p-6 space-y-4"
        onSubmit={event=>{
          event.preventDefault();
          const name=studentName.trim();
          if(!name||joining)return;
          setJoining(true);setJoinError('');
          try{
            const value={route:sharedRoute,name};
            sessionStorage.setItem(SESSION_KEY,JSON.stringify(value));
            setJoined(value);
            navigateClassroom('#/classroom');
          }catch(e:any){setJoinError(e?.message||'학생 대기실 입장에 실패했습니다.');}
          finally{setJoining(false);}
        }}>
        <h1 className="text-xl font-extrabold text-indigo-950">우리 반 대기실 입장</h1>
        <p className="text-sm text-slate-700">{sharedRoute.schoolName} · {sharedRoute.grade}학년 {sharedRoute.classNum}반</p>
        <p className="text-sm text-slate-600">선생님이 공유한 학급 입장 링크입니다. 이름을 입력하면 대기실로 이동합니다.</p>
        <label className="block text-sm font-bold">학생 이름
          <input value={studentName} onChange={e=>setStudentName(e.target.value)}
            required maxLength={40} autoComplete="off" placeholder="학생 이름"
            className="mt-2 w-full rounded-lg border border-slate-300 p-3"/>
        </label>
        {joinError&&<p role="alert" className="text-sm text-red-700">{joinError}</p>}
        <button type="submit" disabled={!studentName.trim()||joining}
          className="rounded-lg bg-indigo-900 text-white px-5 py-3 text-sm font-bold disabled:opacity-40">
          우리 반 대기실 입장하기
        </button>
      </form>
    </main>;
  }
  return <App onClassroomJoin={async entry=>{
    const route=await findSchoolClass(entry.schoolId,entry.grade,entry.classNum);
    const value={route,name:entry.name};
    sessionStorage.setItem(SESSION_KEY,JSON.stringify(value));
    setJoined(value);
    navigateClassroom('#/classroom');
  }}/>;
}

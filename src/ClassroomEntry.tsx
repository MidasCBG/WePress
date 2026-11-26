import React,{useEffect,useState} from 'react';
import App from './App';
import {getApps} from 'firebase/app';
import {getAuth,signOut} from 'firebase/auth';
import {preLobbyStudentApp} from './lib/firebaseClassDirectory';
import ClassroomStudentLobby from './ClassroomStudentLobby';
import {enterPreLobby,type PreLobbyIdentity} from './lib/preClassLobby';

const SESSION_KEY='wepress-classroom-view-v2';
const SEVEN_DAYS=7*24*60*60*1000;
type SavedClass={identity:PreLobbyIdentity;expiresAt:number};
export const classroomPath=()=>{
  const hash=window.location.hash;
  return hash==='#/teacher'||hash.startsWith('#/teacher/review/')||hash==='#/classroom'||hash==='#/newspaper'?(hash.startsWith('#/teacher/review/')?'#/teacher':hash):'#/home';
};
export const navigateClassroom=(path:'#/home'|'#/teacher'|'#/classroom'|'#/newspaper')=>{
  if(classroomPath()!==path)window.history.pushState({wepressStep:path},'',path);
  window.dispatchEvent(new Event('wepress:navigate'));
};
function restoreClass():PreLobbyIdentity|null{
  try{
    const value=JSON.parse(localStorage.getItem(SESSION_KEY)||'null') as SavedClass|null;
    const r=value?.identity;
    if(!r||typeof value?.expiresAt!=='number'||value.expiresAt<Date.now()||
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
  const [joined,setJoined]=useState<PreLobbyIdentity|null>(restoreClass);
  // Reopening the site's normal URL within seven days restores the student's
  // waiting room without forcing another school/name/code entry. Direct
  // teacher URLs (#/teacher) are never redirected.
  useEffect(()=>{
    if(joined&&classroomPath()==='#/home')navigateClassroom('#/classroom');
  },[]);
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
  const leave=async()=>{
    // Explicitly leaving (unlike closing the browser) ends the saved identity.
    // Shared Chromebooks can then be used by another student of the same class.
    localStorage.removeItem(SESSION_KEY);
    try{
      const apps=[preLobbyStudentApp(),...getApps().filter(a=>a.name.startsWith('wepress-class-student-'))];
      await Promise.all(apps.map(a=>signOut(getAuth(a))));
    }catch{ /* UI still returns home; Firebase guards any remaining session. */ }
    setJoined(null);
    navigateClassroom('#/home');
  };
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
  return <App onClassroomJoin={async entry=>{
    const identity=await enterPreLobby({...entry,year:new Date().getFullYear()});
    localStorage.setItem(SESSION_KEY,JSON.stringify({
      identity,expiresAt:Date.now()+SEVEN_DAYS
    }));
    setJoined(identity);
    navigateClassroom('#/classroom');
  }}/>;
}

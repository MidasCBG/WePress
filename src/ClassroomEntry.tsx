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
/** Navigation is local history, not authorization: Firebase validates every
 * restored classroom and newspaper membership against the current user. */
export default function ClassroomEntry(){
  const [path,setPath]=useState(classroomPath);
  const [joined,setJoined]=useState<JoinedClass|null>(()=>{
    return ['#/classroom','#/newspaper'].includes(classroomPath())?restoreClass():null;
  });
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
  return <App onClassroomJoin={async entry=>{
    const route=await findSchoolClass(entry.schoolId,entry.grade,entry.classNum);
    const value={route,name:entry.name};
    sessionStorage.setItem(SESSION_KEY,JSON.stringify(value));
    setJoined(value);
    navigateClassroom('#/classroom');
  }}/>;
}

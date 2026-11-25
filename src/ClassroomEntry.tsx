import React,{useState} from 'react';
import App from './App';
import ClassroomStudentLobby from './ClassroomStudentLobby';
import {findSchoolClass,type ClassroomRoute} from './lib/classroomDirectory';

/**
 * Both roles begin on the same two-column WePress landing page.
 * App handles the shared school search and role-specific details;
 * a student continues only into their selected classroom.
 */
export default function ClassroomEntry(){
  const [joined,setJoined]=useState<{route:ClassroomRoute;name:string}|null>(null);
  if(joined)return <ClassroomStudentLobby
    route={joined.route} name={joined.name} onExit={()=>setJoined(null)}/>;
  return <App onClassroomJoin={async entry=>{
    const route=await findSchoolClass(entry.schoolId,entry.grade,entry.classNum);
    setJoined({route,name:entry.name});
  }}/>;
}

import React from 'react';
import {createRoot} from 'react-dom/client';
import App from '../../src/App';
import Lobby from '../../src/ClassroomStudentLobby';
import '../../src/style.css';
const state=location.search.substring(1);
const h=React.createElement;
localStorage.setItem('wepress:schools:v1:테스트',JSON.stringify({timestamp:Date.now(),data:{schools:[{name:'테스트초등학교',id:'B0001'}]}}));
const identity={uid:'uid123456',schoolId:'B0001',schoolName:'테스트초등학교',grade:6,year:2026,classNum:3,name:'1번 김학생'};
function Browser(){
  const [paper,show]=React.useState(false);
  const [joined,set]=React.useState('');
  if(state==='entry')return joined?h('p',null,joined):h(App,{onClassroomJoin:async info=>set(info.name)});
  return h(Lobby,{identity,onExit:()=>{},showNewspaper:paper,onNewspaperReady:()=>show(true),onBackToClassroom:()=>show(false)});
}
createRoot(document.getElementById('root')!).render(h(Browser));

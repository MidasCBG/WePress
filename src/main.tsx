import React from 'react';
import ReactDOM from 'react-dom/client';
import ClassroomEntry from './ClassroomEntry';
import InvitedStudentNewspaper from './InvitedStudentNewspaper';
import GuideStandalone from './GuideStandalone';
import './style.css';
const guide=new URLSearchParams(window.location.search).get('guide')==='1';
const encoded=window.location.hash.startsWith('#join=')?window.location.hash.slice(6):null;
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {guide?<GuideStandalone/>:encoded?<InvitedStudentNewspaper encoded={encoded}/>:<ClassroomEntry />}
  </React.StrictMode>
);

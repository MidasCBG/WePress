import React from 'react';
import ReactDOM from 'react-dom/client';
import ClassroomEntry from './ClassroomEntry';
import InvitedStudentNewspaper from './InvitedStudentNewspaper';
import './style.css';
const encoded=window.location.hash.startsWith('#join=')?window.location.hash.slice(6):null;
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {encoded?<InvitedStudentNewspaper encoded={encoded}/>:<ClassroomEntry />}
  </React.StrictMode>
);

import React from 'react';
import ReactDOM from 'react-dom/client';
import ClassroomEntry from './ClassroomEntry';
import InvitedStudentNewspaper from './InvitedStudentNewspaper';
import './style.css';
const encoded=window.location.hash.startsWith('#join=')?window.location.hash.slice(6):null;
const isTest=window.location.pathname.startsWith('/WePress/test/');
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isTest&&<div role="status" style={{background:'#fff3c4',color:'#713f12',textAlign:'center',padding:'8px 12px',fontWeight:700,fontSize:13}}>
      WePress 3·4단계 테스트 환경 · 실제 학생 개인정보 대신 시험용 자료로 검증해 주세요.
    </div>}
    {encoded?<InvitedStudentNewspaper encoded={encoded}/>:<ClassroomEntry />}
  </React.StrictMode>
);

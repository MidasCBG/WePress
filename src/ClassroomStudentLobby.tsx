import React,{useEffect,useRef,useState} from 'react';
import {onSnapshot} from 'firebase/firestore';
import {
  joinSchoolClass,enterGroupNewspaper,classroomStudentContext,
  studentLobbyRef,studentAccessRef,type ClassroomRoute,type ClassStudent,type LobbyEntry
} from './lib/classroomDirectory';
import InvitedStudentNewspaper from './InvitedStudentNewspaper';

export default function ClassroomStudentLobby({route,name,onExit,showNewspaper,onNewspaperReady,onBackToClassroom}:{
  route:ClassroomRoute;name:string;onExit:()=>void;
  showNewspaper:boolean;onNewspaperReady:()=>void;onBackToClassroom:()=>void;
}){
  const [student,setStudent]=useState<ClassStudent|null>(null);
  const [lobby,setLobby]=useState<LobbyEntry|null>(null);
  const [assignedPaperId,setAssignedPaperId]=useState('');
  const [code,setCode]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const navigatedPaperRef=useRef('');
  const [accessVerified,setAccessVerified]=useState(false);
  useEffect(()=>{
    let stopped=false;
    void joinSchoolClass(route,name).then(record=>{
      if(!stopped)setStudent(record);
    }).catch(e=>{if(!stopped)setError(e?.message||'학급 입장에 실패했습니다.');});
    return ()=>{stopped=true;};
  },[route.projectId,route.teacherUid,route.schoolId,route.year,route.grade,route.classNum,name]);
  useEffect(()=>{
    if(!student)return;
    const stopLobby=onSnapshot(studentLobbyRef(student),snapshot=>{
      if(!snapshot.exists()){setError('학생 등록 정보가 없습니다.');return;}
      const data=snapshot.data() as LobbyEntry;
      setLobby(data);
      if(data.status==='BLOCKED'){
        navigatedPaperRef.current='';
        setAssignedPaperId('');
        setError('교사가 이 학생의 학급 접속을 종료했습니다.');
      }else if(data.assignedNewspaperId){
        setAssignedPaperId(data.assignedNewspaperId);
      }
    },e=>setError(e.message));
    const stopAccess=onSnapshot(studentAccessRef(student),snapshot=>{
      setAccessVerified(true);
      if(!snapshot.exists()){
        // After a teacher archives a group, the student's access is revoked.
        // The teacher-owned article remains saved, but the student returns
        // to the waiting lobby and may enter a different active group.
        setAssignedPaperId('');
        navigatedPaperRef.current='';
        return;
      }
      const data=snapshot.data();
      if(data.active===false){
        navigatedPaperRef.current='';
        setAssignedPaperId('');
        setError('교사가 신문사 접근 권한을 종료했습니다.');
      }else if(data.active===true&&typeof data.newspaperId==='string'){
        setAssignedPaperId(data.newspaperId);
      }
    },e=>setError(e.message));
    return ()=>{stopLobby();stopAccess();};
  },[student]);
  const enter=async(e:React.FormEvent)=>{
    e.preventDefault();
    if(!student||busy||lobby?.status==='BLOCKED')return;
    setBusy(true);setError('');
    try{
      const paperId=await enterGroupNewspaper(student,code.trim());
      setAssignedPaperId(paperId);
      navigatedPaperRef.current=paperId;
      onNewspaperReady();
    }catch(e:any){setError(e.message||'신문사에 입장하지 못했습니다.');}
    finally{setBusy(false);}
  };
  useEffect(()=>{
    if(student&&assignedPaperId&&lobby?.status!=='BLOCKED'&&
      !navigatedPaperRef.current&& !showNewspaper){
      // A new personal allocation from the teacher moves the student to the
      // newspaper once. Back navigation does not re-open it automatically.
      navigatedPaperRef.current=assignedPaperId;
      onNewspaperReady();
    }
  },[student,assignedPaperId,lobby?.status,showNewspaper,onNewspaperReady]);
  useEffect(()=>{
    if(showNewspaper&&student&&accessVerified&&!assignedPaperId){
      onBackToClassroom();
    }
  },[showNewspaper,student?.uid,accessVerified,assignedPaperId]);
  if(showNewspaper&&student&&assignedPaperId&&lobby?.status!=='BLOCKED')
    return <div>
      <div className="bg-white border-b border-slate-200 px-4 py-2">
        <button type="button" onClick={onBackToClassroom}
          className="text-sm font-bold text-indigo-900 border border-indigo-200 rounded-lg px-3 py-2">
          ← 우리 반 대기실로
        </button>
      </div>
      <InvitedStudentNewspaper classroomSession={classroomStudentContext(student,assignedPaperId)}/>
    </div>;
  return <main className="min-h-screen bg-stone-100 p-4 sm:p-8">
    <div className="max-w-xl mx-auto bg-white border border-indigo-100 shadow rounded-2xl p-6 space-y-4">
      <h1 className="font-extrabold text-xl text-indigo-950">우리 반 신문 제작실</h1>
      <p className="text-sm text-slate-700">{route.schoolName} · {route.year}학년도 · {route.grade}학년 {route.classNum}반</p>
      <p className="text-sm font-semibold">{name} 학생</p>
      {!student&&!error&&<p role="status" className="text-sm text-slate-500">교사 개인 저장 공간에 학급 입장을 등록하는 중…</p>}
      {student&&<p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-950">
        학급 입장이 확인됐습니다. 모둠 신문은 선생님이 알려준 4자리 신문사 코드를 입력하세요.
        1인 1신문 활동이라면 선생님이 일괄 배정하면 자동으로 제작실로 이동합니다.
      </p>}
      {error&&<p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {student&&lobby?.status!=='BLOCKED'&&<form onSubmit={enter} className="space-y-3">
        <label className="block text-sm font-bold">모둠 신문사 코드
          <input value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,4))}
            inputMode="numeric" maxLength={4} placeholder="숫자 4자리"
            className="block mt-2 w-44 rounded-lg border p-3 font-mono text-xl tracking-widest"/>
        </label>
        <button type="submit" disabled={busy||code.length!==4}
          className="rounded-lg bg-indigo-900 px-4 py-3 text-white text-sm font-bold disabled:opacity-40">
          {busy?'입장 확인 중…':'해당 모둠 신문사 입장'}
        </button>
      </form>}
      <p className="text-xs text-slate-500">학교·학년·반과 이름은 입장 범위를 정하는 정보이며 학생 신원을 증명하지 않습니다. 학급에 잘못 입장한 경우 선생님에게 알려 주세요.</p>
      <button type="button" onClick={onExit} className="rounded-lg border px-3 py-2 text-xs">학교·학급 다시 선택</button>
    </div>
  </main>;
}

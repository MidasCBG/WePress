import React,{useEffect,useRef,useState} from 'react';
import {onSnapshot} from 'firebase/firestore';
import {
  joinSchoolClass,enterGroupNewspaper,classroomStudentContext,
  studentLobbyRef,studentAccessRef,type ClassroomRoute,type ClassStudent,type LobbyEntry
} from './lib/classroomDirectory';
import {
  enterPreLobby,watchOwnPreLobby,watchPreLobbyRoute,attachPersonalUid,
  type PreLobbyIdentity,type PreLobbyMember
} from './lib/preClassLobby';
import InvitedStudentNewspaper from './InvitedStudentNewspaper';

export default function ClassroomStudentLobby({identity,onExit,showNewspaper,onNewspaperReady,onBackToClassroom}:{
  identity:PreLobbyIdentity;onExit:()=>void;
  showNewspaper:boolean;onNewspaperReady:()=>void;onBackToClassroom:()=>void;
}){
  const [confirmed,setConfirmed]=useState(false);
  const [preMember,setPreMember]=useState<PreLobbyMember|null>(null);
  const [route,setRoute]=useState<ClassroomRoute|null>(null);
  const [student,setStudent]=useState<ClassStudent|null>(null);
  const [lobby,setLobby]=useState<LobbyEntry|null>(null);
  const [assignedPaperId,setAssignedPaperId]=useState('');
  const [code,setCode]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const navigatedPaperRef=useRef('');
  const [accessVerified,setAccessVerified]=useState(false);
  // The anonymous student entry exists even before a teacher has ever
  // registered their personal Firebase project.
  useEffect(()=>{
    let stopped=false;
    let stopMember=()=>{},stopRoute=()=>{};
    void enterPreLobby({
      schoolId:identity.schoolId,grade:identity.grade,
      classNum:identity.classNum,year:identity.year,name:identity.name
    }).then(record=>{
      if(stopped)return;
      if(record.uid!==identity.uid)throw Error('저장된 학생 접속 계정이 변경되었습니다. 학교·학급을 다시 선택해 주세요.');
      setConfirmed(true);
      stopMember=watchOwnPreLobby(identity,data=>{
        if(data?.status==='BLOCKED'){
          setAssignedPaperId('');setStudent(null);
          setError('교사가 이 학생의 학급 접속을 종료했습니다.');
        }
        setPreMember(data);
      },e=>setError(e.message));
      stopRoute=watchPreLobbyRoute(identity,value=>{
        if(value&&value.year!==identity.year){setRoute(null);return;}
        setRoute(value);
      },e=>setError(e.message));
    }).catch(e=>{if(!stopped)setError(e?.message||'학급 입장에 실패했습니다.');});
    return ()=>{stopped=true;stopMember();stopRoute();};
  },[identity.uid,identity.schoolId,identity.grade,identity.classNum,identity.year,identity.name]);

  // Teacher verification is required before the student is registered with
  // the teacher-owned Firebase, and that project still enforces APPROVED
  // in Firestore security rules before allowing any newspaper access.
  useEffect(()=>{
    if(!confirmed||preMember?.status!=='APPROVED'||!route)return;
    let stopped=false;
    void joinSchoolClass(route,identity.name).then(async record=>{
      await attachPersonalUid(identity,record.uid);
      if(!stopped)setStudent(record);
    }).catch(e=>{if(!stopped)setError(e?.message||'학급 연결을 완료하지 못했습니다.');});
    return ()=>{stopped=true;};
  },[confirmed,preMember?.status,route?.projectId,route?.teacherUid,route?.year,identity.uid,identity.name]);

  useEffect(()=>{
    if(!student)return;
    const stopLobby=onSnapshot(studentLobbyRef(student),snapshot=>{
      if(!snapshot.exists()){setError('학생 등록 정보가 없습니다.');return;}
      const data=snapshot.data() as LobbyEntry;
      setLobby(data);
      if(data.status==='BLOCKED'){
        navigatedPaperRef.current='';setAssignedPaperId('');
        setError('교사가 이 학생의 학급 접속을 종료했습니다.');
      }else if(data.status==='APPROVED'&&data.assignedNewspaperId){
        setAssignedPaperId(data.assignedNewspaperId);
      }
    },e=>setError(e.message));
    const stopAccess=onSnapshot(studentAccessRef(student),snapshot=>{
      setAccessVerified(true);
      if(!snapshot.exists()){
        setAssignedPaperId('');navigatedPaperRef.current='';return;
      }
      const data=snapshot.data();
      if(data.active===false){
        navigatedPaperRef.current='';setAssignedPaperId('');
        setError('교사가 신문사 접근 권한을 종료했습니다.');
      }else if(data.active===true&&typeof data.newspaperId==='string'){
        setAssignedPaperId(data.newspaperId);
      }
    },e=>setError(e.message));
    return ()=>{stopLobby();stopAccess();};
  },[student?.uid,student?.route.projectId]);

  const approved=preMember?.status==='APPROVED'&&lobby?.status==='APPROVED';
  const enter=async(e:React.FormEvent)=>{
    e.preventDefault();
    if(!student||busy||!approved)return;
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
    if(student&&approved&&assignedPaperId&&!navigatedPaperRef.current&&!showNewspaper){
      navigatedPaperRef.current=assignedPaperId;
      onNewspaperReady();
    }
  },[student?.uid,approved,assignedPaperId,showNewspaper,onNewspaperReady]);
  useEffect(()=>{
    if(showNewspaper&&(!approved||student&&accessVerified&&!assignedPaperId))
      onBackToClassroom();
  },[showNewspaper,approved,student?.uid,accessVerified,assignedPaperId]);
  if(showNewspaper&&student&&approved&&assignedPaperId)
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
      <p className="text-sm text-slate-700">{identity.schoolName||identity.schoolId} · {identity.year}학년도 · {identity.grade}학년 {identity.classNum}반</p>
      <p className="text-sm font-semibold">{identity.name} 학생</p>
      {preMember?.status==='WAITING'&&<p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
        우리 반 대기실에 입장했습니다. 선생님이 접속하여 학생 명단을 확인하고 승인하면 신문사에 입장할 수 있습니다.
        아직 신문사가 없어도 이 화면에서 기다릴 수 있습니다.
      </p>}
      {preMember?.status==='APPROVED'&&!approved&&<p role="status" className="rounded-lg bg-sky-50 p-3 text-sm text-sky-950">
        선생님의 승인이 완료되었습니다. 개인 신문 제작실과 연결 중입니다.
      </p>}
      {approved&&<p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-950">
        학급 입장이 승인되었습니다. 모둠 신문은 선생님이 알려 준 4자리 신문사 코드를 입력하세요.
        1인 1신문 활동은 선생님이 배정하면 자동으로 제작실로 이동합니다.
      </p>}
      {!confirmed&&!error&&<p role="status" className="text-sm text-slate-500">학급 대기실 등록을 확인하는 중…</p>}
      {error&&<p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {approved&&<form onSubmit={enter} className="space-y-3">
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
      <p className="text-xs text-slate-500">학교·학년·반과 이름만으로 실제 재학생 여부가 증명되지는 않습니다. 교사 승인 전에는 다른 학생 명단이나 신문 자료를 볼 수 없습니다.</p>
      <button type="button" onClick={onExit} className="rounded-lg border px-3 py-2 text-xs">학교·학급 다시 선택</button>
    </div>
  </main>;
}

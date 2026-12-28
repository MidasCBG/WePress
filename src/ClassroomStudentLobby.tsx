import React,{useEffect,useRef,useState} from 'react';
import {getDocFromServer,onSnapshot,updateDoc} from 'firebase/firestore';
import {getAuth} from 'firebase/auth';
import {preLobbyStudentApp} from './lib/firebaseClassDirectory';
import {joinSchoolClass,resumeCurrentPaper,enterGroupNewspaper,leaveGroupNewspaper,studentAccessRef,classroomStudentContext,
  studentLobbyRef,type ClassStudent,type LobbyEntry} from './lib/classroomDirectory';
import {enterYearClass,watchTeacherRooms,selectTeacherRoom,
  watchOwnRoomStudent,leaveTeacherRoom,attachRoomPersonalUid,
  type YearClassIdentity,type TeacherRoom,type RoomStudent} from './lib/teacherRoomDirectory';
import InvitedStudentNewspaper from './InvitedStudentNewspaper';

const roomKey=(room:TeacherRoom)=>room.scope+':'+room.ownerUid;
const selectionKey=(identity:YearClassIdentity)=>
  'wepress:student-teacher-room:v1:'+identity.uid+':'+identity.schoolId+
  ':'+identity.year+':'+identity.grade+':'+identity.classNum;
export default function ClassroomStudentLobby({identity,onExit,showNewspaper,
  onNewspaperReady,onBackToClassroom}:{
  identity:YearClassIdentity;onExit:()=>void;showNewspaper:boolean;
  onNewspaperReady:()=>void;onBackToClassroom:()=>void;
}){
  const [confirmed,setConfirmed]=useState(false);
  const [rooms,setRooms]=useState<TeacherRoom[]>([]);
  const [roomsLoaded,setRoomsLoaded]=useState(false);
  const [selectedKey,setSelectedKey]=useState(()=>{
    try{return localStorage.getItem(selectionKey(identity))||'';}catch{return '';}
  });
  const [preMember,setPreMember]=useState<RoomStudent|null>(null);
  const [student,setStudent]=useState<ClassStudent|null>(null);
  const [lobby,setLobby]=useState<LobbyEntry|null>(null);
  const [assignedPaperId,setAssignedPaperId]=useState('');
  const [code,setCode]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const switchingRef=useRef(false);
  const [resumeKey,setResumeKey]=useState('');
  const [resumeRetry,setResumeRetry]=useState(0);
  const selectedRoom=rooms.find(room=>roomKey(room)===selectedKey)||null;

  // The base classroom exists independently of teachers and is scoped to
  // the Korean academic year (March–February), without student year input.
  useEffect(()=>{
    let stopped=false;
    let stopRooms=()=>{};
    const auth=getAuth(preLobbyStudentApp());
    void auth.authStateReady().then(async()=>{
      if(auth.currentUser?.uid!==identity.uid||!auth.currentUser.isAnonymous)
        throw Error('이전 학생 로그인 정보가 유효하지 않습니다. 학교·학급을 다시 선택해 주세요.');
      await enterYearClass(identity);
      if(stopped)return;
      setConfirmed(true);
      stopRooms=watchTeacherRooms(identity,options=>{
        if(stopped)return;
        setRooms(options);
        setRoomsLoaded(true);
      },e=>{if(!stopped)setError('교사 대기실 검색 오류: '+e.message);});
    }).catch(e=>{if(!stopped)setError(e.message||'학급 입장 확인 실패');});
    return ()=>{stopped=true;stopRooms();};
  },[identity.uid,identity.schoolId,identity.grade,identity.classNum,identity.year,identity.name]);

  const chooseRoom=async(room:TeacherRoom)=>{
    if(switchingRef.current||roomKey(room)===selectedKey)return;
    switchingRef.current=true;setBusy(true);setError('');
    try{
      const previous=rooms.find(item=>roomKey(item)===selectedKey);
      // Revoke the old project's newspaper permission before switching rooms.
      // Firestore hasPaperAccess requires personal membership APPROVED.
      if(selectedKey&&student){
        const previousRef=studentLobbyRef(student);
        // Verify current server state, not a possibly stale snapshot. Refuse
        // to switch if the old project's access cannot be safely revoked.
        const previousRecord=await getDocFromServer(previousRef);
        const oldState=previousRecord.data()?.status;
        if(oldState==='APPROVED'||oldState==='WAITING')
          await updateDoc(previousRef,{status:'LEFT'});
      }
      if(previous)await leaveTeacherRoom(identity,previous);
      await selectTeacherRoom(identity,room);
      setStudent(null);
      setLobby(null);
      setPreMember(null);
      setAssignedPaperId('');
      setResumeKey('');setNotice('');setCode('');
      try{localStorage.setItem(selectionKey(identity),roomKey(room));}catch{}
      setSelectedKey(roomKey(room));
      if(showNewspaper)onBackToClassroom();
    }catch(e:any){setError('선생님 대기실 이동 실패: '+(e?.message||'권한을 확인해 주세요.'));}
    finally{switchingRef.current=false;setBusy(false);}
  };
  // A remembered teacher-room selection is navigation state, not proof of a
  // current directory registration. On a new login the old localStorage key
  // can be restored even though this Firebase UID was never enrolled in that
  // room. Revalidate/re-enroll the CURRENT authenticated UID before watching
  // its teacher approval. Existing APPROVED records remain approved.
  const verifiedRoomRef=useRef('');
  useEffect(()=>{
    if(!confirmed||!roomsLoaded||!selectedRoom||switchingRef.current)return;
    const key=identity.uid+':'+selectedKey;
    if(verifiedRoomRef.current===key)return;
    verifiedRoomRef.current=key;
    let cancelled=false;
    void selectTeacherRoom(identity,selectedRoom).catch((e:any)=>{
      if(cancelled)return;
      verifiedRoomRef.current='';
      setError('교사 대기실 재접속 확인 실패: '+(e?.message||'다시 확인해 주세요.'));
    });
    return ()=>{cancelled=true;};
  },[confirmed,roomsLoaded,selectedKey,identity.uid,selectedRoom?.ownerUid,selectedRoom?.scope]);

  // One available teacher requires no extra click. With multiple teachers,
  // only a previously selected room is restored automatically.
  useEffect(()=>{
    if(!confirmed||!roomsLoaded||busy||switchingRef.current)return;
    if(rooms.length===1&&!selectedRoom)void chooseRoom(rooms[0]);
  },[confirmed,roomsLoaded,rooms.map(roomKey).join('|'),selectedKey,busy]);

  useEffect(()=>{
    if(!confirmed||!selectedRoom)return;
    const unsubscribe=watchOwnRoomStudent(identity,selectedRoom,row=>{
      if(row?.status==='BLOCKED'){
        setStudent(null);
        setAssignedPaperId('');
        setError('이 선생님이 학생의 대기실 입장을 차단했습니다.');
      }else if(row?.status==='WAITING'){
        // The teacher has not admitted this UID yet. A stale background
        // permission error is not an additional instruction for the pupil.
        setError(previous=>/Missing or insufficient permissions|permission.denied/i.test(previous)?'':previous);
      }
      if(row?.status!=='APPROVED'){setStudent(null);setLobby(null);setAssignedPaperId('');setResumeKey('');}
      setPreMember(row);
    },e=>{
      if('code' in e&&e.code==='permission-denied')
        setError('교사 대기실 본인 정보 조회 권한을 확인할 수 없습니다. 선생님께 연결 상태를 확인해 달라고 요청하세요.');
      else setError('교사 대기실 본인 정보 조회 오류: '+e.message);
    });
    return unsubscribe;
  },[confirmed,selectedRoom?.ownerUid,selectedRoom?.scope,identity.uid]);

  useEffect(()=>{
    if(!confirmed||preMember?.status!=='APPROVED'||!selectedRoom)return;
    let cancelled=false;
    void joinSchoolClass(selectedRoom.route,identity.name,preMember.personalUid).then(async record=>{
      await attachRoomPersonalUid(identity,selectedRoom,record.uid);
      if(!cancelled)setStudent(record);
    }).catch(e=>{if(!cancelled)setError('교사 Firebase 연결 확인: '+(e.message||'연결 실패'));});
    return ()=>{cancelled=true;};
  },[confirmed,preMember?.status,selectedRoom?.ownerUid,selectedRoom?.scope,
    selectedRoom?.route.projectId,preMember?.personalUid,identity.uid]);

  useEffect(()=>{
    if(!student)return;
    const stopLobby=onSnapshot(studentLobbyRef(student),snapshot=>{
      if(!snapshot.exists()){setError('개인 학급 등록 정보가 없습니다.');return;}
      const data=snapshot.data() as LobbyEntry;
      setLobby(data);
      if(data.status==='BLOCKED'||data.status==='LEFT'){
        setResumeKey('');setAssignedPaperId('');
        if(data.status==='BLOCKED')setError('교사가 학급 접속을 차단했습니다.');
      }
    },e=>setError(
      e.code==='permission-denied'
        ? '학급 대기실 승인 정보 조회가 거부되었습니다. 선생님께 Firebase 보안 규칙 및 학생 승인 상태를 확인해 달라고 요청하세요.'
        : '학급 대기실 승인 정보 조회 실패: '+e.message
    ));
    return ()=>{stopLobby();};
  },[student?.uid,student?.route.projectId,student?.route.teacherUid]);

  const approved=!!student&&!!selectedRoom&&preMember?.status==='APPROVED'&&lobby?.status==='APPROVED'&&
    preMember.personalUid===student.uid&&preMember.uid===identity.uid&&preMember.name===identity.name&&
    preMember.classNum===identity.classNum&&student.route.projectId===selectedRoom.route.projectId&&
    student.route.teacherUid===selectedRoom.route.teacherUid&&lobby.name===student.name;
  const currentKey=approved&&student?[selectedKey,student.route.projectId,student.uid,lobby?.assignedNewspaperId||'',resumeRetry].join(':'):'';
  const checking=!!currentKey&&resumeKey!==currentKey;
  // Once per verified membership. Going back to the lobby must not bounce the pupil back into the paper.
  useEffect(()=>{
    if(!checking||!student)return;
    let cancelled=false;
    setError('');setNotice('');
    void resumeCurrentPaper(student).then(({paperId,notice})=>{
      if(cancelled||switchingRef.current)return;
      setResumeKey(currentKey);setAssignedPaperId(paperId);setNotice(notice);
      if(paperId)onNewspaperReady();
      else if(showNewspaper)onBackToClassroom();
    }).catch(e=>{
      if(cancelled||switchingRef.current)return;
      setResumeKey(currentKey);setAssignedPaperId('');
      setError(e.message||'현재 신문을 확인할 수 없어요. 다시 시도해 주세요.');
    });
    return ()=>{cancelled=true;};
  },[currentKey,checking]);
  const exitClassroom=async()=>{
    if(busy||switchingRef.current)return;
    setBusy(true);setError('');
    const cleanupErrors:string[]=[];
    // A Firestore permission failure must not trap a student on this screen.
    // Attempt both remote records independently, then always end the local
    // session. A failed remote LEFT write is reported, never claimed as done.
    if(selectedRoom){
      try{await leaveTeacherRoom(identity,selectedRoom);}
      catch(e:any){cleanupErrors.push('교사 대기실 퇴장 기록: '+(e?.message||'저장 실패'));}
    }
    if(student){
      try{
        const personalRef=studentLobbyRef(student);
        const current=await getDocFromServer(personalRef);
        if(current.exists()&&['WAITING','APPROVED'].includes(String(current.data().status)))
          await updateDoc(personalRef,{status:'LEFT'});
      }catch(e:any){cleanupErrors.push('개인 학급 퇴장 기록: '+(e?.message||'저장 실패'));}
    }
    if(cleanupErrors.length){
      window.alert('서버의 퇴장 기록 일부를 정리하지 못했습니다.\n'
        +'이 브라우저에서는 로그아웃하고 학교 선택 화면으로 이동합니다.\n'
        +'교사 화면에 이전 승인 기록이 남을 수 있으므로 선생님께 확인해 주세요.\n\n'
        +cleanupErrors.join('\n'));
    }
    try{await onExit();}
    catch(e:any){
      // Preserve the error if even local navigation unexpectedly fails.
      setError('학교 선택 화면으로 이동하지 못했습니다. 페이지를 새로고침해 주세요. '+(e?.message||''));
    }finally{setBusy(false);}
  };
  const leavePaper=async()=>{
    if(!student||busy)return;
    if(!window.confirm('현재 신문사에서 나와 다른 신문사 코드를 입력하시겠습니까?\n\n'+
      '작성한 기사와 사진은 삭제되지 않지만 이전 신문사 접근이 끊깁니다. 필요한 경우 선생님께 다시 배정을 요청할 수 있습니다.'))return;
    setBusy(true);setError('');setNotice('');
    try{
      await leaveGroupNewspaper(student);
      setAssignedPaperId('');setCode('');
      onBackToClassroom();
      setNotice('신문사 배정이 해제되었습니다. 다른 신문사의 4자리 코드를 입력하세요.');
    }catch(e:any){setError('신문사 퇴장 실패: '+(e?.message||'다시 시도해 주세요.'));}
    finally{setBusy(false);}
  };
  useEffect(()=>{
    if(!student||!showNewspaper||!assignedPaperId)return;
    // The teacher may move a student out of the newspaper in real time.
    // Keep their classroom account APPROVED, but immediately close the
    // newspaper view when access is revoked or reassigned.
    return onSnapshot(studentAccessRef(student),{includeMetadataChanges:true},snap=>{
      if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
      if(snap.exists()&&snap.data().active===true&&snap.data().newspaperId===assignedPaperId)return;
      setAssignedPaperId('');setCode('');
      onBackToClassroom();
      setNotice('선생님이 신문사 배정을 해제했습니다. 새로운 코드를 입력해 입장해 주세요.');
    },e=>setError('신문사 배정 확인 실패: '+e.message));
  },[student?.uid,student?.route.teacherUid,showNewspaper,assignedPaperId,onBackToClassroom]);
  const enter=async(e:React.FormEvent)=>{
    e.preventDefault();
    if(!student||busy||!approved)return;
    setBusy(true);setError('');
    try{
      const paperId=await enterGroupNewspaper(student,code.trim());
      setAssignedPaperId(paperId);
      setCode('');
      onNewspaperReady();
    }catch(e:any){setError(e.message||'신문사에 입장하지 못했습니다.');}
    finally{setBusy(false);}
  };
  if(showNewspaper&&student&&approved&&!checking&&assignedPaperId)
    return <div key={student.uid+':'+assignedPaperId}>
      <div className="bg-white border-b border-slate-200 px-4 py-2">
        <div className="flex flex-wrap gap-2 items-center">
          <button type="button" onClick={onBackToClassroom}
            className="text-sm font-bold text-indigo-900 border border-indigo-200 rounded-lg px-3 py-2">
            ← 선생님 대기실로
          </button>
          <button type="button" disabled={busy} onClick={()=>void leavePaper()}
            className="text-sm font-bold text-amber-900 border border-amber-300 rounded-lg px-3 py-2 disabled:opacity-40">
            신문사에서 나가기 · 다른 신문사 선택
          </button>
          <button type="button" disabled={busy} onClick={()=>void exitClassroom()}
            className="text-sm font-bold text-rose-800 border border-rose-200 rounded-lg px-3 py-2 disabled:opacity-40">
            학급에서 나가기
          </button>
        </div>
      </div>
      <InvitedStudentNewspaper classroomSession={classroomStudentContext(student,assignedPaperId)}/>
    </div>;

  return <main className="wp-workspace wp-student min-h-screen p-4 sm:p-8">
    <div className="max-w-xl mx-auto bg-white border border-indigo-100 shadow rounded-2xl p-6 space-y-4">
      <span className="wp-role">학생 · 입장 대기실</span>
      <h1 className="font-bold text-xl text-indigo-950">우리 반 신문 제작실</h1>
      <p className="text-sm text-slate-700">{identity.schoolName||identity.schoolId} · {identity.year}학년도 · {identity.grade}학년 {identity.classNum}반</p>
      <p className="text-sm font-semibold">{identity.name} 학생</p>
      {!roomsLoaded&&<p role="status" className="text-sm text-slate-500">학급 대기실과 선생님 정보를 확인하는 중…</p>}
      {roomsLoaded&&rooms.length===0&&<p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
        우리 반 공통 대기실에 입장했습니다. 아직 개설된 선생님 대기실이 없습니다.
        선생님이 학급 또는 학년 전체 대기실을 개설하면 여기에 이름이 자동으로 나타납니다.
      </p>}
      {rooms.length===1&&<div className="rounded-lg bg-indigo-50 p-3 space-y-1">
        <p className="font-bold text-indigo-950 text-sm">{rooms[0].teacherName} 선생님 대기실</p>
        <p className="text-xs text-indigo-700">{rooms[0].scope==='GRADE'?'학년 전체 대상':'우리 반 대상'} · 자동 선택</p>
      </div>}
      {rooms.length>1&&<section className="space-y-2">
        <h2 className="font-extrabold text-sm text-indigo-950">어느 선생님 대기실로 입장할까요?</h2>
        <p className="text-xs text-slate-600">선생님을 선택하면 해당 선생님에게만 대기 명단이 표시됩니다. 다른 선생님을 누르면 대기실을 이동합니다.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {rooms.map(room=><button type="button" key={roomKey(room)}
            disabled={busy} onClick={()=>void chooseRoom(room)}
            aria-pressed={selectedKey===roomKey(room)}
            className={'rounded-xl border-2 text-left p-3 disabled:opacity-40 '+
              (selectedKey===roomKey(room)?'border-indigo-800 bg-indigo-50':'border-slate-200 bg-white hover:bg-slate-50')}>
            <strong className="block text-sm">{room.teacherName} 선생님</strong>
            <span className="text-xs text-slate-600">{room.scope==='GRADE'?'학년 전체 대기실':'우리 반 대기실'}</span>
            {selectedKey===roomKey(room)&&<span className="block text-xs font-bold mt-1 text-emerald-700">✓ 현재 선택</span>}
          </button>)}
        </div>
      </section>}
      {selectedRoom&&preMember?.status==='WAITING'&&<p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
        {selectedRoom.teacherName} 선생님의 대기실에서 승인을 기다리고 있습니다.
        다른 기기에서 왔다면 선생님께 이 화면을 보여 주세요.
        <span className="block mt-1 text-xs">기기 표시 · {identity.uid.slice(-5)}</span>
      </p>}
      {selectedRoom&&preMember?.status==='APPROVED'&&!approved&&<p role="status" className="rounded-lg bg-sky-50 p-3 text-sm text-sky-950">
        {selectedRoom.teacherName} 선생님의 승인이 완료되었습니다. 해당 신문 제작실에 연결하는 중입니다.
      </p>}
      {approved&&<p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-950">
        {checking?'지금 만들고 있는 신문을 확인하고 있어요.':assignedPaperId?'진행 중인 신문이 있어요.':'학급 입장이 승인되었어요. 모둠 신문은 선생님이 알려 준 코드로 시작하세요.'}
      </p>}
      {error&&!(preMember?.status==='WAITING'&&
        /Missing or insufficient permissions|permission.denied|권한을 확인할 수 없습니다/.test(error))&&
        <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {notice&&<p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}
      {approved&&!checking&&(assignedPaperId||error)&&<button type="button" disabled={busy}
        className="rounded-lg bg-indigo-900 px-4 py-3 text-sm font-bold text-white"
        onClick={()=>setResumeRetry(n=>n+1)}>{assignedPaperId?'내 신문 이어서 만들기':'배정 다시 확인'}</button>}
      {selectedRoom&&preMember?.status==='APPROVED'&&!checking&&!assignedPaperId&&<form onSubmit={enter} className="space-y-3">
        <label className="block text-sm font-bold">모둠 신문사 코드
          <input value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,4))}
            inputMode="numeric" maxLength={4} placeholder="숫자 4자리"
            className="block mt-2 w-44 rounded-lg border p-3 font-mono text-xl tracking-widest"/>
        </label>
        {!approved&&<p role="status" className="text-xs text-amber-800">
          교사 승인은 완료되었습니다. 개인 신문 제작실 연결을 확인하고 있습니다.
          계속 이 상태라면 선생님께 ‘승인 연결 다시 확인’을 요청하세요.
        </p>}
        <p className="text-xs leading-relaxed text-slate-600">모둠 신문에는 처음 배정된 날부터 30일간 들어갈 수 있어요. 기간이 끝나도 저장한 기사는 남아요.</p>
        <button type="submit" disabled={busy||!approved||code.length!==4}
          className="rounded-lg bg-indigo-900 px-4 py-3 text-white text-sm font-bold disabled:opacity-40">
          {busy?'입장 확인 중…':'해당 신문사 입장'}
        </button>
      </form>}
      <p className="text-xs text-slate-500">같은 브라우저는 학급 입장 정보를 최대 7일 동안 기억해요. 다른 기기에서는 선생님이 번호와 이름을 확인한 뒤 이어서 작업할 수 있어요. 공용 기기는 사용 후 학급에서 나가세요.</p>
      <button type="button" disabled={busy} onClick={()=>void exitClassroom()}
        className="rounded-lg border px-3 py-2 text-xs disabled:opacity-40">
        {busy?'학급 퇴장 처리 중…':'학급에서 나가기 · 학교·학급 다시 선택'}
      </button>
    </div>
  </main>;
}

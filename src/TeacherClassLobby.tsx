import React,{useEffect,useState} from 'react';
import {collection,doc,getDoc,getDocs,onSnapshot,setDoc,updateDoc,writeBatch,Timestamp} from 'firebase/firestore';
import {connectTeacherFirestore,createPersonalNewspapers,type ClassFolder,type PersonalNewspaper} from './lib/personalFirestore';
import {getFirebaseConnection} from './lib/firebaseProvisioning';
import {classFolderId,registerTeacherClass,type LobbyEntry} from './lib/classroomDirectory';

type RosterRow=LobbyEntry&{uid:string;accessPaperId?:string;accessActive?:boolean};
export default function TeacherClassLobby({session,folder,papers,refreshPapers,showToast}:{
  session:{
    userId:string;googleCredential?:string;googleEmail?:string;
    schoolId:string;schoolName?:string;name:string;teacherType:string;subjects?:string[];
  };
  folder:ClassFolder;
  papers:PersonalNewspaper[];
  refreshPapers:()=>Promise<void>;
  showToast:(message:string,kind:string)=>void;
}){
  const [students,setStudents]=useState<RosterRow[]>([]);
  const [busy,setBusy]=useState(false);
  const [registered,setRegistered]=useState(false);
  const [localClassReady,setLocalClassReady]=useState(false);
  const [registrationPending,setRegistrationPending]=useState(true);
  const [problem,setProblem]=useState('');
  const connection=getFirebaseConnection(session.userId);
  const connect=async()=>{
    if(!connection||connection.status!=='READY'||!session.googleCredential)
      throw Error('교사 개인 Firebase와 Google 인증을 먼저 완료해 주세요.');
    return connectTeacherFirestore(connection,session.googleCredential,session.googleEmail);
  };
  useEffect(()=>{
    let cancelled=false;
    const unsubscribers:Array<()=>void>=[];
    void connect().then(ctx=>{
      if(cancelled)return;
      let currentRoster:RosterRow[]=[];
      let currentAccess:Record<string,{newspaperId:string;active:boolean}>={};
      const render=()=>setStudents(currentRoster.map(student=>({
        ...student,
        accessPaperId:currentAccess[student.uid]?.newspaperId,
        accessActive:currentAccess[student.uid]?.active
      })));
      unsubscribers.push(onSnapshot(
        collection(ctx.db,'teachers',ctx.uid,'classLobbies',folder.id,'students'),
        snapshot=>{
          currentRoster=snapshot.docs.map(d=>({uid:d.id,...d.data()} as RosterRow))
            .sort((a,b)=>a.name.localeCompare(b.name,'ko'));
          render();
        },
        err=>setProblem('학생 입장 목록을 읽지 못했습니다: '+err.message)
      ));
      unsubscribers.push(onSnapshot(
        collection(ctx.db,'teachers',ctx.uid,'studentAccess'),
        snapshot=>{
          currentAccess=Object.fromEntries(snapshot.docs.map(d=>
            [d.id,{newspaperId:String(d.data().newspaperId||''),active:d.data().active===true}]));
          render();
        },
        err=>setProblem('학생 배정 정보를 읽지 못했습니다: '+err.message)
      ));
    }).catch(err=>setProblem(err.message));
    return ()=>{cancelled=true;unsubscribers.forEach(stop=>stop());};
  },[folder.id,session.userId,session.googleCredential]);
  useEffect(()=>{
    let cancelled=false;
    let classroomSaved=false;
    setRegistrationPending(true);
    setRegistered(false);
    setLocalClassReady(false);
    void connect().then(async ctx=>{
      // A teacher entering a class automatically publishes the class directory.
      // No separate classroom registration action is required.
      await setDoc(doc(ctx.db,'teachers',ctx.uid,'classrooms',folder.id),{
        schoolId:session.schoolId,schoolName:session.schoolName||'',
        year:folder.year,grade:folder.grade,classNum:folder.classNum,
        id:folder.id,label:folder.label
      },{merge:true});
      classroomSaved=true;
      if(!cancelled)setLocalClassReady(true);
      await registerTeacherClass(connection!,session.googleCredential!,ctx.uid,
        session.schoolId,session.schoolName||session.schoolId,folder);
      if(!cancelled){setRegistered(true);setProblem('');}
    }).catch(e=>{if(!cancelled)setProblem((classroomSaved?'학생용 학급 연결 실패: ':'학급 준비 또는 학생용 연결 실패: ')+e.message);})
      .finally(()=>{if(!cancelled)setRegistrationPending(false);});
    return ()=>{cancelled=true;};
  },[folder.id,session.schoolId,session.schoolName,session.userId,session.googleCredential]);
  // Same school/classroom registration as the directory, but a teacher-shared
  // classroom link works even when the independent Cloudflare directory is stale.
  const shareClassroomLink=async()=>{
    try {
      if(!connection||!connection.projectId||!connection.appId||!connection.apiKey)
        throw Error('교사 Firebase 연결 정보를 먼저 확인해 주세요.');
      const ctx=await connect();
      const route={
        schoolId:session.schoolId,schoolName:session.schoolName||session.schoolId,
        year:folder.year,grade:folder.grade,classNum:folder.classNum,
        teacherUid:ctx.uid,projectId:connection.projectId,appId:connection.appId,
        apiKey:connection.apiKey,authDomain:connection.authDomain
      };
      const base=window.location.origin+window.location.pathname;
      const url=base+'#/join-class?data='+encodeURIComponent(JSON.stringify(route));
      await navigator.clipboard.writeText(url);
      showToast('학생 대기실 입장 링크를 복사했습니다. 학생에게 전달하세요.','success');
    }catch(e:any){showToast('입장 링크 복사 실패: '+e.message,'error');}
  };
  const block=async(row:RosterRow)=>{
    if(!window.confirm(row.name+' 학생의 학급 접속을 차단하시겠습니까?'))return;
    setBusy(true);
    try{
      const ctx=await connect();
      const batch=writeBatch(ctx.db);
      batch.update(doc(ctx.db,'teachers',ctx.uid,'classLobbies',folder.id,'students',row.uid),{status:'BLOCKED'});
      const access=await getDoc(doc(ctx.db,'teachers',ctx.uid,'studentAccess',row.uid));
      if(access.exists())batch.update(access.ref,{active:false});
      await batch.commit();
      showToast('선택한 학생의 접근을 차단했습니다.','success');
    }catch(e:any){setProblem(e.message);}
    finally{setBusy(false);}
  };
  const allocateOnePerStudent=async()=>{
    const targets=students.filter(x=>x.status!=='BLOCKED'&&!x.assignedNewspaperId&&!x.accessPaperId);
    if(!targets.length){setProblem('아직 배정할 학생이 없습니다. 학생들이 먼저 학급에 입장해야 합니다.');return;}
    if(!window.confirm('입장한 학생 '+targets.length+'명에게 각각 개인 신문사 1개를 생성·배정할까요? 기존 모둠 배정 학생은 제외합니다.'))return;
    setBusy(true);setProblem('');
    let completed=0;
    try{
      const ctx=await connect();
      for(const student of targets){
        // Stable UUID per classroom/student. Retry reuses the same receipt,
        // so a partial failure never generates another newspaper for them.
        const source=new TextEncoder().encode('wepress-personal:'+ctx.uid+':'+folder.id+':'+student.uid);
        const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',source)))
          .slice(0,16).map(x=>x.toString(16).padStart(2,'0')).join('');
        const requestId=hash.slice(0,8)+'-'+hash.slice(8,12)+'-'+hash.slice(12,16)+'-'+hash.slice(16,20)+'-'+hash.slice(20,32);
        const currentAccess=await getDoc(doc(ctx.db,'teachers',ctx.uid,'studentAccess',student.uid));
        if(currentAccess.exists())continue;
        const [paper]=await createPersonalNewspapers(ctx,{
          schoolId:session.schoolId,schoolName:session.schoolName,
          classFolderId:folder.id,teacherName:session.name,
          teacherType:session.teacherType,grade:folder.grade,classNum:folder.classNum,
          grades:[folder.grade],subjects:session.subjects
        },1,requestId);
        const batch=writeBatch(ctx.db);
        batch.update(doc(ctx.db,'teachers',ctx.uid,'classLobbies',folder.id,'students',student.uid),{
          status:'APPROVED',assignedNewspaperId:paper.id
        });
        batch.set(doc(ctx.db,'teachers',ctx.uid,'studentAccess',student.uid),{
          newspaperId:paper.id,classFolderId:folder.id,active:true,
          expiresAt:Timestamp.fromMillis(Date.now()+90*86400000),mode:'PERSONAL'
        });
        await batch.commit();
        completed++;
      }
      await refreshPapers();
      showToast('학생 '+completed+'명의 개인 신문 제작실을 생성·배정했습니다.','success');
    }catch(e:any){setProblem('일부 배정 처리 후 중단: '+e.message+'. 같은 버튼으로 안전하게 이어서 배정할 수 있습니다.');}
    finally{setBusy(false);}
  };
  const unassigned=students.filter(row=>!row.accessActive || !row.accessPaperId);
  const grouped=papers.map(paper=>({
    paper,members:students.filter(row=>row.accessActive&&row.accessPaperId===paper.id)
  }));
  return <section className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
    <h4 className="font-extrabold text-lg text-indigo-950">우리 반 실시간 현황 · {folder.label}</h4>
    <p className="text-sm text-slate-700">학생이 학교·학년·반·이름을 입력하면 아래 대기 학생 명단에 표시됩니다. 학생이 신문사 코드를 입력하면 해당 신문사(모둠)로 자동 이동합니다.</p>
    <p role="status" className={`text-xs font-bold ${registered?'text-emerald-800':'text-amber-800'}`}>{registrationPending?'학급 공간과 학생 입장 연결을 준비하는 중…':registered?'학급 개설 완료 · 학생 입장 가능':localClassReady?'학급 대기실 저장 완료 · 학생은 입장 링크로 접속 가능 (학교 검색 연결은 점검 필요)':'학급 준비 상태 확인 필요 · 아래 오류를 점검해 주세요'}</p>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={()=>void shareClassroomLink()}
        disabled={!localClassReady}
        className="bg-indigo-950 text-white rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-40">
        학생 대기실 입장 링크 복사
      </button>
      <button type="button" disabled={busy||students.length===0} onClick={()=>void allocateOnePerStudent()} className="bg-emerald-800 text-white rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-40">
        1인 1신문 일괄 생성·자동 배정
      </button>
      <span className="text-xs text-slate-600">입장 {students.length}명</span>
    </div>
    {problem&&<p role="alert" className="text-xs text-rose-800">{problem}</p>}
    <div className="space-y-4" aria-live="polite">
      <div className="rounded-xl border-2 border-indigo-200 bg-white p-3 space-y-2">
        <h5 className="font-black text-base text-indigo-950">학급 대기 학생 · {unassigned.length}명</h5>
        <div className="flex flex-wrap gap-2">
          {unassigned.length===0&&<p className="text-sm text-slate-500">신문사에 들어가지 않은 학생이 없습니다.</p>}
          {unassigned.map(row=><div key={row.uid} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2">
            <span className="text-sm font-bold">{row.name}</span>
            {row.status==='BLOCKED'&&<span className="text-xs text-red-700">접속 차단됨</span>}
            {row.status!=='BLOCKED'&&<button type="button" disabled={busy} onClick={()=>void block(row)} className="text-xs text-rose-700 border border-rose-200 rounded px-2 py-1">차단</button>}
          </div>)}
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {grouped.map(({paper,members})=><div key={paper.id} className="rounded-2xl bg-stone-950 border-2 border-amber-400 p-4 shadow-lg">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h5 className="font-black text-lg text-white">{paper.title}</h5>
              <p className="text-xs font-bold text-amber-200">신문사(모둠) 입장 코드</p>
            </div>
            <span className="text-xs font-black rounded-full bg-stone-800 text-white px-2 py-1">{members.length}명</span>
          </div>
          <div className="font-mono text-5xl sm:text-6xl font-black tracking-[0.18em] text-yellow-300 text-center py-4 select-all" title="학생에게 안내할 4자리 신문사 코드">{paper.code}</div>
          <div className="border-t border-stone-700 pt-3 flex flex-wrap gap-2 min-h-12">
            {members.length===0?<span className="text-sm text-stone-400">코드를 입력한 학생이 여기에 나타납니다.</span>:members.map(row=>
              <span key={row.uid} className="bg-amber-300 text-stone-950 rounded-lg px-3 py-2 text-sm font-black">{row.name}</span>
            )}
          </div>
        </div>)}
        {grouped.length===0&&<p className="text-sm text-slate-500">신문사를 만들면 이곳에 큰 입장 코드와 모둠별 학생 명단이 나타납니다.</p>}
      </div>
    </div>
  </section>;
}

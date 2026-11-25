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
  const register=async()=>{
    if(!connection||busy)return;
    setBusy(true);setProblem('');
    try{
      const ctx=await connect();
      await setDoc(doc(ctx.db,'teachers',ctx.uid,'classrooms',folder.id),{
        schoolId:session.schoolId,schoolName:session.schoolName||'',
        year:folder.year,grade:folder.grade,classNum:folder.classNum,
        id:folder.id,label:folder.label
      },{merge:true});
      await registerTeacherClass(connection,session.googleCredential!,ctx.uid,
        session.schoolId,session.schoolName||session.schoolId,folder);
      setRegistered(true);
      showToast(folder.label+' 학생 입장 등록 완료. 학생에게는 학교·학년·반 선택만 안내하세요.','success');
    }catch(e:any){setProblem(e.message||'학급 입장 등록 실패');}
    finally{setBusy(false);}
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
  return <section className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
    <h4 className="font-extrabold text-sm text-indigo-950">우리 반 입장 학생 · {folder.label}</h4>
    <p className="text-xs text-slate-600">학생은 학교·학년·반·이름으로 입장합니다. 모둠 신문은 해당 학급의 4자리 코드로 선택하고, 1인 1신문은 선생님이 한 번에 배정할 수 있습니다.</p>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" disabled={busy} onClick={()=>void register()} className="bg-indigo-900 text-white rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-40">
        {registered?'학급 입장 정보 다시 등록':'학생 입장용 학급 등록'}
      </button>
      <button type="button" disabled={busy||students.length===0} onClick={()=>void allocateOnePerStudent()} className="bg-emerald-800 text-white rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-40">
        1인 1신문 일괄 생성·자동 배정
      </button>
      <span className="text-xs text-slate-600">입장 {students.length}명</span>
    </div>
    {problem&&<p role="alert" className="text-xs text-rose-800">{problem}</p>}
    <div className="space-y-1" aria-live="polite">
      {students.length===0&&<p className="text-xs text-slate-500">현재 들어온 학생이 없습니다.</p>}
      {students.map(row=><div key={row.uid} className="flex flex-wrap gap-2 justify-between items-center border border-indigo-100 bg-white rounded-lg p-2">
        <span className="text-xs font-bold">{row.name} <span className="font-normal text-slate-600">· {row.status==='BLOCKED'?'차단됨':row.assignedNewspaperId?'개인 신문 배정':row.accessPaperId?'모둠 신문 입장':'학급 대기실'}</span></span>
        {row.status!=='BLOCKED'&&<button type="button" disabled={busy} onClick={()=>void block(row)} className="text-xs text-rose-700 border rounded px-2 py-1">접속 차단</button>}
      </div>)}
    </div>
  </section>;
}

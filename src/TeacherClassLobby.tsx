import React,{useEffect,useState} from 'react';
import {collection,doc,getDoc,getDocs,onSnapshot,setDoc,updateDoc,writeBatch,Timestamp} from 'firebase/firestore';
import {connectTeacherFirestore,createPersonalNewspapers,type ClassFolder,type PersonalNewspaper} from './lib/personalFirestore';
import {getFirebaseConnection} from './lib/firebaseProvisioning';
import {classFolderId,type LobbyEntry} from './lib/classroomDirectory';
import {conflictsWithExistingStudent,visibleRoomMembers} from './lib/roomStudentIdentity';
import {publishTeacherRoom,inspectOwnTeacherRoom,clearOwnTestTeacherRoom,watchRoomStudents,approveRoomStudents,replaceApprovedRoomStudent,blockRoomStudent,
 type TeacherRoom,type RoomStudent} from './lib/teacherRoomDirectory';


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
  const [preRows,setPreRows]=useState<RoomStudent[]>([]);
  const [room,setRoom]=useState<TeacherRoom|null>(null);
  const [busy,setBusy]=useState(false);
  const [registered,setRegistered]=useState(false);
  const [securityReady,setSecurityReady]=useState(false);
  const [localClassReady,setLocalClassReady]=useState(false);
  const [registrationPending,setRegistrationPending]=useState(true);
  const [problem,setProblem]=useState('');
  const [resetInfo,setResetInfo]=useState<{
    projectId:string;folderId:string;students:number;scope:'CLASS'|'GRADE';
  }|null>(null);
  const [resetWords,setResetWords]=useState('');
  const [resetBusy,setResetBusy]=useState(false);
  const [retryRegistration,setRetryRegistration]=useState(0);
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
          currentRoster=visibleRoomMembers(snapshot.docs.map(d=>({uid:d.id,...d.data()} as RosterRow)))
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
    setSecurityReady(false);
    setRoom(null);
    setLocalClassReady(false);
    void connect().then(async ctx=>{
      // An outdated private-Firebase rule must never hide the independent,
      // centrally stored teacher waiting list. Keep approval disabled until
      // V5 is verified, but allow the teacher to see who is waiting.
      const security=await getDoc(doc(ctx.db,'teachers',ctx.uid,'securityStatus','rules'));
      const rulesVersion=security.exists()?Number(security.data().version||0):0;
      const rulesVerified=rulesVersion>=5;
      if(!cancelled)setSecurityReady(rulesVerified);
      // A teacher entering a class automatically publishes the class directory.
      // No separate classroom registration action is required.
      await setDoc(doc(ctx.db,'teachers',ctx.uid,'classrooms',folder.id),{
        schoolId:session.schoolId,schoolName:session.schoolName||'',
        year:folder.year,grade:folder.grade,classNum:folder.classNum,
        id:folder.id,label:folder.label
      },{merge:true});
      classroomSaved=true;
      if(!cancelled)setLocalClassReady(true);
      const published=await publishTeacherRoom(session.googleCredential!,{
        projectId:connection!.projectId,appId:connection!.appId,
        apiKey:connection!.apiKey,authDomain:connection!.authDomain,
        teacherUid:ctx.uid,schoolId:session.schoolId,
        schoolName:session.schoolName||session.schoolId,
        year:folder.year,grade:folder.grade,classNum:folder.classNum,folderId:folder.id
      },session.name,session.teacherType,session.teacherType==='SUBJECT'?'GRADE':'CLASS');
      if(!cancelled){
        setRoom(published);setRegistered(true);
        setProblem(!rulesVerified?'교사 승인 보안 규칙 V5 이상 업데이트가 필요합니다. 대기 학생 명단은 확인할 수 있지만 승인 및 신문사 입장은 보안 규칙 업데이트 후 이용할 수 있습니다. [개인 Firebase 설정] → [학생 승인 보안 규칙 업데이트·점검]을 실행해 주세요.':rulesVersion<6?'기본 학급 운영은 가능합니다. 새 신문 편집기의 글자 서식을 저장하려면 [개인 Firebase 설정] → [학생 승인 보안 규칙 업데이트·점검]에서 V6으로 업데이트해 주세요.':'');
      }
    }).catch(e=>{if(!cancelled)setProblem((classroomSaved?'학생용 학급 연결 실패: ':'학급 준비 또는 학생용 연결 실패: ')+e.message);})
      .finally(()=>{if(!cancelled)setRegistrationPending(false);});
    return ()=>{cancelled=true;};
  },[folder.id,session.schoolId,session.schoolName,session.userId,session.googleCredential,session.name,session.teacherType,retryRegistration]);
  // An existing room may belong to an old test Firebase project. Show the
  // exact teacher-owned roster before any destructive action.
  useEffect(()=>{
    if(!problem.includes('기존 연결 정보가 현재 보관함과 다릅니다') &&
       !problem.startsWith('이전 대기실 정리 실패:')){
      setResetInfo(null);setResetWords('');return;
    }
    let cancelled=false;
    const scope=session.teacherType==='SUBJECT'?'GRADE':'CLASS';
    void inspectOwnTeacherRoom(session.googleCredential||'',{
      schoolId:session.schoolId,year:folder.year,grade:folder.grade,classNum:folder.classNum
    },scope).then(info=>{
      if(cancelled)return;
      setResetInfo(info.room?{
        projectId:info.room.route.projectId,
        folderId:info.room.route.folderId||'',
        students:info.studentCount,scope
      }:null);
    }).catch(err=>{if(!cancelled)setProblem('기존 대기실 조회 실패: '+err.message);});
    return ()=>{cancelled=true;};
  },[problem,session.googleCredential,session.schoolId,session.teacherType,folder.year,folder.grade,folder.classNum]);
  const resetTestRoom=async()=>{
    if(resetBusy||!resetInfo||resetWords!=='연결 기록 삭제')return;
    if(!window.confirm('이 교사 대기실에 연결된 '+resetInfo.students+'명의 입장·승인 기록을 삭제합니다. 기존 신문사·기사 및 개인 Firebase 자료는 삭제되지 않습니다. 이 학생들의 기존 승인 상태는 복구할 수 없습니다. 계속할까요?'))return;
    setResetBusy(true);
    try{
      const removed=await clearOwnTestTeacherRoom({
        googleToken:session.googleCredential||'',scope:resetInfo.scope,
        route:{schoolId:session.schoolId,year:folder.year,grade:folder.grade,classNum:folder.classNum},
        expectedProjectId:resetInfo.projectId,expectedFolderId:resetInfo.folderId,
        expectedStudents:resetInfo.students
      });
      setResetWords('');setResetInfo(null);setProblem('');
      showToast('이전 대기실의 학생 입장·승인 기록 '+removed+'건을 정리했습니다. 현재 연결을 다시 확인합니다.','success');
      setRetryRegistration(v=>v+1);
    }catch(error:any){
      setProblem('이전 대기실 정리 실패: '+(error?.message||String(error)));
    }finally{setResetBusy(false);}
  };
  // The central Spark waiting room is visible only to the teacher who owns
  // this directory route. Students never receive a class roster query.
  useEffect(()=>{
    if(!registered||!room)return;
    return watchRoomStudents({
      schoolId:session.schoolId,grade:folder.grade,classNum:folder.classNum,year:folder.year
    },room,setPreRows,e=>setProblem('교사 대기실 명단 오류: '+e.message));
  },[registered,room?.ownerUid,room?.scope,session.schoolId,folder.grade,folder.classNum,folder.year]);

  // After a teacher approves a central waiting-room entry, the student
  // connects anonymously to the teacher's own Firebase and links its UID.
  // The teacher then mirrors APPROVED into teacher-owned Firestore. Its rules
  // NEVER let anonymous students approve themselves.
  useEffect(()=>{
    const pending=preRows.filter(row=>row.personalUid&&
      (row.status==='APPROVED'||row.status==='BLOCKED'));
    if(!registered||!pending.length)return;
    let cancelled=false;
    void connect().then(async ctx=>{
      for(const row of pending){
        if(cancelled)break;
        const ref=doc(ctx.db,'teachers',ctx.uid,'classLobbies',folder.id,'students',row.personalUid!);
        const record=await getDoc(ref);
        if(!record.exists()||record.data().name!==row.name||
          record.data().schoolId!==session.schoolId)continue;
        if(record.data().status!==row.status)
          await updateDoc(ref,{status:row.status});
        if(row.status==='BLOCKED'){
          const access=doc(ctx.db,'teachers',ctx.uid,'studentAccess',row.personalUid!);
          const current=await getDoc(access);
          if(current.exists()&&current.data().active===true)
            await updateDoc(access,{active:false});
        }
      }
    }).catch(e=>{if(!cancelled)setProblem('학생 승인 동기화 오류: '+e.message);});
    return ()=>{cancelled=true;};
  },[registered,preRows,students.map(row=>row.uid+':'+row.status).join('|'),folder.id,session.userId,session.schoolId,session.googleCredential]);

  const approveAll=async()=>{
    if(!securityReady){setProblem('학생을 승인하기 전에 개인 Firebase V5 보안 규칙을 업데이트해 주세요.');return;}
    const waiting=preRows.filter(x=>x.status==='WAITING');
    if(!waiting.length||!room)return;
    const names=preRows.map(r=>r.classNum+':'+r.name);
    const duplicateNames=new Set(names.filter((name,i)=>names.indexOf(name)!==i));
    const safe=waiting.filter(row=>!duplicateNames.has(row.classNum+':'+row.name));
    if(!safe.length){setProblem('동일한 이름으로 중복 입장한 학생이 있습니다. 학생을 확인하고 개별 승인하거나 잘못 들어온 학생을 퇴장시켜 주세요.');return;}
    if(!window.confirm(safe.length+'명을 일괄 승인할까요?'+
      (safe.length<waiting.length?' 중복된 이름 '+(waiting.length-safe.length)+'명은 확인이 필요하여 제외합니다.':' 학교·학급·이름을 확인해 주세요.')))return;
    setBusy(true);setProblem('');
    try{
      await approveRoomStudents({
        schoolId:session.schoolId,grade:folder.grade,classNum:folder.classNum,year:folder.year
      },room!,safe);
      showToast(safe.length+'명을 승인했습니다.','success');
    }catch(e:any){setProblem('학생 승인 실패: '+e.message);}
    finally{setBusy(false);}
  };
  const approveOne=async(row:RoomStudent)=>{
    if(!securityReady){setProblem('학생을 승인하기 전에 개인 Firebase V5 보안 규칙을 업데이트해 주세요.');return;}
    const conflicts=conflictsWithExistingStudent(preRows,row);
    const approvedSame=conflicts.find(item=>item.status==='APPROVED');
    if(approvedSame){
      setProblem(row.name+' 학생은 이미 승인된 동일 학급의 계정이 있습니다. '+
        '같은 이름과 신문사 공용 코드만으로 기존 학생인지 확인할 수 없으므로 새 계정을 자동 승인하지 않았습니다. '+
        '기존 브라우저 계정으로 재접속하거나 교사가 동일인 여부를 별도로 확인해 주세요.');
      return;
    }
    if(conflicts.length){
      setProblem('동일한 이름의 승인 대기 기록이 여러 개 있습니다. 학생을 확인한 뒤 중복 기록을 정리해 주세요.');
      return;
    }
    if(!window.confirm(row.name+' 학생이 실제 이 학급에 소속된 학생인지 확인하셨습니까?'))return;
    setBusy(true);setProblem('');
    try{
      await approveRoomStudents({
        schoolId:session.schoolId,grade:folder.grade,classNum:folder.classNum,year:folder.year
      },room!,[row]);
      showToast(row.name+' 학생을 승인했습니다.','success');
    }catch(e:any){setProblem('학생 승인 실패: '+e.message);}
    finally{setBusy(false);}
  };
  const replaceDuplicate=async(row:RoomStudent)=>{
    if(!securityReady){setProblem('새 학생 계정 승인을 위해 개인 Firebase V5 보안 규칙을 업데이트해 주세요.');return;}
    if(!room||busy||row.status!=='WAITING')return;
    const approved=conflictsWithExistingStudent(preRows,row)
      .filter(item=>item.status==='APPROVED');
    if(approved.length!==1){
      setProblem('기존 승인 계정을 한 명만 특정할 수 없습니다. 명단과 학생 신원을 직접 확인해 주세요.');
      return;
    }
    const old=approved[0];
    if(!window.confirm(
      row.name+' 학생을 직접 확인하셨습니까?\n\n'+
      '기존 로그인 계정은 차단하고 새 계정을 승인합니다. 기존 기사·사진·편집장 권한은 자동으로 새 계정에 옮겨지지 않으며 교사 보관 자료로 남습니다.\n\n'+
      '모둠 4자리 코드와 동일한 이름만으로는 학생 본인인지 증명할 수 없습니다. 확인하셨다면 계속하세요.'
    ))return;
    setBusy(true);setProblem('');
    try{
      await replaceApprovedRoomStudent({
        schoolId:session.schoolId,grade:folder.grade,classNum:folder.classNum,year:folder.year
      },room,old.uid,row.uid);
      // Revoke the old personal-project UID immediately in addition to the
      // teacher's BLOCKED mirror. The new student creates their own personal
      // record after the central APPROVED listener updates.
      if(old.personalUid){
        const ctx=await connect();
        const oldRef=doc(ctx.db,'teachers',ctx.uid,'classLobbies',folder.id,'students',old.personalUid);
        const oldRecord=await getDoc(oldRef);
        const oldAccess=doc(ctx.db,'teachers',ctx.uid,'studentAccess',old.personalUid);
        const oldAccessSnap=await getDoc(oldAccess);
        const batch=writeBatch(ctx.db);
        if(oldRecord.exists())batch.update(oldRef,{status:'BLOCKED'});
        if(oldAccessSnap.exists())batch.update(oldAccess,{active:false});
        if(oldRecord.exists()||oldAccessSnap.exists())await batch.commit();
      }
      showToast(row.name+' 학생의 새 계정 입장을 승인했습니다. 기존 계정은 차단했으며 기존 자료는 보존됩니다.','success');
    }catch(e:any){
      setProblem('계정 재승인 처리 확인 필요: '+(e?.message||'처리 실패')+
        '. 중앙 대기실 승인 여부와 기존 학생 접근 차단 여부를 다시 확인해 주세요.');
    }finally{setBusy(false);}
  };
  const blockPre=async(row:RoomStudent)=>{
    if(!window.confirm(row.name+' 학생의 학급 입장을 차단하시겠습니까?'))return;
    setBusy(true);setProblem('');
    try{
      // Revoke access in the teacher project first so no previously admitted
      // student retains article access if the central directory is unavailable.
      if(row.personalUid){
        const ctx=await connect();
        const ref=doc(ctx.db,'teachers',ctx.uid,'classLobbies',folder.id,'students',row.personalUid);
        const personal=await getDoc(ref);
        if(personal.exists())await updateDoc(ref,{status:'BLOCKED'});
        const access=doc(ctx.db,'teachers',ctx.uid,'studentAccess',row.personalUid);
        const current=await getDoc(access);
        if(current.exists())await updateDoc(access,{active:false});
      }
      await blockRoomStudent({
        schoolId:session.schoolId,grade:folder.grade,classNum:folder.classNum,year:folder.year
      },room!,row.uid);
      showToast(row.name+' 학생을 차단했습니다.','success');
    }catch(e:any){setProblem('학생 차단 오류: '+e.message);}
    finally{setBusy(false);}
  };
  const block=async(row:RosterRow)=>{
    if(!window.confirm(row.name+' 학생을 학급에서 퇴장시키고 재입장을 차단하시겠습니까? 작성된 원고는 보존됩니다.'))return;
    setBusy(true);
    try{
      const ctx=await connect();
      const batch=writeBatch(ctx.db);
      batch.update(doc(ctx.db,'teachers',ctx.uid,'classLobbies',folder.id,'students',row.uid),{status:'BLOCKED'});
      const access=await getDoc(doc(ctx.db,'teachers',ctx.uid,'studentAccess',row.uid));
      if(access.exists())batch.update(access.ref,{active:false});
      await batch.commit();
      const linked=preRows.find(x=>x.personalUid===row.uid);
      if(linked&&room)await blockRoomStudent({schoolId:session.schoolId,grade:folder.grade,classNum:folder.classNum,year:folder.year},room,linked.uid);
      showToast(row.name+' 학생을 퇴장시켰습니다. 작성된 원고는 보존됩니다.','success');
    }catch(e:any){setProblem(e.message);}
    finally{setBusy(false);}
  };
  // A newspaper departure only clears the paper assignment. It never blocks
  // classroom membership or deletes the journalist's articles.
  const releasePaper=async(row:RosterRow)=>{
    if(busy||!row.accessActive||!row.accessPaperId)return;
    const assigned=papers.find(p=>p.id===row.accessPaperId);
    if(!window.confirm(row.name+' 학생을 '+(assigned?.title||'현재 신문사')+
      '에서 퇴장시키고 [신문사 입장 전 학생]으로 돌려보낼까요?\n\n'+
      '기존 원고·사진은 삭제되지 않지만, 신문사를 다시 선택하기 전까지 이전 원고를 편집할 수 없습니다.'))return;
    setBusy(true);setProblem('');
    try{
      const ctx=await connect();
      const accessRef=doc(ctx.db,'teachers',ctx.uid,'studentAccess',row.uid);
      const access=await getDoc(accessRef);
      if(!access.exists()||access.data().active!==true||
          access.data().newspaperId!==row.accessPaperId)
        throw Error('학생의 신문사 배정이 이미 변경되었습니다. 명단을 새로고침해 주세요.');
      const editorRef=doc(ctx.db,'teachers',ctx.uid,'editorAssignments',row.accessPaperId);
      const editor=await getDoc(editorRef);
      const lobbyRef=doc(ctx.db,'teachers',ctx.uid,'classLobbies',folder.id,'students',row.uid);
      const lobby=await getDoc(lobbyRef);
      const batch=writeBatch(ctx.db);
      batch.delete(accessRef);
      if(lobby.exists()&&lobby.data().assignedNewspaperId===row.accessPaperId)
        batch.update(lobbyRef,{assignedNewspaperId:null});
      if(editor.exists()&&editor.data().editorUid===row.uid)
        batch.delete(editorRef);
      await batch.commit();
      showToast(row.name+' 학생을 신문사에서 퇴장시켰습니다. 새로운 코드를 입력하면 다른 신문사에 들어갈 수 있습니다.','success');
    }catch(e:any){setProblem('신문사 퇴장 실패: '+(e.message||'다시 시도해 주세요.'));}
    finally{setBusy(false);}
  };
  const synchronizeApprovals=async()=>{
    if(busy)return;
    setBusy(true);setProblem('');
    let synced=0,waiting=0;
    try{
      const ctx=await connect();
      const approved=preRows.filter(row=>row.status==='APPROVED');
      for(const row of approved){
        if(!row.personalUid){waiting++;continue;}
        const ref=doc(ctx.db,'teachers',ctx.uid,'classLobbies',folder.id,'students',row.personalUid);
        const data=await getDoc(ref);
        if(!data.exists()){waiting++;continue;}
        if(data.data().name!==row.name||data.data().schoolId!==session.schoolId){
          waiting++;continue;
        }
        if(data.data().status==='WAITING'){
          await updateDoc(ref,{status:'APPROVED'});
          synced++;
        }
      }
      showToast('승인 연결 '+synced+'명 반영 · 개인 계정 연결 대기 '+waiting+'명','success');
    }catch(e:any){setProblem('승인 상태 동기화 실패: '+(e.message||'다시 시도해 주세요.'));}
    finally{setBusy(false);}
  };
  const allocateOnePerStudent=async()=>{
    const targets=students.filter(x=>x.status==='APPROVED'&&!x.assignedNewspaperId&&!x.accessPaperId);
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
  const presentStudents=students.filter(row=>row.status==='APPROVED');
  const unassigned=presentStudents.filter(row=>!row.accessActive || !row.accessPaperId);
  const grouped=papers.map(paper=>({
    paper,members:presentStudents.filter(row=>row.accessActive&&row.accessPaperId===paper.id)
  }));
  const repeatedWaiting=preRows.filter(row=>row.status==='WAITING'&&
    conflictsWithExistingStudent(preRows,row).some(existing=>existing.status==='APPROVED'));
  const mainRows=preRows.filter(row=>row.status==='WAITING'&&
    !repeatedWaiting.some(duplicate=>duplicate.uid===row.uid));
  const approvalSyncNeeded=preRows.filter(row=>row.status==='APPROVED'&&
    (!row.personalUid||students.some(student=>student.uid===row.personalUid&&student.status==='WAITING')||
      !students.some(student=>student.uid===row.personalUid&&student.status==='APPROVED')));

  const waiting = preRows.filter(row=>row.status==='WAITING');
  const names = preRows.map(row=>row.classNum+':'+row.name);
  const eligibleCount = waiting.filter(row=>names.filter(name=>name===row.classNum+':'+row.name).length===1).length;
  return <section className="wp-workspace wp-teacher rounded-lg border bg-white p-4 space-y-4" aria-label="교사 대기실">
    <span className="wp-role">교사 · 학급 관리</span>
    <h4 className="font-extrabold text-lg text-indigo-950">선생님 대기실 현황 · {folder.label} · {session.name} 선생님</h4>
    <p className="text-sm text-slate-700">학생이 이 선생님의 대기실을 선택하면 아래 명단에 표시됩니다. 학생이 신문사 코드를 입력하면 해당 신문사(모둠)로 자동 이동합니다.</p>
    <p role="status" className={`text-xs font-bold ${registered?'text-emerald-800':'text-amber-800'}`}>{registrationPending?'학급 공간과 학생 입장 연결을 준비하는 중…':registered?'선생님별 대기실 개설 완료 · 학생 입장 가능':localClassReady?'학급 대기실 저장 완료 · 학생용 학교·학급 검색 서버 연결 확인 필요':'학급 준비 상태 확인 필요 · 아래 오류를 점검해 주세요'}</p>
    <dl className="wp-summary" aria-label="학급 현황">
      {[[ '승인 대기', waiting.length ],['연결 확인 중', approvalSyncNeeded.length],['신문사 미배정', unassigned.length],['신문사 입장 완료', presentStudents.length-unassigned.length]].map(([label,count])=><div key={label}><dt>{label}</dt><dd>{count}명</dd></div>)}
    </dl>
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-3" aria-busy={busy}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h5 className="text-base font-extrabold text-amber-950">교사 승인 전 학생</h5>
          <p className="text-xs text-amber-900">학생이 먼저 접속해도 이곳에 등록됩니다. 승인 전에는 신문사 접근이 차단됩니다.</p>
        </div>
        <button type="button" disabled={busy||!registered||!securityReady||eligibleCount===0}
          onClick={()=>void approveAll()}
          className="bg-indigo-900 text-white rounded-lg px-3 py-2 text-sm font-bold disabled:opacity-40">
          중복 제외 일괄 승인 ({eligibleCount}명)
        </button>
      </div>
      {waiting.length>eligibleCount&&<p role="status" className="wp-status wp-warning">이름이 중복된 요청 {waiting.length-eligibleCount}건은 일괄 승인에서 제외됩니다.</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {mainRows.length===0&&<span className="text-sm text-slate-500">일반 승인 대기 학생이 없습니다.</span>}
        {mainRows.map(row=><div key={row.uid} className="flex items-center gap-2 rounded-lg border bg-white px-3 py-2">
          <span className="text-sm font-semibold">{row.name}{room?.scope==='GRADE'?' ('+row.classNum+'반)':''}</span>
          <span className="text-xs text-slate-600">{row.status==='WAITING'?'승인 대기':row.status==='APPROVED'?'승인됨':'차단됨'}</span>
          {row.status==='WAITING'&&preRows.some(other=>other.uid!==row.uid &&
            other.classNum===row.classNum&&other.name.trim()===row.name.trim()&&
            other.status==='APPROVED')&&
            <span role="status" className="text-[11px] font-bold text-amber-800">기존 승인 학생과 이름 중복 · 확인 필요</span>}
          {row.status==='WAITING'&&<button type="button" disabled={busy||!securityReady} onClick={()=>void approveOne(row)}
            className="text-xs text-emerald-800 border border-emerald-200 rounded px-2 py-1">승인</button>}
          {row.status!=='BLOCKED'&&<button type="button" disabled={busy} onClick={()=>void blockPre(row)}
            className="text-xs text-rose-700 border border-rose-200 rounded px-2 py-1">퇴장</button>}
        </div>)}
      </div>
      {approvalSyncNeeded.length>0&&<div className="rounded-lg border border-sky-300 bg-sky-50 px-3 py-3 space-y-2">
        <p className="text-xs font-bold text-sky-950">교사 승인 완료 · 신문사 연결 확인 중 ({approvalSyncNeeded.length}명)</p>
        <p className="text-xs text-sky-800">이 학생은 이미 교사 승인을 받았습니다. 승인 전 학생 명단에 중복 표시하지 않습니다. 개인 신문 제작실 연결이 지연되면 다시 동기화할 수 있습니다.</p>
        <div className="flex flex-wrap items-center gap-2">
          {approvalSyncNeeded.map(row=><span key={row.uid} className="rounded bg-white border px-2 py-1 text-xs">{row.name}</span>)}
          <button type="button" disabled={busy} onClick={()=>void synchronizeApprovals()}
            className="rounded bg-indigo-900 text-white px-3 py-2 text-xs disabled:opacity-40">승인 연결 다시 확인</button>
        </div>
      </div>}
      {repeatedWaiting.length>0&&<div role="alert"
        className="rounded-lg border border-amber-300 bg-white px-3 py-3 space-y-2">
        <p className="font-bold text-xs text-amber-950">동일 이름의 재입장 요청 {repeatedWaiting.length}건 · 기존 승인 학생과 분리 보관</p>
        <p className="text-xs text-amber-900">같은 이름과 모둠 공통 4자리 코드만으로 동일인임을 확인할 수 없습니다. 새 요청은 승인하지 않았고 기존 학생의 원고·권한은 그대로 보존됩니다. 기존 브라우저 인증으로 재입장하거나, 교사가 동일인임을 직접 확인한 뒤 '본인 확인 후 새 계정 승인'을 사용할 수 있습니다. 후자의 경우 이전 기사 및 편집장 권한은 새 계정으로 자동 이전되지 않고 보존됩니다.</p>
        <div className="flex flex-wrap gap-2">
          {repeatedWaiting.map(row=><div key={row.uid} className="flex items-center gap-2">
            <span className="text-xs font-semibold">{row.name}{room?.scope==='GRADE'?' ('+row.classNum+'반)':''}</span>
            <button type="button" disabled={busy||!securityReady} onClick={()=>void replaceDuplicate(row)}
              className="rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-900">
              본인 확인 후 새 계정 승인
            </button>
            <button type="button" disabled={busy} onClick={()=>void blockPre(row)}
              className="rounded border border-rose-300 px-2 py-1 text-xs text-rose-800">중복 입장 요청 차단</button>
          </div>)}
        </div>
      </div>}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" disabled={busy||students.length===0} onClick={()=>void allocateOnePerStudent()} className="bg-emerald-800 text-white rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-40">
        1인 1신문 일괄 생성·자동 배정
      </button>
      <span className="text-xs text-slate-600">입장 {presentStudents.length}명</span>
    </div>
    {problem&&<p role="alert" className="text-xs text-rose-800">{problem}</p>}
    {resetInfo&&<div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3" aria-label="기존 교사 대기실 연결 관리">
      <h5 className="text-sm font-extrabold text-amber-950">이전 대기실 연결 관리</h5>
      <p className="text-xs leading-relaxed text-amber-950">
        이전 Firebase 프로젝트 <strong className="break-all">{resetInfo.projectId}</strong>,
        보관함 <strong className="break-all">{resetInfo.folderId||'정보 없음'}</strong>에
        등록된 대기실 학생 <strong>{resetInfo.students}명</strong>의 기록이 남아 있습니다.
      </p>
      <p className="text-xs text-amber-900 leading-relaxed">
        여기서 삭제하면 <strong>현재 교사 대기실의 학생 연결 기록만</strong> 삭제됩니다.
        다른 교사·다른 학급 및 개인 Firebase의 신문 원고는 삭제되지 않습니다.
        공용 학교·학급의 학생 기본 신원 기록은 별도로 보존됩니다.
      </p>
      <label className="block text-xs font-bold text-amber-950">
        대기실 학생 입장·승인 기록을 영구 삭제하려면 ‘연결 기록 삭제’를 입력하세요.
        <input type="text" value={resetWords} onChange={e=>setResetWords(e.target.value)}
          placeholder="연결 기록 삭제" autoComplete="off" disabled={resetBusy}
          className="block mt-2 w-full max-w-xs rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm"/>
      </label>
      <button type="button" onClick={()=>void resetTestRoom()}
        disabled={resetBusy||resetWords!=='연결 기록 삭제'}
        className="rounded-lg bg-rose-800 text-white font-bold px-4 py-2.5 text-sm disabled:opacity-40">
        {resetBusy?'대기실 연결 기록 정리 중…':'이전 대기실 연결 기록 '+resetInfo.students+'건 삭제 후 다시 연결'}
      </button>
    </div>}
    <div className="space-y-4" aria-live="polite">
      <div className="rounded-xl border-2 border-indigo-200 bg-white p-3 space-y-2">
        <h5 className="font-black text-base text-indigo-950">신문사 입장 전 학생 · {unassigned.length}명</h5>
        <div className="flex flex-wrap gap-2">
          {unassigned.length===0&&<p className="text-sm text-slate-500">신문사에 들어가지 않은 학생이 없습니다.</p>}
          {unassigned.map(row=><div key={row.uid} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2">
            <span className="text-sm font-bold">{row.name}</span>
            {row.status==='BLOCKED'&&<span className="text-xs text-red-700">접속 차단됨</span>}
            {row.status!=='BLOCKED'&&<button type="button" disabled={busy} onClick={()=>void block(row)} className="text-xs text-rose-700 border border-rose-200 rounded px-2 py-1">퇴장</button>}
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
              <span key={row.uid} className="flex items-center gap-2 bg-amber-300 text-stone-950 rounded-lg px-3 py-2 text-sm font-black">
                {row.name}
                <button type="button" disabled={busy} onClick={()=>void releasePaper(row)}
                  title="학생을 신문사에서 나가게 하고 코드 재입력을 허용합니다. 원고는 보존됩니다."
                  className="rounded border border-stone-950 px-2 py-1 text-xs font-bold disabled:opacity-40">
                  신문사 퇴장
                </button>
              </span>
            )}
          </div>
        </div>)}
        {grouped.length===0&&<p className="text-sm text-slate-500">신문사를 만들면 이곳에 큰 입장 코드와 모둠별 학생 명단이 나타납니다.</p>}
      </div>
    </div>
  </section>;
}

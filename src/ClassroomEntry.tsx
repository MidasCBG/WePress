import React,{useEffect,useState} from 'react';
import App from './App';
import ClassroomStudentLobby from './ClassroomStudentLobby';
import {findSchoolClass,type ClassroomRoute} from './lib/classroomDirectory';
import {LIVE_API_BASE,LIVE_API_ENABLED} from './lib/wepressApi';

type School={id:string;name:string;region?:string};
export default function ClassroomEntry(){
  const [mode,setMode]=useState<'start'|'teacher'|'student'>('start');
  const [query,setQuery]=useState('');
  const [school,setSchool]=useState<School|null>(null);
  const [schools,setSchools]=useState<School[]>([]);
  const [grade,setGrade]=useState('');
  const [classNum,setClassNum]=useState('');
  const [name,setName]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [route,setRoute]=useState<ClassroomRoute|null>(null);
  useEffect(()=>{
    if(mode!=='student'||school||query.trim().length<2||!LIVE_API_ENABLED){
      setSchools([]);return;
    }
    const controller=new AbortController();
    const timer=window.setTimeout(()=>{
      void fetch(LIVE_API_BASE+'/api/schools?name='+encodeURIComponent(query.trim()),{
        signal:controller.signal,cache:'no-store'
      }).then(async response=>{
        const data=await response.json();
        if(!response.ok)throw Error(data.error||'학교 검색 실패');
        setSchools(Array.isArray(data.schools)?data.schools.slice(0,30):[]);
      }).catch(e=>{if(!controller.signal.aborted)setError(e.message||'학교 검색 오류');});
    },350);
    return ()=>{controller.abort();window.clearTimeout(timer);};
  },[mode,query,school]);
  const join=async(e:React.FormEvent)=>{
    e.preventDefault();
    if(!school||!grade||!classNum||!name.trim())return;
    setBusy(true);setError('');
    try{setRoute(await findSchoolClass(school.id,Number(grade),Number(classNum)));}
    catch(e:any){setError(e.message||'선생님이 학급을 등록했는지 확인해 주세요.');}
    finally{setBusy(false);}
  };
  if(route)return <ClassroomStudentLobby route={route} name={name.trim()} onExit={()=>setRoute(null)}/>;
  if(mode==='teacher')return <App teacherEntry/>;
  return <main className="min-h-screen bg-stone-100 p-5 flex items-center justify-center">
    <section className="w-full max-w-lg bg-white rounded-2xl shadow border p-6 space-y-4">
      <p className="text-xs text-indigo-700 font-extrabold">WePress · 우리 반 신문</p>
      <h1 className="text-2xl font-black">함께 만드는 신문 제작실</h1>
      <p className="text-sm text-slate-600">학생에게 별도의 초대 링크를 전달할 필요가 없습니다.</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={()=>setMode('student')} className="p-3 bg-indigo-900 text-white rounded-xl font-bold text-sm">학생 입장</button>
        <button type="button" onClick={()=>setMode('teacher')} className="p-3 bg-slate-100 rounded-xl font-bold text-sm">교사 입장</button>
      </div>
      {mode==='start'&&<p className="text-sm text-slate-500">학생은 학교·학년·반과 이름으로 입장합니다.</p>}
      {mode==='student'&&<form onSubmit={join} className="space-y-3">
        {!LIVE_API_ENABLED&&<p role="alert" className="text-sm text-rose-800">학교 검색 서버 연결이 필요합니다.</p>}
        <label className="block text-sm font-bold">학교 검색
          <input value={school?.name||query} onChange={e=>{setSchool(null);setQuery(e.target.value);}}
            placeholder="학교 이름" className="block mt-1 w-full p-3 border rounded-lg"/>
        </label>
        {!school&&<div className="max-h-40 overflow-y-auto space-y-1">
          {schools.map(item=><button type="button" key={item.id} onClick={()=>{setSchool(item);setSchools([]);setError('');}}
            className="block w-full text-left border p-2 rounded-lg text-sm">{item.name} {item.region||''}</button>)}
        </div>}
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-bold">학년
            <select value={grade} onChange={e=>setGrade(e.target.value)} className="block mt-1 p-3 border rounded-lg w-full">
              <option value="">학년 선택</option>{[1,2,3,4,5,6].map(n=><option key={n} value={n}>{n}학년</option>)}
            </select>
          </label>
          <label className="text-sm font-bold">반
            <select value={classNum} onChange={e=>setClassNum(e.target.value)} className="block mt-1 p-3 border rounded-lg w-full">
              <option value="">반 선택</option>{Array.from({length:99},(_,i)=>i+1).map(n=><option key={n} value={n}>{n}반</option>)}
            </select>
          </label>
        </div>
        <label className="block text-sm font-bold">이름
          <input value={name} onChange={e=>setName(e.target.value)} maxLength={40}
            placeholder="학생 이름" className="block mt-1 p-3 border rounded-lg w-full"/>
        </label>
        {error&&<p role="alert" className="text-rose-800 text-sm">{error}</p>}
        <button type="submit" disabled={!school||!grade||!classNum||!name.trim()||busy||!LIVE_API_ENABLED}
          className="w-full p-3 bg-indigo-900 text-white font-bold rounded-xl disabled:opacity-40">
          {busy?'학급 확인 중…':'우리 반 입장'}
        </button>
        <p className="text-xs text-slate-500">모둠 신문은 4자리 코드로 선택하고, 1인 1신문은 교사 배정 후 자동으로 열립니다.</p>
      </form>}
    </section>
  </main>;
}

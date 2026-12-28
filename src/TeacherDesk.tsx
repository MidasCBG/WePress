import React,{useEffect,useRef,useState} from 'react';
import {Bell,BellOff,CheckCircle2,ClipboardList,Users,Newspaper,Archive,Settings,X} from 'lucide-react';

export type DeskTab='setup'|'students'|'news'|'archive';
const tabs=[
  ['setup','수업 준비',ClipboardList],['students','학생 관리',Users],
  ['news','신문 제작',Newspaper],['archive','발간·보관',Archive]
] as const;
export type ClassSummary={id:string;waiting:string[];repeated:string[];members:Record<string,number>;error:boolean;ready:boolean};
export function recommendedTab(count:number,issued:number,closed:boolean,requests:number):DeskTab{
  if(closed)return 'archive';
  if(requests)return 'students';
  if(!count)return 'setup';
  return issued===count?'archive':'news';
}
export function readTab(key:string){
  try{
    const saved=sessionStorage.getItem(key);
    return tabs.find(([id])=>id===saved)?.[0];
  }catch{return undefined;}
}
export function additions(before:string[],now:string[]){
  const known=new Set(before);
  return now.filter(id=>!known.has(id));
}
export function useDeskAlerts(summary:ClassSummary|null,soundKey:string){
  const [sound,setSound]=useState(()=>{try{return localStorage.getItem(soundKey)==='yes';}catch{return false;}});
  const audio=useRef<AudioContext|null>(null);
  const [audioError,setAudioError]=useState(false);
  function tone(){
    const ctx=audio.current;
    if(!ctx||ctx.state!=='running')return;
    const osc=ctx.createOscillator(),gain=ctx.createGain(),t=ctx.currentTime;
    osc.frequency.value=740;
    gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(.07,t+.02);
    gain.gain.exponentialRampToValueAtTime(.0001,t+.32);
    osc.connect(gain).connect(ctx.destination);osc.start();osc.stop(t+.34);
  }
  const enable=async(play:boolean)=>{
    try{
      audio.current??=new AudioContext();
      await audio.current.resume();setAudioError(false);
      if(play)tone();
    }catch{setAudioError(true);}
  };
  useEffect(()=>{
    if(!sound)return;
    const unlock=()=>void enable(false);
    window.addEventListener('pointerdown',unlock,{once:true});
    window.addEventListener('keydown',unlock,{once:true});
    return ()=>{window.removeEventListener('pointerdown',unlock);window.removeEventListener('keydown',unlock);};
  },[sound]);
  useEffect(()=>()=>{void audio.current?.close();},[]);
  const [flash,setFlash]=useState(0);
  const [notice,setNotice]=useState(false);
  const previous=useRef<{id:string;uids:string[]}>({id:'',uids:[]});
  useEffect(()=>{
    const id=summary?.id||'',uids=summary?.waiting||[];
    const fresh=additions(previous.current.id===id?previous.current.uids:[],uids);
    previous.current={id,uids};
    if(!uids.length){setFlash(0);setNotice(false);}
    else if(fresh.length){
      setFlash(n=>n+1);setNotice(true);
      if(sound)tone();
    }
  },[summary]);
  useEffect(()=>{
    if(!flash)return;
    const timer=setTimeout(()=>{setFlash(0);setNotice(false);},5000);
    return ()=>clearTimeout(timer);
  },[flash]);
  const toggle=()=>{
    if(!sound)void enable(true);
    try{localStorage.setItem(soundKey,sound?'no':'yes');}catch{}
    setSound(!sound);
  };
  return {sound,toggle,audioError,flash,notice,dismiss:()=>setNotice(false)};
}

export function TeacherDeskNav({tab,settings,choose,configure,total,issued,summary,alerts,closed,pending=0}:{
  tab:DeskTab;settings:boolean;choose:(id:DeskTab)=>void;configure:()=>void;
  pending?:number;total:number;issued:number;summary:ClassSummary|null;alerts:ReturnType<typeof useDeskAlerts>;closed:boolean;
}){
  const count=summary?.waiting.length||0,repeat=summary?.repeated.length||0;
  const state=repeat?'urgent':count?'pending':'';
  const requestText=[count>repeat?'승인 대기 '+(count-repeat)+'명':'',repeat?'기기 변경·중복 '+repeat+'건':''].filter(Boolean).join(' · ');
  const info={setup:closed?'수업 종료':total?'신문사 '+total+'개':'신문사 만들기',
    students:closed?'입장 종료':requestText||(summary?.error?'연결 확인 필요':summary?.ready?'승인 대기 없음':'대기실 확인 중'),
    news:closed?'수업 종료':pending?'발간 요청 '+pending+'건':total?'진행 중 '+(total-issued)+'개':'기사 검토·편집',
    archive:closed?'지난 신문 보기':'발간 완료 '+issued+'개'};
  return <>
    <nav aria-label="신문 제작실 메뉴" className="wp-desk-nav">
      {tabs.map(([id,label,Icon],i)=>{
        const alert=id==='students'&&!!count;
        return <button key={id} type="button" aria-current={!settings&&tab===id?'page':undefined}
          className={'desk-step '+(alert?state:id==='news'&&pending?'wp-notify':'')} onClick={()=>choose(id)}>
          {alert&&!!alerts.flash&&<span key={alerts.flash} aria-hidden="true" className="desk-pulse"/>}
          <span className="desk-name"><Icon size={18}/>{i+1}. {label}
            {id==='news'&&pending>0?<b className="desk-badge">{pending}</b>:alert?<b className="desk-badge">{count}</b>:id==='setup'&&total>0?<CheckCircle2 size={15}/>:null}
          </span>
          <small>{info[id]}</small>
        </button>;
      })}
      <button type="button" className="desk-step desk-config" aria-current={settings?'page':undefined} onClick={configure}>
        <span className="desk-name"><Settings size={18}/>설정</span><small>학급·연결 관리</small>
      </button>
    </nav>
    <span role="status" className="sr-only">{requestText}</span>
    {alerts.notice&&count>0&&(settings||tab!=='students')&&
      <div className={'desk-notice '+state}>
        <div className="flex items-center gap-2"><Bell size={18}/><strong>학생 입장 요청</strong>
          <button type="button" className="ml-auto p-1" aria-label="알림 닫기" onClick={alerts.dismiss}><X size={18}/></button></div>
        <p className="my-2">{requestText}</p>
        <button type="button" className="desk-primary" onClick={()=>choose('students')}>학생 관리로 이동 →</button>
      </div>}
  </>;
}

export function SoundChoice({alerts}:{alerts:ReturnType<typeof useDeskAlerts>}){
  const Icon=alerts.sound?Bell:BellOff;
  return <div className="flex flex-wrap items-center gap-3 text-xs">
    <button type="button" className="desk-action" onClick={alerts.toggle} aria-pressed={alerts.sound}>
      <Icon size={15}/>승인 알림음 {alerts.sound?'켜짐':'꺼짐'}</button>
    {alerts.audioError&&<span role="status">이 브라우저에서 소리를 재생할 수 없습니다.</span>}
  </div>;
}

import React,{useEffect,useRef} from 'react';
import {CheckCircle2,ShieldCheck,ShieldAlert,X,ArrowRight,Loader2} from 'lucide-react';

type State='needs-check'|'outdated'|'unconfigured'|'custom'|'check-failed'|'checked-on-device';
type Props={
  status:State; version:number; previous:number|null; actual:number|null; project:string;
  visible:boolean; showBanner:boolean; checking:boolean; applying:boolean;
  progress:string; notice:string; open:()=>void; close:()=>void; inspect:()=>void; apply:()=>void;
};

export default function TeacherRulesGuide(p:Props){
  const ref=useRef<HTMLDialogElement>(null);
  const busy=p.checking||p.applying;
  const done=p.status==='checked-on-device';
  const blocked=p.status==='custom';
  const available=p.status==='outdated'||p.status==='unconfigured';
  const older=p.previous&&p.previous<p.version?p.previous:null;
  const step=done?3:available||p.applying?2:1;
  const version='V'+p.version;
  const title=blocked?'직접 설정한 보안 규칙을 확인해 주세요':
    available?'수업용 Firebase 업데이트가 필요해요':
    p.status==='check-failed'?'보안 규칙 확인을 마치지 못했어요':
    older?'보안 규칙 업데이트 · '+version:'수업용 Firebase 규칙을 확인해 주세요';
  useEffect(()=>{
    const dialog=ref.current;
    if(!dialog||!p.visible)return;
    dialog.showModal();
    return ()=>dialog.close();
  },[p.visible]);
  useEffect(()=>{
    ref.current?.querySelector('.wp-rule-body')?.scrollTo(0,0);
  },[p.status,busy]);
  return <>
    {p.showBanner&&!done&&<aside aria-label="수업용 Firebase 업데이트" className="wp-rule-banner" role="status">
      <ShieldAlert size={24} aria-hidden/>
      <div className="min-w-0 flex-1">
        <h2>{title}</h2>
        <p>{blocked?'기존 설정을 보호하기 위해 변경을 중단했어요.':
          (available&&p.actual?'현재 V'+p.actual+' → '+version+' · ':older?'이전 확인 기록 V'+older+' · ':'')+
          '편집장의 실시간 기사 목록과 글자별 서식 저장에는 보안 규칙 '+version+' 버전이 필요해요.'}</p>
      </div>
      <button type="button" className="desk-primary" onClick={p.open}>{blocked?'대처 방법 보기':'업데이트 안내'} <ArrowRight size={16} aria-hidden/></button>
    </aside>}
    {p.visible&&<dialog className="wp-rule-dialog" ref={ref} aria-labelledby="wp-rule-title"
      onCancel={e=>{e.preventDefault();if(!busy)p.close();}}>
      <header>
        <div><span className="flex items-center gap-1 text-xs font-bold text-indigo-800"><ShieldCheck size={17}/> 수업용 Firebase · 보안 규칙 {version}</span>
          <h2 id="wp-rule-title">{done?'수업을 이어 가세요':blocked?'직접 설정한 규칙이 있어요':'수업 설정 업데이트'}</h2>
        </div>
        <button type="button" aria-label="업데이트 안내 닫기" disabled={busy} onClick={p.close}><X size={21}/></button>
      </header>
      <div className="wp-rule-body">
        <ol className="wp-rule-steps" aria-label="업데이트 순서">
          {['실제 규칙 확인','새 규칙 적용','수업 계속'].map((name,i)=>
            <li key={name} aria-current={step===i+1?'step':undefined} data-complete={i+1<step}>
              {i+1<step?'✓':i+1+'.'} {name}
            </li>)}
        </ol>
        <p className="text-xs text-slate-600 break-all">연결된 프로젝트 · {p.project}</p>
        <section className={'wp-rule-message '+(done?'ok':blocked||p.status==='check-failed'?'warn':'')} role="status" aria-live="polite">
          {busy?<><strong className="flex gap-2 items-center"><Loader2 size={17} className="animate-spin"/>{p.checking?'실제 규칙을 확인하고 있어요':p.progress||'규칙을 적용하고 있어요'}</strong>
            <p>Google 창이 뜨면 이 수업을 만든 계정을 선택하고 승인해 주세요. 완료될 때까지 이 창을 열어 두세요.</p></>:
           done?<><strong className="flex items-center gap-2"><CheckCircle2 size={18}/>최신 규칙 {version} 확인이 완료됐습니다.</strong>
             <p>다시 설정할 필요가 없습니다. 편집장은 기사 목록을 확인하고, 저장에 실패했던 학생은 다시 저장하면 됩니다.</p></>:
           blocked?<><strong>기존 규칙을 덮어쓰지 않았습니다.</strong><p>위프레스 기본 규칙과 다르거나 다른 계정의 규칙일 수 있어요. 위 프로젝트와 교사 계정을 확인하고 직접 변경한 경우 관리자와 상의하세요.</p></>:
           available?<><strong>{p.actual?'현재 V'+p.actual+' → '+version+' 적용 필요':'아직 규칙이 설정되지 않았어요.'}</strong>
             <p>아래 버튼을 누르고 같은 Google 계정으로 한 번 더 승인하세요. 기존 프로젝트에 규칙을 적용한 뒤 저장이 되는지 확인합니다.</p></>:
           <><strong>{p.status==='check-failed'?'확인을 다시 진행해 주세요.':p.notice?'연결된 프로젝트를 다시 확인할 수 있어요.':older?'마지막 확인 기록은 V'+older+'입니다.':'최신 규칙의 확인 기록이 없습니다.'}</strong>
             {p.notice&&<p>{p.notice}</p>}<p>아래 버튼을 눌러 수업을 만든 Google 계정을 선택하고 승인하세요. 먼저 현재 규칙만 읽습니다. 자동으로 바꾸지 않아요.</p></>}
        </section>
        {!done&&<p>보안 규칙은 누가 기사를 읽고 고칠 수 있는지 정합니다. 앱이 업데이트돼도 교사 개인 Firebase의 규칙은 따로 적용해야 합니다.</p>}
        <dl>
          <dt>작성한 기사와 신문은 어떻게 되나요?</dt>
          <dd>저장된 기사·사진·설문·편집 지면과 구글 드라이브 백업은 그대로 남습니다. 새 Firebase나 신문사를 만들지 마세요.</dd>
          <dt>이미 입장한 학생은요?</dt>
          <dd>신문사 배정과 승인, 편집장 권한은 유지됩니다. 학생을 내보내거나 다시 승인할 필요가 없어요.</dd>
          {!done&&<><dt>수업 중이라면</dt><dd>기자는 [임시 저장]을 누르고, 편집장은 ‘이 기기에 임시 저장됨’을 확인하세요. 저장에 실패했다면 새로고침하지 말고 작업 창을 열어 두세요.</dd></>}
          <dt>적용 후에도 오류가 보이면</dt>
          <dd>약 1분 뒤 기사 목록 오류가 뜬 편집장은 [제출 기사 다시 연결]을 누르세요. 저장이나 제출에 실패한 경우 해당 버튼을 다시 누르세요. 열려 있는 화면은 반영에 최대 10분이 걸릴 수 있어요.</dd>
        </dl>
      </div>
      <footer>
        {!done&&<button type="button" className="desk-action" disabled={busy} onClick={p.close}>나중에</button>}
        <button type="button" className="desk-primary" disabled={busy} onClick={done?p.close:available?p.apply:p.inspect}>
          {busy?'진행 중…':done?'제작실로 돌아가기':available?version+' 보안 규칙 적용':blocked||p.status==='check-failed'?'실제 규칙 다시 확인':'실제 규칙 확인'}
        </button>
      </footer>
    </dialog>}
  </>;
}

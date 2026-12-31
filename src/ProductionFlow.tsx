import React from 'react';
import {FolderOpen} from 'lucide-react';
import {PRODUCTION_FLOW,FOLDER_RULE} from './lib/userGuideContent';

export function ProductionFlow({landing=false}:{landing?:boolean}){
  return <section className={'wp-process'+(landing?' wp-process-dark':'')} aria-label="신문 제작 흐름">
    <h2>신문 제작 흐름</h2>
    <ol>
      {PRODUCTION_FLOW.map(({role,title,detail},i)=>
        <li key={title}>
          <span className="wp-stage-num" aria-hidden="true">{i+1}</span>
          <div><span className="wp-stage-role">{role}</span><strong>{title}</strong>
            <p>{detail}</p></div>
        </li>)}
    </ol>
  </section>;
}

export function FolderNotice({current}:{current?:string}){
  return <aside className="wp-folder-note" aria-label="학급 보관함 사용 안내">
    <FolderOpen size={23} aria-hidden="true"/>
    <div>
      <strong>{FOLDER_RULE}</strong>
      <p>{current?<><b>{current}</b> 보관함을 사용 중입니다. 다음 호도 여기에서 <b>신문사만 추가</b>하세요.</>:
        <>같은 반에서 다음 호를 만들 때는 <b>수업 준비 → 신문사 추가</b>를 이용하세요. 학년도나 학급이 달라질 때만 새 보관함이 필요합니다.</>}</p>
    </div>
  </aside>;
}

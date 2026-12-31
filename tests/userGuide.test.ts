import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  PRODUCTION_FLOW,FOLDER_RULE,USER_GUIDE_SECTIONS,QUICK_START,GUIDE_FLOW_STEPS,GUIDE_TROUBLESHOOTING,
  renderUserGuideHtml
} from '../src/lib/userGuideContent';

const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
test('guide: first-time teacher sees the exact nontechnical setup location',()=>{
  assert.match(QUICK_START.teacher,/교사로 시작/);
  assert.match(QUICK_START.teacher,/수업 준비/);
  assert.match(USER_GUIDE_SECTIONS[4].steps[0].description,/Firebase 설정 시작하기/);
  assert.match(USER_GUIDE_SECTIONS[4].steps[0].description,/Firebase 설정 열기/);
  assert.match(USER_GUIDE_SECTIONS[4].steps[3].description,/보안 규칙·저장 확인/);
  assert.match(USER_GUIDE_SECTIONS[4].steps[3].description,/학생 승인 보안 규칙 업데이트·점검/);
  assert.match(USER_GUIDE_SECTIONS[4].steps[4].description,/학급.*신문사/);
});
test('guide: student flow and reentry rules are comprehensible',()=>{
  assert.match(QUICK_START.student,/교사 승인/);
  assert.match(QUICK_START.student,/4자리 코드/);
  assert.match(USER_GUIDE_SECTIONS[0].steps[3].description,/최대 7일/);
  assert.match(USER_GUIDE_SECTIONS[0].steps[3].description,/다시 입력하지 않고 진행 중인 신문/);
  assert.match(USER_GUIDE_SECTIONS[0].steps[3].description,/기기 변경.*30일.*발간/);
  assert.match(JSON.stringify(USER_GUIDE_SECTIONS),/제출된 기사는 기간이 지나도 남습니다/);
  assert.match(USER_GUIDE_SECTIONS[0].note||'',/브라우저 프로필/);
});
test('guide: phase 3/4 functionality, backup, monitoring and safety are covered',()=>{
  const all=USER_GUIDE_SECTIONS.map(section=>section.steps.map(step=>step.description).join(' ')+' '+section.note).join(' ');
  for(const term of ['구절','글꼴','PDF','구글 드라이브','JSON','미저장','복원',
    'Firebase 사용량','선생님','교사 개인 Firebase','학급 연결 시스템']){
    assert.ok(all.includes(term),'Missing current feature: '+term);
  }
  assert.match(all,/구글 드라이브 백업은 선택 사항/);
  assert.equal(USER_GUIDE_SECTIONS.length,5);
  assert.equal(Object.keys(GUIDE_FLOW_STEPS).length,5);
  assert.equal(GUIDE_TROUBLESHOOTING.length,3);
});
test('guide: teacher learns when a personal rules update is needed',()=>{
  const text=USER_GUIDE_SECTIONS.flatMap(section=>section.steps.map(step=>step.description)).join(' ');
  assert.match(text,/실제 규칙 확인/);
  assert.match(text,/보안 규칙 업데이트/);
  assert.match(text,/기존 자료|신문 원고 삭제/);
});
test('guide: classroom management, quota and safe deletion match v1.4.4 UI',()=>{
  const all=USER_GUIDE_SECTIONS.flatMap(section=>section.steps.map(step=>step.description)).join(' ');
  for(const term of ['운영할 신문사 총수','신문사 추가','자료·연결 확인','학생 입장·승인 기록',
    '비어 있으면 삭제','Firebase 사용량 및 잔여 한도','사용량 및 결제','프로젝트 할당량',
    '저장 공간 준비 및 연결 확인','학생 승인 보안 규칙 업데이트·점검']){
    assert.ok(all.includes(term),'Guide missing deployed action or concept: '+term);
  }
  const fixes=GUIDE_TROUBLESHOOTING.map(item=>item.description).join(' ');
  assert.match(fixes,/이전 학생 입장 기록 삭제/);
  assert.match(fixes,/확인 팝업/);
  assert.match(fixes,/신문 원고·편집본/);
  assert.doesNotMatch(all+fixes,/테스트 대기실|결제 계정 등록 필수|반드시 유료/);
});
test('guide: no obsolete V5 notices, demo service, or developer-only entry barrier',()=>{
  const help=app.slice(app.indexOf('function UserGuideModal'));
  assert.doesNotMatch(help,/V5 보안 규칙|승인 보호 확인|Cloudflare D1|기능 상태를 명확하게 알리는 공통 안내/);
  assert.match(help,/처음 사용하나요\? 이렇게 시작하면 됩니다\./);
  assert.match(help,/설정 위치와 순서 자세히 보기/);
  assert.match(help,/setSelectedPart\('PART5'\)/);
  assert.match(help,/GUIDE_TROUBLESHOOTING\.map/);
  assert.match(help,/role="dialog" aria-modal="true"/);
});
test('guide: in-app and HTML download use one set of five sections',()=>{
  const help=app.slice(app.indexOf('function UserGuideModal'));
  assert.equal((help.match(/summary: <GuideSummary section=/g)||[]).length,5);
  assert.equal((help.match(/visual: <GuideFlow steps=/g)||[]).length,5);
  assert.match(help,/const htmlContent = renderUserGuideHtml\(APP_VERSION\)/);
  const html=renderUserGuideHtml('v1.4.4');
  for(const section of USER_GUIDE_SECTIONS){
    assert.match(html,new RegExp(section.title.replace(/[.*+?^$\{\}()|[\]\\]/g,'\\$&')));
    for(const step of section.steps)
      assert.ok(html.includes(step.label),'Downloaded HTML missing '+step.label);
  }
  assert.match(html,/v1\.4\.4/);
  assert.doesNotMatch(html,/\bV5\b/);
  assert.match(html,/학교·학년·반·번호·이름 입력/);
});
test('guide: downloadable HTML escapes input values and supports offline access',()=>{
  const html=renderUserGuideHtml('v<test>&"');
  assert.ok(html.includes('v&lt;test&gt;&amp;&quot;'));
  assert.ok(!html.includes('<script src='));
  assert.match(html,/<meta charset="utf-8"/);
  assert.match(html,/@media print/);
});

test('guide: new-window action preserves current workspace and uses bookmarkable guide URL',()=>{
  assert.match(app,/aria-label="사용법을 새 창에서 열기"/);
  assert.match(app,/<ExternalLink className=/);
  assert.match(app,/url\.searchParams\.set\('guide','1'\)/);
  assert.match(app,/new URL\(window\.location\.pathname,window\.location\.origin\)/);
  assert.match(app,/window\.open\(url\.toString\(\),'_blank','noopener,noreferrer,width=980,height=800'\)/);
  const main=readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8');
  assert.match(main,/new URLSearchParams\(window\.location\.search\)\.get\('guide'\)==='1'/);
  assert.match(main,/<GuideStandalone\/>/);
  const standalone=readFileSync(new URL('../src/GuideStandalone.tsx',import.meta.url),'utf8');
  assert.match(standalone,/USER_GUIDE_SECTIONS\.map/);
  assert.match(standalone,/QUICK_START\.teacher/);
  assert.match(standalone,/QUICK_START\.student/);
  assert.match(standalone,/renderUserGuideHtml\(APP_VERSION\)/);
  assert.match(standalone,/window\.print\(\)/);
  assert.doesNotMatch(standalone,/connectTeacherFirestore|signInAnonymously|localStorage\.getItem/);
});

test('guide: production starts with choosing a reporter as editor and matches the offline guide',()=>{
  assert.deepEqual(PRODUCTION_FLOW.map(item=>item.role),['모둠','기자','편집장','편집장','교사','교사','교사']);
  assert.match(PRODUCTION_FLOW[0].detail,/쓰기 전에.*편집장/);
  assert.match(PRODUCTION_FLOW[1].detail,/편집장도 기자.*제출/);
  assert.match(USER_GUIDE_SECTIONS[2].steps[0].description,/제출한 뒤.*내가 편집장 맡기/);
  assert.doesNotMatch(JSON.stringify(PRODUCTION_FLOW),/Firebase|로그인|수업 준비/);
  const html=renderUserGuideHtml('v1.13.1');
  const flow=html.slice(html.indexOf('신문 제작 흐름'),html.indexOf('</ol>'));
  for(const {title,detail} of PRODUCTION_FLOW){
    assert.ok(flow.includes(title)&&flow.includes(detail),title);
  }
  assert.ok(html.includes(FOLDER_RULE));
  for(const text of ['신문사 추가','어울림','자리 차지','흰색','수정 요청 · 학생 편집 다시 열기',
    '지면 잘림 검사','발간 확정','첫 면 미리 보기','프린터 선택','내 컴퓨터에 저장','구글 드라이브에 저장']){
    assert.ok(html.includes(text),text);
  }
});

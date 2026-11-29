/**
 * User-facing WePress help for the v1.4.x classroom workflow.
 * The in-app help and its offline HTML download use the SAME source.
 * Keep first-time instructions free of developer-only terms.
 */
export type UserGuideStep={label:string;description:string};
export type UserGuideSection={
  id:'PART1'|'PART2'|'PART3'|'PART4'|'PART5';
  title:string;intro:string;steps:UserGuideStep[];note?:string;
};

export const USER_GUIDE_SECTIONS:readonly UserGuideSection[]=[
  {
    id:'PART1',title:'시작하기 · 교사와 학생 입장',
    intro:'선생님은 처음 한 번 저장 공간을 준비하고, 학생은 선생님의 승인을 받아 신문사에 들어갑니다.',
    steps:[
      {label:'선생님 로그인',description:'첫 화면에서 학교를 찾고 [교사로 시작]을 선택한 뒤 Google 계정으로 로그인합니다. 학년도·담당 학급을 선택하면 교사 신문 제작실이 열립니다.'},
      {label:'학급과 신문사 준비',description:'교사 화면의 [내 저장 공간]에서 개인 저장 공간을 준비한 후 학급 보관함과 신문사를 만들고, 신문사별 숫자 4자리 코드를 확인합니다.'},
      {label:'학생 입장',description:'학생은 [학생으로 시작]을 선택하여 학교·학년·반·이름을 입력합니다. 선생님을 선택하고 승인받으면 신문사 4자리 코드를 입력합니다.'},
      {label:'다시 들어오기',description:'같은 브라우저에서 학급 입장 정보가 최대 7일 동안 복원될 수 있습니다. 신문사에는 들어갈 때마다 코드를 다시 입력합니다.'}
    ],
    note:'한 브라우저의 여러 탭은 학생 로그인 정보를 공유할 수 있습니다. 여러 학생을 테스트할 때는 브라우저 프로필을 각각 따로 사용하세요.'
  },
  {
    id:'PART2',title:'기사 작성 · 사진과 설문',
    intro:'학생은 자신의 기사만 작성하고 제출하며, 설문 결과와 사진을 기사에 활용할 수 있습니다.',
    steps:[
      {label:'내 기사 쓰기',description:'신문사에 들어가 제목과 본문을 쓰고 필요한 사진을 첨부합니다. 저장 상태를 확인한 뒤 기사를 제출합니다.'},
      {label:'수정 요청 확인',description:'선생님이 수정을 요청하면 안내된 내용을 확인하고 원고를 고친 후 다시 제출합니다.'},
      {label:'설문 참여·결과 활용',description:'신문사에 준비된 설문에 응답할 수 있습니다. 선생님은 설문을 관리하고 응답 수·비율을 확인하며 결과를 신문에 활용할 수 있습니다.'},
      {label:'연결이 끊겼을 때',description:'인터넷이 불안정하면 기기 임시 저장 안내를 확인하세요. 다시 연결된 뒤에는 서버에 저장되었는지 확인해야 합니다.'}
    ],
    note:'다른 학생의 원고나 설문 개별 응답은 내 계정에서 임의로 수정하거나 확인할 수 없습니다.'
  },
  {
    id:'PART3',title:'편집장 · 신문 지면 꾸미기',
    intro:'기사를 제출한 모둠원 중 편집장을 정해 지면을 배치하고 꾸밉니다.',
    steps:[
      {label:'편집장 정하기',description:'모둠에서 정한 학생이 기사를 제출한 뒤 [내가 편집장 맡기]로 편집을 시작합니다. 다른 모둠원에게 편집장 역할을 넘길 수도 있습니다.'},
      {label:'지면 꾸미기',description:'기사 위치·크기를 조절하고 신문 제목, 글자 서식, 이미지와 설문 결과의 위치·순서를 꾸밉니다. 1~3면을 편집할 수 있습니다.'},
      {label:'일부 문장 꾸미기',description:'기사 일부 구절만 굵게·기울임·밑줄로 강조하거나 글꼴과 글자 크기를 다르게 설정할 수 있습니다.'},
      {label:'저장하고 친구에게 보여주기',description:'편집장이 [저장 및 공유]를 누르면 그때까지의 지면이 친구들에게 보입니다. 편집 중 변경은 자동으로 모두에게 공유되지 않습니다.'},
      {label:'미저장 작업 복원',description:'새로고침 후 기기에 남은 작업본이 보이면 서버의 최신 버전을 확인한 다음 직접 복원합니다. 저장된 신문을 자동으로 덮어쓰지 않습니다.'}
    ],
    note:'선생님은 편집장이 공유한 지면을 확인하고 공식 신문 지면에 반영할 수 있습니다.'
  },
  {
    id:'PART4',title:'교사 검토 · 발간 · 출력',
    intro:'선생님이 원고와 지면을 최종 확인한 뒤 발간하고 파일로 보관합니다.',
    steps:[
      {label:'원고 검토',description:'교사 화면 [원고 검토·발간]에서 학생 원고를 읽고 직접 교정하거나 수정 요청을 보냅니다. 필요하면 원본을 바꾸지 않고 교사 편집용 기사 복제본을 만들 수 있습니다.'},
      {label:'지면 확인',description:'교사는 편집장이 공유한 배치를 검토하고 공식 지면을 수정·저장합니다. 미저장 지면이 남았을 때는 복원 안내를 확인할 수 있습니다.'},
      {label:'최종 발간',description:'기사와 지면에 문제가 없는지 확인한 후 최종 발간합니다. 발간된 원고를 복제본 정리나 작업본 복원으로 덮어쓰지 않습니다.'},
      {label:'인쇄·파일 저장',description:'A4·A3 지면 인쇄, 여러 면을 하나의 PDF로 저장, JPG·PNG 저장 등을 이용할 수 있습니다. 출력 전 글자·사진 잘림 안내를 확인합니다.'},
      {label:'Google Drive 보관 (선택)',description:'필요할 때만 개인 Google Drive를 연결해 발간본 PNG와 다시 편집할 수 있는 JSON을 보관합니다. PDF는 컴퓨터에 저장할 수 있습니다.'}
    ],
    note:'신문사에서 퇴장하거나 편집장을 바꾸더라도 학생이 이미 작성한 원고를 자동으로 삭제하지 않습니다.'
  },
  {
    id:'PART5',title:'처음 한 번 · 선생님 저장 공간 설정',
    intro:'기사와 신문을 선생님의 저장 공간에 보관하기 위한 첫 준비입니다. 교사 화면에서 순서대로 진행하면 됩니다.',
    steps:[
      {label:'설정 화면 열기',description:'학교 선택 → [교사로 시작] → Google 로그인 → 교사 신문 제작실의 [내 저장 공간] → [개인 Firebase 설정 시작]을 누르세요. 이미 연결했다면 [개인 Firebase 설정 열기]를 누릅니다.'},
      {label:'먼저 읽어보기',description:'저장 구조 안내를 읽고 [확인하고 설정 시작하기]를 누릅니다. Firebase는 기사와 신문 작업을 저장하는 필수 공간입니다.'},
      {label:'내 저장 공간 연결',description:'안내에 따라 선생님 Google 계정으로 Firebase 프로젝트를 연결합니다. 학년도가 바뀔 때마다 프로젝트를 새로 만들 필요는 없습니다.'},
      {label:'로그인·저장 상태 확인',description:'안내에 따라 Google 로그인과 학생 로그인 기능을 준비하고 [Google·익명 로그인 설정 확인]을 누릅니다. 이어 [보안 규칙·저장 확인]에서 [학생 승인 보안 규칙 업데이트·점검]을 누릅니다.'},
      {label:'학급과 신문사 만들기',description:'설정이 완료되면 학년도·학급 보관함을 준비하고 필요한 수만큼 신문사를 만듭니다. 각 신문사에 표시된 4자리 코드를 학생들에게 안내합니다.'},
      {label:'용량 확인·백업',description:'교사 화면의 [Firebase 사용량]에서 저장량과 일일 사용량을 확인할 수 있습니다. Google Drive 백업은 선택 사항이고, 오래된 자료 삭제는 백업을 확인한 후 Firebase 관리 화면에서 직접 합니다.'}
    ],
    note:'학생 기사와 편집 데이터는 교사 개인 Firebase에 저장합니다. 학교·학급 연결과 승인 대기에 필요한 기본 정보는 별도의 학급 연결 시스템에서 처리합니다.'
  }
] as const;

/** Short, readable diagrams instead of tiny static captions that become outdated. */
export const GUIDE_FLOW_STEPS={
  PART1:['학교·역할 선택','교사는 준비 / 학생은 대기','승인 후 4자리 코드'],
  PART2:['기사 쓰기·사진 첨부','저장하고 제출','검토·설문 결과 활용'],
  PART3:['편집장 정하기','기사·지면 꾸미기','저장 및 공유'],
  PART4:['교사 원고 검토','최종 발간','PDF 저장·Drive 백업'],
  PART5:['내 저장 공간 열기','안내대로 첫 설정','학급·신문사 만들기']
} as const;

export const QUICK_START={
  teacher:'학교 찾기 → 교사로 시작·Google 로그인 → 교사 화면 [내 저장 공간]에서 설정',
  student:'학교·학년·반·이름 입력 → 선생님 선택 → 교사 승인 → 신문사 4자리 코드'
} as const;

export const GUIDE_TROUBLESHOOTING=[
  {label:'선생님 · 처음 설정하거나 저장이 안 될 때',
   description:'교사 화면 [내 저장 공간] → [개인 Firebase 설정 시작/열기] → [보안 규칙·저장 확인]에서 [학생 승인 보안 규칙 업데이트·점검]을 실행하세요. 이미 설정했다면 저장 상태와 Google 로그인 설정을 다시 확인하세요.'},
  {label:'학생 · 승인 후에도 들어가지 못할 때',
   description:'선생님께 대기실의 승인 여부를 확인하고 해당 신문사의 4자리 코드를 다시 알려 달라고 해 주세요. 인터넷 연결도 확인해 주세요.'},
  {label:'다른 기기에서 다시 들어갈 때',
   description:'학생 이름이 같아도 이전 기기의 계정으로 자동 연결되는 것은 아닙니다. 선생님께 본인 확인 후 입장을 요청하세요. 공용 컴퓨터에서는 다른 학생과 같은 브라우저 프로필을 동시에 사용하지 마세요.'}
] as const;

function escapeHtml(value:string):string{
  return value.replace(/[&<>"']/g,char=>({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  })[char]||char);
}
/** Offline help download; generated from the exact same guide text as the in-app modal. */
export function renderUserGuideHtml(version:string):string{
  const safeVersion=escapeHtml(version);
  const sections=USER_GUIDE_SECTIONS.map(section=>`
  <section class="card">
    <p class="eyebrow">${escapeHtml(section.title)}</p>
    <p>${escapeHtml(section.intro)}</p>
    <ol>${section.steps.map(step=>`<li><strong>${escapeHtml(step.label)}</strong> — ${escapeHtml(step.description)}</li>`).join('')}</ol>
    ${section.note?`<p class="note">${escapeHtml(section.note)}</p>`:''}
  </section>`).join('\n');
  const fixes=GUIDE_TROUBLESHOOTING.map(item=>`<li><strong>${escapeHtml(item.label)}</strong> — ${escapeHtml(item.description)}</li>`).join('');
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>WePress 위프레스 사용법 ${safeVersion}</title>
<style>
  body{font-family:'Malgun Gothic','Apple SD Gothic Neo',sans-serif;background:#f8fafc;color:#1e293b;line-height:1.7;max-width:900px;margin:0 auto;padding:24px}
  header{background:#1c1917;color:#fff;border-radius:16px;padding:25px;margin-bottom:18px}
  header h1{font-size:25px;margin:0 0 8px}header p{margin:0;color:#e7e5e4}
  .quick{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;margin:16px 0}
  .quick>div,.card{background:white;border:1px solid #cbd5e1;border-radius:14px;padding:18px;margin-bottom:12px}
  .quick h2{font-size:16px;margin:0 0 7px;color:#3730a3}.quick p{margin:0}
  .eyebrow{font-weight:800;font-size:18px;color:#312e81;margin:0 0 8px}
  ol,ul{padding-left:22px}li{margin:8px 0}.note{background:#f1f5f9;border-radius:9px;padding:10px 12px;font-size:13px}
  .footer{font-size:12px;color:#64748b;text-align:center;margin:25px 0}
  @media print{body{background:white;padding:0}.card,.quick>div{break-inside:avoid}}
</style>
</head>
<body>
  <header><h1>WePress(위프레스) 쉬운 사용법</h1><p>선생님과 학생을 위한 안내 · ${safeVersion}</p></header>
  <div class="quick">
    <div><h2>선생님은 이렇게 시작하세요</h2><p>${escapeHtml(QUICK_START.teacher)}</p></div>
    <div><h2>학생은 이렇게 들어오세요</h2><p>${escapeHtml(QUICK_START.student)}</p></div>
  </div>
  ${sections}
  <section class="card"><p class="eyebrow">접속이나 저장이 잘 안 된다면</p><ul>${fixes}</ul></section>
  <p class="footer">WePress · ${safeVersion} · 이 설명서는 인터넷 없이 열람할 수 있습니다.</p>
</body>
</html>`;
}

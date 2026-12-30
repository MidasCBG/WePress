/**
 * User-facing WePress help for the v1.8.x classroom workflow.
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
    intro:'선생님은 수업용 Firebase와 신문사를 준비합니다. 학생은 학교·학급을 찾고 선생님 승인을 받은 뒤 신문사에 입장합니다.',
    steps:[
      {label:'선생님 로그인',description:'첫 화면에서 [교사로 시작]을 누르고 Google 계정으로 로그인합니다. 학교·학년도·담당 학급을 선택하면 교사 신문 제작실이 열립니다. 상단에서 [수업 준비] → [학생 관리] → [신문 제작] → [발간·보관] 순서로 진행하며, 필요한 탭으로 바로 이동할 수 있습니다.'},
      {label:'학급과 신문사 준비',description:'교사 화면 [수업 준비]에서 수업용 Firebase 설정을 완료한 뒤 [우리 반 신문사(모둠)]에서 학급을 선택합니다. 처음에는 [운영할 신문사 총수]를 입력하고 Enter 또는 [신문사 만들기]를 누르세요. 이후에는 [추가할 신문사 수]를 입력한 뒤 [신문사 추가]를 누릅니다. 기존 신문사는 유지되며 변경 후 총수를 확인할 수 있습니다. 각 신문사의 4자리 코드를 학생에게 안내합니다. 신문사는 번호순으로 표시됩니다. 모둠이 너무 많으면 [수업 준비]에서 해당 신문사의 [삭제]를 누르세요. 그 모둠 학생만 새 코드를 입력하면 됩니다. 학급 승인과 다른 모둠 번호는 유지되고, 저장한 원고와 사진은 [발간·보관]에서 볼 수 있습니다.'},
      {label:'학생 입장',description:'학생은 [학생으로 시작]에서 학교·학년·반·번호·이름을 입력하고 선생님을 선택합니다. 새 요청은 [학생 관리]의 숫자와 색으로 알려 줍니다. 주황색은 승인 대기, 빨간색은 기기 변경·중복 확인입니다. 소리는 [승인 알림음]을 켜야 들립니다. 교사 화면의 [학생 관리]에서 승인을 받으면 신문사 4자리 코드를 입력해 입장합니다. 학생 입장·승인 기록과 신문 원고를 저장하는 학급 자료 보관함은 서로 다른 공간입니다.'},
      {label:'다시 들어오기',description:'같은 브라우저에서 학급 입장 정보가 최대 7일 동안 복원될 수 있습니다. 같은 학생으로 확인되면 코드를 다시 입력하지 않고 진행 중인 신문을 엽니다. 다른 기기에서는 선생님이 명단에서 번호와 이름을 확인한 후 [본인 확인 후 기기 변경]을 누릅니다. 모둠 입장 기간은 첫 배정부터 30일입니다. 발간이 끝나면 새 모둠 코드를 입력하세요.'}
    ],
    note:'한 브라우저의 여러 탭은 학생 로그인 정보를 공유할 수 있습니다. 여러 학생을 테스트할 때는 브라우저 프로필을 각각 따로 사용하세요.'
  },
  {
    id:'PART2',title:'기사 작성 · 사진과 설문',
    intro:'학생은 자신의 기사만 작성하고 제출하며, 설문 결과와 사진을 기사에 활용할 수 있습니다.',
    steps:[
      {label:'내 기사 쓰기',description:'신문사에 들어가 제목·부제목·본문을 작성합니다. 표제·부제·본문을 각각 선택하세요. 글자를 드래그하면 해당 글자만 굵게·기울임·밑줄·팔레트 색으로 꾸밀 수 있습니다. 각 영역에서 글자 크기·색·글꼴·왼쪽/가운데/오른쪽/양쪽 정렬을 선택할 수 있습니다. 넓은 기사 작성면에서 글을 직접 입력하고, 문단을 선택한 뒤 위쪽 [사진·그래프 관리]에서 사진을 첨부하세요. 사진이나 그래프의 오른쪽 아래 보라색 점을 바로 끌거나, 사진을 눌러 네 모서리와 네 변의 손잡이를 사용하세요. 손잡이를 끌면 비율을 유지하며 크기가 바뀝니다. 사진·그래프 안쪽을 원하는 줄로 끌어 보라색 미리보기가 보일 때 놓으세요. [어울림]은 그림을 왼쪽이나 오른쪽에 붙이고 빈 쪽에 글을 채웁니다. [자리 차지]는 양옆을 비우고 위아래에만 글을 놓습니다. 이동을 취소할 때는 Esc를 누르세요. 스크롤해도 글 서식 도구는 화면에 남습니다. 본문은 띄어쓰기와 줄바꿈을 포함해 한글 기준 최대 10만 자입니다. 기사마다 사진 2장과 설문 그래프 2개까지 넣을 수 있습니다. 사진은 줄인 JPEG로 공유됩니다. 첨부 저장이 끝난 후 [기사 제출]을 누르세요. 작업본 다운로드에는 글과 서식만 들어갑니다.'},
      {label:'수정 요청 확인',description:'선생님이 돌려보낸 원고는 고친 뒤 다시 제출하세요. 편집장이 수정을 요청하면 [편집장에게 수정 허가 요청]을 누르세요. 승인을 받으면 기사 작성 화면에서 고치고 [기사 다시 제출]을 누릅니다.'},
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
      {label:'지면 꾸미기',description:'제출 기사 목록에서 [원문 전체 보기]를 누르면 지면 칸에 가려진 부분까지 사진·그래프와 함께 읽을 수 있습니다. 긴 기사도 마지막 구절까지 부분 서식을 적용할 수 있습니다. 기사를 칸에 넣으면 인쇄 크기로 확인합니다. 녹색 테두리(인쇄 안전)는 내용이 모두 들어간다는 뜻입니다. 빨간 테두리(넘침)는 칸을 넓히거나 글자와 사진·그래프를 줄여야 한다는 뜻입니다. 지면의 사진·그래프 오른쪽 아래 보라색 점을 바로 끌어 보세요. 사진을 누르면 테두리의 손잡이 8개 중 하나를 끌어 크기를 조절할 수 있습니다. 그림 안쪽을 같은 기사 안에서 원하는 줄로 끌어 놓습니다. [어울림]은 놓은 쪽에 그림을 붙이고 반대쪽에 글을, [자리 차지]는 위아래에만 글을 배치합니다. 글을 선택하면 인쇄 크기와 줄 간격을 바꿀 수 있습니다. 그래도 넘치면 기자에게 분량 조정을 요청하세요. 확인 중이거나 이미지 오류가 있으면 안전 판정이 끝나지 않은 상태입니다. 편집장은 [편집 시작하기]로 교사와 같은 신문 지면 편집 화면을 엽니다. 기사 위치·크기를 조절하고 신문 제목 아래의 가로 구분선을 위아래로 끌어 제목 영역 높이(15~40%)를 바꿀 수 있습니다. 화면의 변경은 [저장 및 공유]를 눌러야 다른 친구들에게 반영됩니다. 헤드 오른쪽은 이미지와 글 중 하나를 선택하고 점선을 끌어 너비를 조절하세요. 지면에서 제목·부제목·본문을 눌러 바로 고칠 수 있습니다. 기자의 원문은 그대로 남고 [기자 원문으로 복원]으로 교정을 되돌릴 수 있습니다. 기자가 다시 써야 할 때는 [수정 요청]을 누르세요.'},
      {label:'일부 문장 꾸미기',description:'기사 일부 구절만 굵게·기울임·밑줄로 강조하거나 글꼴과 글자 크기를 다르게 설정할 수 있습니다.'},
      {label:'저장하고 친구에게 보여주기',description:'편집장이 [저장 및 공유]를 누르면 그때까지의 지면이 친구들에게 보입니다. 편집 중인 지면은 이 브라우저에 최대 7일간 자동 보관됩니다. 수시로 누를 필요 없이 친구에게 보여 주거나 다른 기기로 옮기기 전, 발간 요청 전에 공유하세요. 늦게 제출한 기사도 바로 나타납니다. [기자 관리 · 수정 허가]에서 내 기사를 다시 열거나 기자의 요청을 처리하세요. 마지막 공유 후 [선생님께 발간 요청]을 누르면 기사 제출과 학생 편집이 잠깁니다.'},
      {label:'미저장 작업 복원',description:'편집장의 미저장 지면은 마지막 임시 저장부터 같은 브라우저에서 최대 7일 동안 복원할 수 있습니다. [저장 및 공유]한 지면과 제출된 기사는 기간이 지나도 남습니다. 기기에 남은 작업본이 보이면 서버의 최신 버전을 확인한 다음 직접 복원합니다. 저장된 신문을 자동으로 덮어쓰지 않습니다.'}
    ],
    note:'선생님은 편집장이 공유한 지면을 확인하고 공식 신문 지면에 반영할 수 있습니다.'
  },
  {
    id:'PART4',title:'교사 검토 · 발간 · 출력',
    intro:'선생님이 원고와 지면을 최종 확인한 뒤 발간하고 파일로 보관합니다. 학급별 자료는 별도로 확인·정리할 수 있습니다.',
    steps:[
      {label:'원고 검토',description:'[신문 제작] → [원고 검토·발간] → [기사 검토]에서 학생 원고를 읽고 직접 교정하거나 수정 요청을 보냅니다. 필요하면 원본을 바꾸지 않고 교사 편집용 기사 복제본을 만들 수 있습니다.'},
      {label:'지면 확인',description:'교사의 사전 검토 없이 제출 기사가 편집장에게 전달됩니다. [신문 제작]의 발간 요청에서 신문사를 누르고 지면을 검토하세요. 최종 저장 전에는 [지면 편집]과 [발간 전 확인]에서 글을 눌러 바로 교정합니다. 글 서식 도구는 스크롤해도 보이며, 사진이나 그래프를 선택하면 그림 배치 도구도 나타납니다. 그림 안쪽을 끌어 같은 기사 안에서 이동하고 [어울림]으로 옆에 글을 채우거나 [자리 차지]로 양옆을 비우세요. 둘레의 손잡이로 크기를 조절한 뒤 지면 잘림을 검사하세요. [최종 저장 · 학생에게 공유]를 누르면 읽기 전용 신문이 전달됩니다. 미저장 지면이 남았을 때는 복원 안내를 확인할 수 있습니다.'},
      {label:'최종 발간',description:'[발간 전 확인]에서 [지면 잘림 검사]를 통과한 후 [발간 확정]을 누르면 교사와 학생 화면에 빨간 도장이 찍힙니다. 인쇄물에는 도장이 남지 않습니다. 발간된 원고를 복제본 정리나 작업본 복원으로 덮어쓰지 않습니다.'},
      {label:'인쇄·파일 저장',description:'[지면 편집]에서 배치를 저장하고 [발간 전 확인]에서 발간합니다. [발간·보관]에서 발간한 신문을 열어 A4·A3 지면 인쇄, 여러 면을 하나의 PDF로 저장, JPG·PNG 저장 등을 이용할 수 있습니다. 출력 전 글자·사진 잘림 안내를 확인합니다.'},
      {label:'Google Drive 보관 (선택)',description:'필요할 때 개인 Google Drive에 발간본 PNG와 다시 편집할 수 있는 JSON을 보관합니다. PDF는 컴퓨터에 저장할 수 있습니다.'},
      {label:'과거 학급 자료 확인',description:'[설정] → [학급 보관함]의 [학급 자료 관리]에서 학년도를 골라 [자료·연결 확인]을 누르세요. 신문사 제목과 운영·보관 상태, 학생 연결·설문·접속 권한 기록 수를 확인합니다. 다른 학교 학급은 해당 학교로 접속해야 선택할 수 있습니다.'},
      {label:'자료를 정리할 때',description:'자료가 없는 학급은 [비어 있으면 삭제]로 정리할 수 있습니다. 신문사·학생·설문·접속 권한 기록이 있거나 학생 입장 연결이 남은 학급은 바로 삭제되지 않습니다. 수업을 마치면 필요한 신문을 먼저 내려받고 [설정] → [학년말 자료 정리]에서 학생 입장·승인 기록과 접근 권한을 정리하세요. 학급 설문과 신문 원고·편집본, 발간 신문은 선택한 항목만 삭제합니다. 학급을 종료하면 다시 열 수 없습니다. Drive 백업과 Firebase 익명 계정은 남습니다.'}
    ],
    note:'신문사에서 퇴장하거나 편집장을 바꾸더라도 학생이 이미 작성한 원고를 자동으로 삭제하지 않습니다.'
  },
  {
    id:'PART5',title:'처음 한 번 · 수업용 Firebase 설정',
    intro:'처음 한 번만 선생님의 Google 계정으로 개인 Firebase를 연결하면 됩니다. 학년도가 바뀌어도 설정을 다시 만들 필요가 없습니다.',
    steps:[
      {label:'설정 화면 열기',description:'[교사로 시작] → Google 로그인 → 학교·학급 선택 → 교사 신문 제작실의 [수업 준비] → [Firebase 설정 시작하기]를 누르세요. 설정 도중에 창을 닫았다면 [Firebase 설정 이어하기], 이미 연결했다면 [설정] → [수업용 Firebase]에서 [Firebase 설정 열기]를 누릅니다.'},
      {label:'처음 이용할 때 약관 확인',description:'별도 회원가입 없이 Google 계정으로 Firebase를 사용합니다. [Firebase 최초 이용 및 약관 확인]을 눌러 위프레스와 같은 Google 계정을 선택하세요. 약관이 표시되면 내용을 확인하고 동의한 뒤 위프레스로 돌아와 [확인하고 설정 시작하기]를 누르세요. 이미 동의했다면 바로 1단계로 넘어가세요. 위프레스가 프로젝트를 만들 수 있으므로 Firebase 화면에서 미리 만들 필요가 없습니다.'},
      {label:'내 Firebase 연결',description:'안내에 따라 선생님 본인 소유의 Firebase 프로젝트를 만들거나 기존 프로젝트를 연결합니다. 학년도가 바뀔 때마다 새 프로젝트를 만들 필요는 없습니다. 개인 Firebase에 기사와 편집 자료가 저장됩니다. 등록하면 2단계가 열립니다. 다른 기기에서 쓰려면 2단계 아래의 선택 메뉴에서 [내 Drive에 연결 정보 저장]을 누르세요. 새 컴퓨터에서는 같은 계정으로 1단계의 [Google Drive에 저장한 연결 정보 불러오기]를 누르면 됩니다.'},
      {label:'로그인·저장 상태 확인',description:'[로그인 설정]에서 교사용 Google과 학생용 익명을 모두 켭니다. ‘익명 사용자 자동 정리’가 보이면 선택하지 마세요. 학생은 개인 계정 없이 선생님의 승인을 받아 들어옵니다. 위프레스의 ID를 허용 목록에 추가하고 [Google·익명 로그인 설정 확인]을 누릅니다. [보안 규칙·저장 확인]에서는 첫 설정이면 [저장 공간 준비 및 연결 확인], 이미 준비했다면 [학생 승인 보안 규칙 업데이트·점검]을 눌러 [업데이트 안내]와 같은 절차를 따르세요. 이 과정에서 Firestore 데이터베이스와 저장 기능을 확인하므로 사용량 확인을 위해 따로 데이터베이스를 만들지 않습니다.'},
      {label:'학급과 신문사 만들기',description:'개인 Firebase 설정이 완료되면 [우리 반 신문사(모둠)]에서 학급을 선택합니다. 처음에는 운영할 전체 개수를 입력해 [신문사 만들기] 또는 Enter로 생성하고, 나중에는 추가할 개수만 입력해 [신문사 추가]를 누릅니다. 화면에 표시된 총수를 확인하세요.'},
      {label:'1단계에서 Firebase 연결이 중단될 때',description:'Google 프로젝트가 만들어졌다는 안내가 보이면 위프레스 탭을 열어 둔 채 약관을 확인하고 [같은 프로젝트로 다시 시도]를 누르세요. 이미 동의했다면 계정이 맞는지, 학교에서 Firebase 사용을 허용하는지 확인하세요.'},
      {label:'사용량·백업 확인',description:'[설정] → [사용량 확인]에서 [Firebase 사용량 및 잔여 한도]를 눌러 연결된 개인 Firebase 프로젝트의 [사용량 및 결제 → 개요 → 프로젝트 할당량]을 확인합니다. 실제 읽기·쓰기·삭제와 무료 한도 대비 사용량은 Firebase에서 확인합니다. Google Drive 백업은 선택 사항이고, 오래된 자료는 [학급 자료 관리]에서 먼저 확인해 정리합니다.'},
      {label:'수업용 Firebase가 열리지 않을 때',description:'[수업 준비]에서 먼저 [연결 다시 확인]을 누르세요. 인터넷이 끊겼다면 연결을 복구하고 다시 시도하세요. 프로젝트가 삭제되었거나 연결 정보가 바뀌었다는 안내가 계속되면 두 가지 중 하나를 선택하세요. 기존 신문을 이어서 만들려면 [기존 Firebase 다시 연결]에서 같은 프로젝트를 선택하세요. [새 Firebase 만들기]를 선택하면 기존 신문과 학생 연결은 옮겨지지 않습니다. 브라우저 연결을 해제해도 Firebase 자료와 Drive 백업은 유지됩니다.'},
      {label:'보안 규칙 확인과 업데이트',description:'보안 규칙 업데이트 알림은 제작실 상단에 나타납니다. 확인 기록이 없을 때는 실제 버전이 다를 수 있어요. [업데이트 안내] → [실제 규칙 확인]은 현재 규칙만 읽습니다. 새 규칙이 필요하면 안내 창에서 적용 버튼을 누르세요. Google 승인 창에서는 수업을 만든 계정을 선택하세요. 업데이트는 기존 자료를 삭제하지 않습니다. 최신 규칙은 다시 게시하지 않으며, 직접 수정한 규칙이 감지되면 변경을 중단합니다.'},
      {label:'기사 서식·편집장 저장이 거부될 때',description:'실시간 제출 목록과 부분 서식은 V14부터 지원합니다. 교사 개인 Firebase에 이전 버전 보안 규칙이 남아 있을 수 있습니다. 제작실 상단 [업데이트 안내] 또는 [설정] → [수업용 Firebase] → [보안 규칙 확인·업데이트]를 여세요. [실제 규칙 확인]을 누르고 수업을 만든 Google 계정으로 승인하세요. 이전 버전이면 [V14 보안 규칙 적용]을 누르고 같은 계정으로 승인하세요. 기존 기사·사진·지면, 학생 승인과 신문사 배정은 유지됩니다. 다른 형식의 사용자 규칙은 안전을 위해 자동 덮어쓰지 않습니다. 학생은 오류가 발생하면 기기의 작업본을 유지하고 다시 저장해 주세요.'},
    ],
    note:'기사·사진·설문·편집본은 선생님이 설정한 교사 개인 Firebase에 저장됩니다. 학생이 자기 반을 찾고 승인을 받을 수 있도록 위프레스의 공용 학급 연결 시스템에도 학교·학급, 학생 번호와 이름, 기기별 연결 정보와 승인 상태가 기록됩니다. 공용 Firebase는 위프레스에서 관리하므로 선생님이 따로 설정할 필요가 없습니다. 기존 학생 연결은 새 Firebase로 자동 이전되지 않습니다.'
  }
] as const;

/** Short, readable diagrams instead of tiny static captions that become outdated. */
export const GUIDE_FLOW_STEPS={
  PART1:['학교·역할 선택','교사는 준비 / 학생은 대기','승인 후 4자리 코드'],
  PART2:['기사 쓰기·사진 첨부','저장하고 제출','검토·설문 결과 활용'],
  PART3:['편집장 정하기','기사·지면 꾸미기','저장 및 공유'],
  PART4:['교사 원고 검토','최종 발간','PDF 저장·Drive 백업'],
  PART5:['수업용 Firebase 설정','학급·신문사 만들기','사용량·자료 관리']
} as const;

export const QUICK_START={
  teacher:'학교 찾기 → 교사로 시작·Google 로그인 → 교사 화면 [수업 준비] → [Firebase 설정 시작하기]',
  student:'학교·학년·반·번호·이름 입력 → 선생님 선택 → 첫 교사 승인 → 모둠 신문사 4자리 코드'
} as const;

export const GUIDE_TROUBLESHOOTING=[
  {label:'선생님 · 처음 설정하거나 저장이 안 될 때',
   description:'처음이라면 교사 화면 [수업 준비]의 [Firebase 설정 시작하기]를 누르고 [보안 규칙·저장 확인]에서 [저장 공간 준비 및 연결 확인]을 실행하세요. 이미 연결한 경우는 [설정] → [수업용 Firebase] → [보안 규칙 확인·업데이트]에서 실제 규칙을 확인하세요. 기존 학급·신문사 자료를 임의로 삭제하지 마세요.'},
  {label:'학생 · 승인 후에도 들어가지 못할 때',
   description:'선생님께 [학생 관리]에서 승인 여부를 확인받고 신문사 4자리 코드를 다시 입력하세요. 교사의 이전 학생 입장 기록 때문에 학급 연결이 안 된다면 학생이 아닌 교사가 연결 관리 화면에서 처리해야 합니다.'},
  {label:'이전 학급 연결을 정리하거나 다른 기기에서 다시 들어갈 때',
   description:'교사는 학급 연결 충돌 시 [이전 학생 입장 기록 삭제]를 누르고 대상 학급·인원·삭제 영향을 다시 확인한 뒤 확인 팝업에서 결정합니다. 이 작업은 학생의 이전 입장·승인 기록만 정리하며, 신문 원고·편집본과 다른 교사 자료는 삭제하지 않습니다. 학생이 다른 기기를 이용하면 선생님께 본인 확인을 받은 뒤 입장하세요. 한 기기에서 여러 학생이 사용할 때는 브라우저 프로필을 나누세요.'}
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

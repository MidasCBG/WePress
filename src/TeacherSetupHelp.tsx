import React from 'react';
import {ExternalLink} from 'lucide-react';

export function FirebaseTermsLink(){
  return <a href="https://console.firebase.google.com/?forceCheckTos=true" target="_blank" rel="noopener noreferrer"
    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-white px-3 py-2 text-sm font-bold text-indigo-900 hover:bg-indigo-50">
    Firebase 최초 이용 및 약관 확인 <ExternalLink aria-hidden size={15}/>
  </a>;
}

export function FirebaseFirstUse({project}:{project?:string}){
  return <aside className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950 break-keep">
    <h3 className="font-extrabold">{project?'Firebase 연결이 중단됐습니다':'Firebase를 처음 사용하시나요?'}</h3>
    {project?<p role="alert">Google 프로젝트 <strong className="break-all">{project}</strong>는 만들어졌습니다. 약관 동의 또는 계정 권한을 확인한 뒤 이 프로젝트로 계속하세요.</p>:
      <p>별도 회원가입 없이 Google 계정으로 이용합니다. 이미 Firebase 약관에 동의했다면 바로 1단계로 넘어가세요.</p>}
    <ol className="list-decimal space-y-1 pl-5">
      <li>아래 링크를 열고 <strong>위프레스에 로그인한 Google 계정</strong>을 선택하세요.</li>
      <li>약관이 나오면 내용을 읽고 동의하세요. 약관이 나오지 않으면 이 창으로 돌아오세요.</li>
      <li>{project?'아래 [같은 프로젝트로 다시 시도]를 누르세요.':'이 창에서 [확인하고 설정 시작하기]를 누르세요. 프로젝트는 위프레스에서 만들 수 있습니다.'}</li>
    </ol>
    <FirebaseTermsLink/>
    {project&&<p className="text-xs leading-relaxed">이미 동의했는데도 연결되지 않으면 Google 계정이 맞는지 확인하세요. 학교 계정은 관리자가 Firebase 사용을 제한할 수 있습니다.</p>}
  </aside>;
}

const tips=[
  ['왜 처음에 설정하나요?', '학생이 기사를 보내면 편집장이 자기 기기에서 지면을 만들고 선생님이 발간합니다. 이때 함께 쓸 수업용 Firebase를 선생님 계정에 연결합니다. 학생은 별도의 설치나 Firebase 설정 없이 참여합니다.'],
  ['처음이라면 ‘처음 사용 · 새로 만들기’를 선택하세요', 'Google에서는 수업용 Firebase 한 곳을 ‘프로젝트’라고 부릅니다. 프로젝트 ID는 그 공간을 찾는 고유한 이름입니다. 처음에는 자동으로 만든 이름을 그대로 쓰세요. 이전에 쓰던 공간이 있다면 같은 계정으로 연결하세요.'],
  ['선생님과 학생이 들어오는 방법을 정해요', '선생님은 Google 계정으로, 학생은 Google 계정 없이 들어옵니다. 그래서 두 가지 로그인 방법을 모두 켭니다. ‘익명 사용자 자동 정리’가 보이면 꺼 두세요. 계정 생성 후 30일이 지나면 작업을 이어가기 어려울 수 있습니다. ‘익명’은 학생이 계정을 만들지 않는다는 뜻입니다. 학급에서는 이름을 입력하고 선생님의 승인을 받아야 합니다.'],
  ['다른 학생의 원고를 고치지 못하도록 해요', '보안 규칙은 누가 어떤 자료를 읽고 고칠 수 있는지 정합니다. 아래 버튼을 누르면 위프레스가 규칙을 적용하고 실제로 저장할 수 있는지 확인합니다. 끝날 때까지 창을 열어 두세요.'],
  ['이제 수업을 시작할 수 있어요', '학년도와 학급을 선택해 보관함에 들어가세요. 모둠 수만큼 신문사를 만들고 학생을 승인한 다음 모둠별 입장 코드를 알려 주세요.']
] as const;

export default function TeacherSetupHelp({step}:{step:number}){
  const tip=tips[step+1];
  if(!tip)return null;
  return <aside className="mb-4 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-indigo-950">
    <h3 className="font-bold text-sm">{tip[0]}</h3>
    <p className="mt-1 text-sm leading-relaxed break-keep">{tip[1]}</p>
    {step===-1&&<p className="mt-2 text-xs leading-relaxed">기존 Firebase는 새 학년에도 쓸 수 있어요. 다른 컴퓨터에서 다시 연결하거나 새 권한을 확인할 때만 안내에 따라 설정하세요.</p>}
  </aside>;
}

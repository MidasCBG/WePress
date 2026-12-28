import React from 'react';

type StageProps={
  submitted:boolean; requested:boolean; published:boolean; shared?:boolean;
  isEditor:boolean; editing:boolean; revising:boolean;
};

export function NewsroomProgress({submitted,requested,published,shared,isEditor,editing,revising}:StageProps){
  const [stage,detail]=published?['발간 완료','신문이 완성됐어요.']
    :requested?['발간 요청 완료','선생님이 최종 지면을 확인하고 있어요.']
    :revising?['수정 허가 완료','원고를 고친 뒤 다시 제출하세요.']
    :!submitted?['기사 작성 중','글과 사진을 확인한 뒤 기사 제출을 누르세요.']
    :!shared?['기사 제출 완료','편집장에게 자동으로 전달돼요. 저장 및 공유가 끝나면 지면을 볼 수 있어요.']
    :isEditor?['원고 공유 완료','지면 편집에서 원문을 읽고 지면을 꾸미세요.']
    :editing?['편집 중','편집장이 저장하면 새 지면을 확인할 수 있어요.']
    :['원고 공유 완료','편집 작업 확인 탭에서 저장된 지면을 볼 수 있어요.'];
  return <div role="status" className="flex flex-wrap gap-x-3 gap-y-1 rounded-xl bg-indigo-50 px-4 py-3 text-sm text-indigo-950">
    <strong>{stage}</strong><span>{detail}</span>
  </div>;
}

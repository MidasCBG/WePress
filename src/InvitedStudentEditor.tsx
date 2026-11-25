import React,{useState} from 'react';
import type {StudentPersonalContext} from './lib/personalStudent';
import type {SharedPreview} from './lib/personalSharedPreview';
import {submitEditorProposal} from './lib/personalEditorDelegation';

export default function InvitedStudentEditor({ctx,preview,disabled}:{
  ctx:StudentPersonalContext;preview:SharedPreview|null;disabled:boolean;
}){
  const [from,setFrom]=useState('');
  const [to,setTo]=useState('');
  const [note,setNote]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const slots=preview?.slots||[];
  const submit=async()=>{
    setBusy(true);setError('');setNotice('');
    try{
      await submitEditorProposal(ctx,from,to,note.trim());
      setNotice('편집장의 지면 교환 제안을 선생님께 보냈습니다. 선생님의 승인 후 실제 신문에 반영됩니다.');
    }catch(e:any){setError(e?.message||'지면 편집 제안을 전송하지 못했습니다.');}
    finally{setBusy(false);}
  };
  return <section className="mt-5 rounded-xl border-2 border-indigo-300 bg-indigo-50 p-4 space-y-3">
    <h2 className="font-extrabold text-indigo-950 text-sm">신문 편집장 · 지면 구성 제안</h2>
    <p className="text-xs text-indigo-900">편집장이 기사 칸 두 곳을 선택해 서로 바꾸도록 제안할 수 있습니다. 학급 친구들은 위의 공유 신문을 보며 함께 상의하고, 선생님이 확인한 뒤 최종 반영합니다.</p>
    {!preview?.slots?.length&&<p className="text-xs text-amber-800">선생님이 신문 지면 영역을 설정하고 공유하면 편집을 시작할 수 있습니다.</p>}
    <div className="grid grid-cols-2 gap-2">
      <label className="block text-xs font-bold">옮길 영역
        <select className="mt-1 w-full rounded-lg border p-2" value={from} disabled={disabled||busy}
          onChange={e=>setFrom(e.target.value)}>
          <option value="">선택</option>
          {slots.map(slot=><option value={slot.slotId} key={slot.slotId}>{slot.slotId.replace('slot-','')}번 영역</option>)}
        </select>
      </label>
      <label className="block text-xs font-bold">바꿀 영역
        <select className="mt-1 w-full rounded-lg border p-2" value={to} disabled={disabled||busy}
          onChange={e=>setTo(e.target.value)}>
          <option value="">선택</option>
          {slots.map(slot=><option value={slot.slotId} key={slot.slotId}>{slot.slotId.replace('slot-','')}번 영역</option>)}
        </select>
      </label>
    </div>
    <label className="block text-xs font-bold">편집 의견 (선택)
      <textarea value={note} onChange={e=>setNote(e.target.value)} maxLength={500} rows={2}
        disabled={disabled||busy} className="mt-1 w-full rounded-lg border p-2"
        placeholder="이 기사를 앞으로 보내면 더 읽기 쉬울 것 같습니다."/>
    </label>
    <button type="button" disabled={disabled||busy||!from||!to||from===to||!slots.length}
      onClick={()=>void submit()} className="rounded-lg bg-indigo-900 px-4 py-2 text-white text-xs font-bold disabled:opacity-40">
      편집 의견 보내기
    </button>
    {notice&&<p role="status" className="text-xs text-emerald-900">{notice}</p>}
    {error&&<p role="alert" className="text-xs text-rose-800">{error}</p>}
  </section>;
}

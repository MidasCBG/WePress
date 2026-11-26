import React,{useState} from 'react';

export const isValidClassNumber=(value:string|number|null|undefined):boolean=>{
  const text=String(value??'');
  if(!/^[1-9][0-9]?$/.test(text))return false;
  const number=Number(text);
  return number>=1&&number<=99;
};

type Props={
  value:string|number;
  onChange:(value:string)=>void;
  selectClassName?:string;
  inputClassName?:string;
  placeholder?:string;
  disabled?:boolean;
  required?:boolean;
  id?:string;
};

/** Standard WePress class picker: 1–10 in the list; 11–99 via manual input.
 * Manual mode remains selected while the user edits or clears its input. */
export default function ClassNumberSelect({
  value,onChange,selectClassName,inputClassName,placeholder='반 번호 (1~99)',
  disabled=false,required=false,id
}:Props){
  const current=String(value??'');
  const [manual,setManual]=useState(()=>Number(current)>10);
  const showManual=manual||Number(current)>10;
  const selected=showManual?'manual':current;
  return <div className="space-y-2">
    <select id={id} aria-label="반 선택" value={selected} disabled={disabled}
      required={required}
      onChange={e=>{
        const next=e.target.value;
        if(next==='manual'){
          setManual(true);
          onChange('');
        }else{
          setManual(false);
          onChange(next);
        }
      }}
      className={selectClassName||'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm'}>
      <option value="">반 선택</option>
      {Array.from({length:10},(_,i)=>i+1).map(number=>
        <option key={number} value={number}>{number}반</option>
      )}
      <option value="manual">직접 입력 (11~99반)</option>
    </select>
    {showManual&&<input type="number" inputMode="numeric" min={1} max={99} step={1}
      aria-label="반 번호 직접 입력" disabled={disabled} required={required}
      value={current} placeholder={placeholder}
      onChange={e=>onChange(e.target.value)}
      className={inputClassName||selectClassName||'w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm'}/>}
  </div>;
}

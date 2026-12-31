import React from 'react';
import MastheadSides from './MastheadSides';
import type {NewspaperDesign} from './lib/personalDesign';

type Head=NewspaperDesign['masthead'];
export default function MastheadControls({header,change,disabled}:{
  header:Head;change:(key:keyof Head,value:string|number)=>void;disabled:boolean
}){
  return <div className="wp-head-controls">
        <h3 className="wp-panel-heading">신문 헤드</h3>
        {([
          ['paperTitle','신문 제목',80],['kicker','머리글',100],
          ['tagline','소개 문구',140],['publishers','발간자',160]
        ] as const).map(([key,label,max])=><label key={key} className="block text-xs font-bold">{label}
          <input value={header[key]} maxLength={max} disabled={disabled}
            onChange={e=>change(key,e.target.value)}
            className="block w-full rounded border p-2 mt-1 text-xs"/>
        </label>)}
        <label className="block text-xs font-bold">발간일
          <input type="date" value={header.date} disabled={disabled}
            onChange={e=>change('date',e.target.value)}
            className="w-full border rounded p-2 mt-1 text-xs"/>
        </label>
        <label>신문 제목 크기 (pt)
          <input type="number" min="18" max="144" disabled={disabled} key={header.titleSize}
            defaultValue={header.titleSize} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}
            onBlur={e=>{
              const v=e.currentTarget.valueAsNumber;
              if(Number.isFinite(v))change('titleSize',Math.max(18,Math.min(144,Math.round(v))));
              else e.currentTarget.value=String(header.titleSize);
            }}/>
        </label>
        <label className="block text-xs font-bold">제목 정렬
          <select value={header.align} disabled={disabled}
            onChange={e=>change('align',e.target.value)} className="w-full border rounded p-2 mt-1">
            <option value="left">왼쪽</option><option value="center">가운데</option><option value="right">오른쪽</option>
          </select>
        </label>
        {([
          ['accent','강조색',[
            ['#1c1917','먹색'],['#1e3a8a','남색'],['#7c2d12','갈색'],
            ['#14532d','초록'],['#6b21a8','보라'],['#be123c','분홍']]],
          ['background','신문 바탕',[
            ['#ffffff','흰색 (기본)'],['#f8f3e8','신문지'],['#f1f5f9','회색'],
            ['#fff7ed','아이보리'],['#f0fdf4','연초록']]]
        ] as const).map(([key,label,options])=><label key={key} className="block text-xs font-bold">{label}
          <select value={header[key]} disabled={disabled}
            onChange={e=>change(key,e.target.value)} className="w-full border rounded p-2 mt-1 text-xs">
            {options.map(([value,name])=><option key={value} value={value}>{name}</option>)}
          </select>
        </label>)}
        <MastheadSides header={header} change={change} disabled={disabled}/>
  </div>;
}

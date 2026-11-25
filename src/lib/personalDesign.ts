export type NewspaperDesign={
  masthead:{
    paperTitle:string;date:string;publishers:string;kicker:string;tagline:string;
    accent:string;background:string;align:'left'|'center'|'right';titleSize:number;
  };
  fonts:Record<string,number>;
};

const colors=new Set(['#1c1917','#1e3a8a','#7c2d12','#14532d','#6b21a8','#be123c']);
const backgrounds=new Set(['#f8f3e8','#ffffff','#f1f5f9','#fff7ed','#f0fdf4']);
const clean=(s:unknown,max:number)=>typeof s==='string'?s.trim().slice(0,max):'';

export function defaultDesign(title:string):NewspaperDesign{
  return {masthead:{
    paperTitle:clean(title,80)||'우리 반 신문',date:new Date().toISOString().slice(0,10),
    publishers:'',kicker:'',tagline:'',accent:'#1c1917',background:'#f8f3e8',
    align:'center',titleSize:28
  },fonts:{}};
}
export function validateDesign(raw:NewspaperDesign,allowedIds:Set<string>):NewspaperDesign{
  if(!raw||!raw.masthead||typeof raw.fonts!=='object'||raw.fonts===null)
    throw Error('신문 디자인 정보가 올바르지 않습니다.');
  const h=raw.masthead;
  const title=clean(h.paperTitle,80);
  if(!title||title!==h.paperTitle||clean(h.date,10)!==h.date||
    (h.date!==''&&!/^\d{4}-\d{2}-\d{2}$/.test(h.date))||
    clean(h.publishers,160)!==h.publishers||
    clean(h.kicker,100)!==h.kicker||
    clean(h.tagline,140)!==h.tagline||
    !colors.has(h.accent)||!backgrounds.has(h.background)||
    !['left','center','right'].includes(h.align)||
    !Number.isInteger(h.titleSize)||h.titleSize<18||h.titleSize>52)
    throw Error('신문 헤드 디자인의 길이·색상·크기를 확인해 주세요.');
  const fonts:Record<string,number>={};
  for(const [id,size] of Object.entries(raw.fonts)){
    if(!allowedIds.has(id)||!Number.isInteger(size)||size<8||size>18)
      throw Error('기사 글자 크기는 8~18px 범위로 지정해 주세요.');
    fonts[id]=size;
  }
  return {masthead:{paperTitle:title,date:h.date,publishers:h.publishers,
    kicker:h.kicker,tagline:h.tagline,accent:h.accent,
    background:h.background,align:h.align,titleSize:h.titleSize},fonts};
}

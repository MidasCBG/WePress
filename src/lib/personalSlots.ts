import type {PaperLayoutItem} from './personalEditorial';

export type NewspaperSlot={
  slotId:string;articleId:string|null;reservedArticleId?:string|null;
  x:number;y:number;width:number;height:number;
};
export const MAX_NEWSPAPER_SLOTS=12;

const round=(n:number)=>Math.round(n*100)/100;
function checkedCount(count:number){
  if(!Number.isInteger(count)||count<1||count>MAX_NEWSPAPER_SLOTS)
    throw Error('신문 영역은 1~12개로 설정해 주세요.');
}
export function createNewspaperSlots(count:number):NewspaperSlot[]{
  checkedCount(count);
  const rows=Math.ceil(count/2),height=100/rows;
  return Array.from({length:count},(_,i)=>{
    const row=Math.floor(i/2),last=i===count-1&&count%2===1;
    return {slotId:'slot-'+(i+1),articleId:null,x:i%2?50:0,
      y:round(row*height),width:last?100:50,
      height:round((row===rows-1?100-row*height:height))};
  });
}
export function isSlotModel(value:unknown):value is NewspaperSlot[]{
  return Array.isArray(value)&&value.length>0&&value.every((v:unknown)=>{
    if(!v||typeof v!=='object')return false;
    const slot=v as NewspaperSlot;
    return typeof slot.slotId==='string'&&slot.slotId.length>0 &&
      (slot.articleId===null||typeof slot.articleId==='string');
  });
}
export function migrateToSlots(articles:PaperLayoutItem[],count?:number):NewspaperSlot[]{
  const n=count||Math.max(2,articles.length);
  const slots=createNewspaperSlots(n);
  return slots.map((s,i)=>({...s,
    articleId:articles[i]?.articleId||null,
    reservedArticleId:null}));
}
export function slotArticles(slots:NewspaperSlot[]):PaperLayoutItem[]{
  return slots.filter(s=>!!s.articleId)
    .map(({articleId,x,y,width,height})=>({articleId:articleId!,x,y,width,height}));
}
export function assignArticle(slots:NewspaperSlot[],articleId:string,slotId:string):NewspaperSlot[]{
  const target=slots.find(s=>s.slotId===slotId);
  if(!target)throw Error('배치할 지면 영역을 찾을 수 없습니다.');
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(articleId))throw Error('기사 번호가 올바르지 않습니다.');
  const old=slots.find(s=>s.articleId===articleId);
  return slots.map(s=>{
    if(s.slotId===slotId)return {...s,articleId,reservedArticleId:null};
    if(old&&s.slotId===old.slotId)
      return {...s,articleId:target.articleId,reservedArticleId:null};
    return s;
  });
}
export function vacateSlot(slots:NewspaperSlot[],articleId:string,reserve:boolean):NewspaperSlot[]{
  return slots.map(s=>s.articleId===articleId?
    {...s,articleId:null,reservedArticleId:reserve?articleId:null}:s);
}
export function restoreReserved(slots:NewspaperSlot[],articleId:string):NewspaperSlot[]{
  const target=slots.find(s=>s.articleId===null&&s.reservedArticleId===articleId);
  return target?assignArticle(slots,articleId,target.slotId):slots;
}
export function validateSlots(slots:NewspaperSlot[],allowedArticles:Set<string>):NewspaperSlot[]{
  if(!isSlotModel(slots))throw Error('신문 영역을 먼저 설정해 주세요.');
  checkedCount(slots.length);
  const ids=new Set<string>(),articles=new Set<string>();
  for(const s of slots){
    if(!/^slot-([1-9]|1[0-2])$/.test(s.slotId)||ids.has(s.slotId))
      throw Error('신문 영역 번호가 잘못되었거나 중복되었습니다.');
    ids.add(s.slotId);
    if(s.articleId!==null){
      if(!allowedArticles.has(s.articleId)||articles.has(s.articleId))
        throw Error('아직 제출하지 않았거나 중복된 기사입니다.');
      articles.add(s.articleId);
    }
    if(s.reservedArticleId!=null&&!/^[A-Za-z0-9_-]{1,128}$/.test(s.reservedArticleId))
      throw Error('예약 기사 정보가 올바르지 않습니다.');
    if(![s.x,s.y,s.width,s.height].every(Number.isFinite)||
      s.x<0||s.y<0||s.width<10||s.height<10||
      s.x+s.width>100.01||s.y+s.height>100.01)
      throw Error('신문 영역이 페이지 밖에 있습니다.');
  }
  for(let i=0;i<slots.length;i++)for(let j=i+1;j<slots.length;j++){
    const a=slots[i],b=slots[j];
    if(Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)>0.02&&
       Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y)>0.02)
      throw Error('신문 영역이 서로 겹칩니다.');
  }
  return slots.map(s=>({...s,reservedArticleId:s.reservedArticleId||null}));
}
export type SlotEdge='left'|'right'|'top'|'bottom';
export function resizeSlotEdge(slots:NewspaperSlot[],slotId:string,
  edge:SlotEdge,delta:number):NewspaperSlot[]{
  if(!Number.isFinite(delta))throw Error('조절 폭이 올바르지 않습니다.');
  const slot=slots.find(s=>s.slotId===slotId);
  if(!slot)throw Error('신문 영역을 찾지 못했습니다.');
  const vertical=edge==='left'||edge==='right';
  const boundary=vertical?
    (edge==='left'?slot.x:slot.x+slot.width):
    (edge==='top'?slot.y:slot.y+slot.height);
  if(boundary<=0.02||boundary>=99.98)return slots;
  const start=slots.filter(s=>Math.abs((vertical?s.x:s.y)-boundary)<0.03);
  const end=slots.filter(s=>Math.abs((vertical?s.x+s.width:s.y+s.height)-boundary)<0.03);
  if(!start.length||!end.length)return slots;
  const minDelta=Math.max(...end.map(s=>10-(vertical?s.width:s.height)));
  const maxDelta=Math.min(...start.map(s=>(vertical?s.width:s.height)-10));
  const change=round(Math.max(minDelta,Math.min(maxDelta,delta)));
  return slots.map(s=>{
    if(start.some(x=>x.slotId===s.slotId))return vertical?{...s,x:round(s.x+change),width:round(s.width-change)}:
      {...s,y:round(s.y+change),height:round(s.height-change)};
    if(end.some(x=>x.slotId===s.slotId))return vertical?{...s,width:round(s.width+change)}:
      {...s,height:round(s.height+change)};
    return s;
  });
}

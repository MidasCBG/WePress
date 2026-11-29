import type {PaperLayoutItem} from './personalEditorial';

export type NewspaperSlot={
  slotId:string;articleId:string|null;reservedArticleId?:string|null;
  x:number;y:number;width:number;height:number;page?:number;
};
export const MAX_NEWSPAPER_SLOTS=36;
export const SLOTS_PER_PAGE=12;
export const MAX_NEWSPAPER_PAGES=3;

const round=(n:number)=>Math.round(n*100)/100;
function checkedCount(count:number){
  if(!Number.isInteger(count)||count<1||count>MAX_NEWSPAPER_SLOTS)
    throw Error('신문 영역은 총 1~36개로 설정해 주세요.');
}
export function createNewspaperSlots(count:number,page=1):NewspaperSlot[]{
  if(!Number.isInteger(page)||page<1||page>MAX_NEWSPAPER_PAGES||
    !Number.isInteger(count)||count<1||count>SLOTS_PER_PAGE)
    throw Error('지면은 최대 3개, 페이지당 기사 영역은 1~12개로 설정해 주세요.');
  const rows=Math.ceil(count/2),height=100/rows;
  return Array.from({length:count},(_,i)=>{
    const row=Math.floor(i/2),last=i===count-1&&count%2===1;
    return {slotId:'slot-'+((page-1)*12+i+1),articleId:null,...(page>1?{page}:{}),x:i%2?50:0,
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
    .map(({articleId,x,y,width,height,page})=>({articleId:articleId!,x,y,width,height,...(page&&page>1?{page}:{})}));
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
    if(!/^slot-([1-9]|[12][0-9]|3[0-6])$/.test(s.slotId)||ids.has(s.slotId))
      throw Error('신문 영역 번호가 잘못되었거나 중복되었습니다.');
    ids.add(s.slotId);
    const page=Number(s.page||1);
    if(!Number.isInteger(page)||page<1||page>MAX_NEWSPAPER_PAGES||
      Math.ceil(Number(s.slotId.slice(5))/SLOTS_PER_PAGE)!==page)
      throw Error('페이지 번호와 기사 영역 번호가 일치하지 않습니다.');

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
    if((a.page||1)!==(b.page||1))continue;
    if(Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)>0.02&&
       Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y)>0.02)
      throw Error('신문 영역이 서로 겹칩니다.');
  }
  return slots.map(s=>({...s,reservedArticleId:s.reservedArticleId||null}));
}
export type SlotEdge='left'|'right'|'top'|'bottom';
/**
 * Move only the selected article's boundary.
 * Adjacent articles keep their exact rectangle; a collision is refused
 * rather than moving the entire row/column as the old shared-grid tool did.
 */
export function resizeSlotEdge(slots:NewspaperSlot[],slotId:string,
  edge:SlotEdge,delta:number):NewspaperSlot[]{
  if(!Number.isFinite(delta))throw Error('조절 폭이 올바르지 않습니다.');
  const target=slots.find(s=>s.slotId===slotId);
  if(!target)throw Error('신문 영역을 찾지 못했습니다.');
  const next={...target};
  const change=round(delta);
  if(edge==='left'){
    const pos=Math.max(0,Math.min(target.x+target.width-10,target.x+change));
    next.x=round(pos);next.width=round(target.x+target.width-next.x);
  }else if(edge==='right'){
    next.width=round(Math.max(10,Math.min(100-target.x,target.width+change)));
  }else if(edge==='top'){
    const pos=Math.max(0,Math.min(target.y+target.height-10,target.y+change));
    next.y=round(pos);next.height=round(target.y+target.height-next.y);
  }else if(edge==='bottom'){
    next.height=round(Math.max(10,Math.min(100-target.y,target.height+change)));
  }else throw Error('지원하지 않는 경계선입니다.');
  const collision=slots.some(other=>other.slotId!==slotId
    && (other.page||1)===(target.page||1)
    && Math.min(next.x+next.width,other.x+other.width)-Math.max(next.x,other.x)>0.02
    && Math.min(next.y+next.height,other.y+other.height)-Math.max(next.y,other.y)>0.02);
  if(collision)return slots;
  return slots.map(slot=>slot.slotId===slotId?next:slot);
}

/** Precise rectangle editor for keyboard/number input, preserving no-overlap rules. */
export function setSlotRectangle(slots:NewspaperSlot[],slotId:string,
  patch:Partial<Pick<NewspaperSlot,'x'|'y'|'width'|'height'>>):NewspaperSlot[]{
  if(!slots.some(slot=>slot.slotId===slotId))throw Error('선택한 기사 영역을 찾을 수 없습니다.');
  const entries=Object.entries(patch);
  if(!entries.length)return slots;
  for(const [key,value] of entries){
    if(!['x','y','width','height'].includes(key)||!Number.isFinite(value))
      throw Error('위치와 크기는 숫자로 입력해야 합니다.');
  }
  const next=slots.map(slot=>slot.slotId===slotId?{...slot,...Object.fromEntries(
    entries.map(([key,value])=>[key,round(Number(value))]))}:slot);
  validateSlots(next,new Set(slots.map(s=>s.articleId).filter((id):id is string=>!!id)));
  return next;
}

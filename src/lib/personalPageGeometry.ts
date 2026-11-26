/**
 * Geometry for a 0..100% editable newspaper page.
 * Pure and testable outside the browser; coordinates are always bounded.
 */
import type {PaperLayoutItem} from './personalEditorial';

export const MIN_PAGE_ITEM_SIZE=10;
const round=(n:number)=>Math.round(n*100)/100;
export type PageOperation='move'|'resize';

export function adjustPageItem(item:PaperLayoutItem,dx:number,dy:number,
  operation:PageOperation):PaperLayoutItem{
  if(!Number.isFinite(dx)||!Number.isFinite(dy))
    throw Error('지면 변경량은 숫자여야 합니다.');
  if(operation==='move'){
    return {...item,
      x:round(Math.min(Math.max(0,item.x+dx),100-item.width)),
      y:round(Math.min(Math.max(0,item.y+dy),100-item.height))};
  }
  if(operation==='resize'){
    return {...item,
      width:round(Math.min(100-item.x,Math.max(MIN_PAGE_ITEM_SIZE,item.width+dx))),
      height:round(Math.min(100-item.y,Math.max(MIN_PAGE_ITEM_SIZE,item.height+dy)))};
  }
  throw Error('지원하지 않는 지면 편집 동작입니다.');
}

export function hitTestOverlap(a:PaperLayoutItem,b:PaperLayoutItem):boolean{
  if((a.page||1)!==(b.page||1))return false;
  const overlapX=Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x);
  const overlapY=Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y);
  return overlapX>0.01&&overlapY>0.01;
}

export function overlapsOther(items:PaperLayoutItem[],candidate:PaperLayoutItem):boolean{
  return items.some(other=>other.articleId!==candidate.articleId&&hitTestOverlap(candidate,other));
}

export function applyPageAdjustment(items:PaperLayoutItem[],id:string,
  dx:number,dy:number,operation:PageOperation):PaperLayoutItem[]{
  const current=items.find(item=>item.articleId===id);
  if(!current)throw Error('편집할 기사를 찾을 수 없습니다.');
  const updated=adjustPageItem(current,dx,dy,operation);
  if(overlapsOther(items,updated))
    return items; // Invalid movements are ignored rather than corrupting a page.
  return items.map(item=>item.articleId===id?updated:item);
}

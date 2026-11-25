import type {PaperLayoutItem} from './personalEditorial';

/** Snap-to-grid editor: two magnetic columns, with contiguous shared rows. */
export const MAX_PLACED_ARTICLES=12;
const MIN_ROW=10;
const MIN_COLUMN=25;
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
const round=(n:number)=>Math.round(n*100)/100;
const ids=(items:PaperLayoutItem[])=>items.map(x=>x.articleId);

export function snapLayout(order:string[],previous:PaperLayoutItem[]=[]):PaperLayoutItem[]{
  if(order.length>MAX_PLACED_ARTICLES)throw Error('한 면에는 기사 최대 12개를 배치할 수 있습니다.');
  if(new Set(order).size!==order.length)throw Error('기사 중복 배치를 할 수 없습니다.');
  if(order.length===0)return [];
  const rows=Math.ceil(order.length/2);
  const oldRows=Math.ceil(previous.length/2);
  let heights:number[];
  if(oldRows===rows && previous.length>0){
    heights=Array.from({length:rows},(_,row)=>previous[row*2]?.height||100/rows);
    const total=heights.reduce((a,b)=>a+b,0);
    heights=heights.map(h=>round(h*100/total));
  }else heights=Array.from({length:rows},()=>round(100/rows));
  heights[rows-1]=round(100-heights.slice(0,-1).reduce((a,b)=>a+b,0));
  const width=clamp(previous[0]?.width||50,MIN_COLUMN,100-MIN_COLUMN);
  let y=0;
  return order.map((articleId,index)=>{
    const row=Math.floor(index/2);
    if(index%2===0 && index>0)y=round(y+heights[row-1]);
    return {articleId,x:index%2?round(width):0,y,
      width:index%2?round(100-width):round(width),height:heights[row]};
  });
}

export function placeArticle(current:PaperLayoutItem[],articleId:string,targetId?:string):PaperLayoutItem[]{
  const order=ids(current);
  const oldIndex=order.indexOf(articleId);
  if(oldIndex>=0 && targetId){
    const targetIndex=order.indexOf(targetId);
    if(targetIndex<0)throw Error('교환할 기사를 찾지 못했습니다.');
    [order[oldIndex],order[targetIndex]]=[order[targetIndex],order[oldIndex]];
    return snapLayout(order,current);
  }
  if(oldIndex>=0)order.splice(oldIndex,1);
  if(oldIndex<0&&order.length>=MAX_PLACED_ARTICLES)
    throw Error('한 면에는 기사 최대 12개만 넣을 수 있습니다.');
  const targetIndex=targetId?order.indexOf(targetId):-1;
  if(targetId&&targetIndex===-1)throw Error('교환할 기사를 찾지 못했습니다.');
  order.splice(targetIndex<0?order.length:targetIndex,0,articleId);
  return snapLayout(order,current);
}
export function removeArticle(current:PaperLayoutItem[],articleId:string):PaperLayoutItem[]{
  return snapLayout(ids(current).filter(id=>id!==articleId),current);
}

/** Shared boundary resize moves the boundary, not an individual tile edge.
 * Every neighbouring tile is reflowed so there are no holes or overlaps.
 */
export type Boundary='left'|'right'|'top'|'bottom';
export function resizeBoundary(current:PaperLayoutItem[],articleId:string,
  side:Boundary,delta:number):PaperLayoutItem[]{
  if(!Number.isFinite(delta))throw Error('경계선 변경량이 올바르지 않습니다.');
  const index=current.findIndex(x=>x.articleId===articleId);
  if(index<0||current.length===0)throw Error('기사를 찾을 수 없습니다.');
  const rows=Math.ceil(current.length/2);
  const base=snapLayout(ids(current),current);
  if(side==='left'||side==='right'){
    const col=index%2;
    if((side==='left'&&col===0)||(side==='right'&&col===1))return base;
    const split=clamp(base[0].width+delta,MIN_COLUMN,100-MIN_COLUMN);
    return base.map(item=>{
      const idx=base.findIndex(x=>x.articleId===item.articleId);
      return {...item,x:idx%2?round(split):0,
        width:idx%2?round(100-split):round(split)};
    });
  }
  const row=Math.floor(index/2);
  const upper=side==='top'?row-1:row;
  if(upper<0||upper>=rows-1)return base;
  const heights=Array.from({length:rows},(_,i)=>base[2*i].height);
  const amount=side==='top'?-delta:delta;
  const change=clamp(amount,MIN_ROW-heights[upper],heights[upper+1]-MIN_ROW);
  heights[upper]=round(heights[upper]+change);
  heights[upper+1]=round(heights[upper+1]-change);
  const yPositions:number[]=[];let y=0;
  for(let i=0;i<rows;i++){yPositions.push(round(y));y+=heights[i];}
  return base.map((item,i)=>({...item,y:yPositions[Math.floor(i/2)],
    height:heights[Math.floor(i/2)]}));
}

export function fontSizeForArticle(fonts:Record<string,number>,articleId:string):number{
  const value=fonts?.[articleId]??11;
  return Number.isFinite(value)?clamp(value,8,18):11;
}

export function estimateOverflow(text:string,height:number,width:number,fontSize:number):boolean{
  if(!text)return false;
  // A deliberately conservative warning, not a guarantee of accurate browser line fit.
  const capacity=Math.floor((height*4.6)*(width/50)*(11/fontSize));
  return text.length>Math.max(45,capacity);
}

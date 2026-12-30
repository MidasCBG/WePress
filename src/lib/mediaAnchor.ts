/** Horizontal position is a percentage of the space left after the image.
 * Lines start at the paragraph anchor. Older papers omit both fields. */
export type MediaAnchor={offsetPct?:number;line?:number;order?:number};
export function checkedAnchor(item:MediaAnchor):MediaAnchor{
  const out:MediaAnchor={};
  for(const [key,max] of [['offsetPct',100],['line',100000],['order',10]] as const){
    const value=item[key];
    if(value===undefined)continue;
    if(!Number.isInteger(value)||value<0||value>max)throw Error('그림 위치를 확인해 주세요.');
    out[key]=value;
  }
  return out;
}

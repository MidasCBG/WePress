/**
 * Measure the actual A4 DOM after fonts and images finish loading.
 * This catches clipping that estimated character-count checks cannot see.
 */
export type PrintOverflowReport={
  mastheadOverflow:boolean;
  articleIds:string[];
};

type Measurable={
  clientWidth:number;clientHeight:number;scrollWidth:number;scrollHeight:number;
};
export function measuredOverflow(el:Measurable|null|undefined,tolerance=2):boolean{
  if(!el)return false;
  return el.scrollHeight-el.clientHeight>tolerance ||
    el.scrollWidth-el.clientWidth>tolerance;
}
export function inspectRenderedNewspaper(root:Element|null):PrintOverflowReport{
  if(!root)return {mastheadOverflow:false,articleIds:[]};
  const masthead=root.querySelector('.wepress-print-masthead') as HTMLElement|null;
  const articles=Array.from(root.querySelectorAll<HTMLElement>('.wepress-print-tile'));
  return {
    mastheadOverflow:measuredOverflow(masthead)||Array.from(root.querySelectorAll<HTMLElement>('.wp-head-title,.wp-head-date,.wp-head-main,.wp-head-right')).some(node=>measuredOverflow(node)),
    articleIds:articles.filter(article=>measuredOverflow(article))
      .map(article=>article.dataset.printArticleId||'')
      .filter(Boolean),
  };
}
export function printOverflowMessage(report:PrintOverflowReport):string{
  const details=[
    report.mastheadOverflow?'신문 헤드 영역':'',
    report.articleIds.length?report.articleIds.length+'개 기사 영역':'',
  ].filter(Boolean).join(', ');
  return details?details+'에 인쇄할 내용이 잘릴 수 있습니다.':'';
}

/** Do not silently skip an image if decoding fails while printing or exporting. */
export async function readyForOutput(root:HTMLElement){
  if(document.fonts?.ready)await document.fonts.ready;
  await Promise.all(Array.from(root.querySelectorAll('img')).map(async image=>{
    try{
      if(image.decode)await image.decode();
      if(!image.complete||!image.naturalWidth)throw Error();
    }catch{
      throw Error('불러오지 못한 이미지가 있습니다. 사진·그래프와 로고를 확인한 뒤 다시 저장하세요.');
    }
  }));
  await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
}

import type {EditorialSnapshot,EditorialArticle,PaperLayoutItem} from './personalEditorial';
import type {NewspaperSlot} from './personalSlots';
import type {ArticleAppearance} from './articleAppearance';
import type {ArticleInlineMark} from './articleInlineFormatting';
import type {ParagraphAlignment} from './reporterFormatting';
import {fontSizeForArticle,estimateOverflow} from './personalMagneticLayout';

export type PrintStory={
  id:string;authorUid:string;slotId:string;x:number;y:number;width:number;height:number;page?:number;
  title:string;subtitle:string;content:string;fontSize:number;photo:string|null;appearance?:ArticleAppearance;
  inlineMarks?:ArticleInlineMark[];paragraphAlignments?:ParagraphAlignment[];
  possibleOverflow:boolean;
};
export type PrintableNewspaper={
  title:string;paperId:string;version:number;
  slots:Pick<NewspaperSlot,'slotId'|'x'|'y'|'width'|'height'|'page'>[];
  stories:PrintStory[];
  emptySlots:number;
  possibleOverflowIds:string[];
};

/** Use *persisted* slots and persisted submitted articles, never unsaved UI state. */
export function preparePrintableNewspaper(
  snapshot:EditorialSnapshot,photos:Record<string,string>
):PrintableNewspaper{
  const submitted=new Map<string,EditorialArticle>(
    snapshot.articles.filter(a=>a.submitted).map(a=>[a.id,a])
  );
  const source:NewspaperSlot[]=snapshot.slots.length
    ?snapshot.slots
    :snapshot.items.map((item:PaperLayoutItem,index)=>({
      ...item,slotId:'slot-'+(index+1),reservedArticleId:null
    }));
  if(source.length>36)throw Error('신문 지면은 최대 3면, 36개 영역까지 인쇄할 수 있습니다.');
  const seen=new Set<string>();
  const stories:PrintStory[]=[];
  let empty=0;
  for(const slot of source){
    if(!Number.isFinite(slot.x)||!Number.isFinite(slot.y)||
      !Number.isFinite(slot.width)||!Number.isFinite(slot.height)||
      slot.x<0||slot.y<0||slot.width<10||slot.height<10||
      slot.x+slot.width>100.01||slot.y+slot.height>100.01)
      throw Error('저장된 지면 좌표가 잘못되었습니다.');
    const article=slot.articleId?submitted.get(slot.articleId):undefined;
    if(!article){empty++;continue;}
    if(seen.has(article.id))throw Error('동일한 기사가 두 번 배치되었습니다.');
    seen.add(article.id);
    const fontSize=fontSizeForArticle(snapshot.design.fonts,article.id);
    const possibleOverflow=estimateOverflow(
      [article.title,article.subtitle,article.content].filter(Boolean).join('\n'),
      slot.height,slot.width,fontSize
    );
    stories.push({
      id:article.id,authorUid:article.authorUid,slotId:slot.slotId,x:slot.x,y:slot.y,...(slot.page&&slot.page>1?{page:slot.page}:{}),
      width:slot.width,height:slot.height,title:article.title,
      subtitle:article.subtitle,content:article.content,appearance:article.appearance,
      inlineMarks:article.inlineMarks,paragraphAlignments:article.paragraphAlignments,
      fontSize,photo:photos[article.id]||null,possibleOverflow
    });
  }
  return {
    title:snapshot.design.masthead.paperTitle||snapshot.title,
    paperId:snapshot.paperId,version:snapshot.version,
    slots:source.map(({slotId,x,y,width,height,page})=>({slotId,x,y,width,height,...(page&&page>1?{page}:{})})),
    stories,emptySlots:empty,possibleOverflowIds:stories
      .filter(story=>story.possibleOverflow).map(story=>story.id)
  };
}

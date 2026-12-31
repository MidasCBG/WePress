import {normalizeArticleAppearance,type ArticleAppearance} from './articleAppearance';
export type StoryEdit={title:string;subtitle:string;content:string;source:string|null;appearance?:ArticleAppearance};
import type {TypoPatches} from './editorProofs';
import {validateArticleInlineMarks,type ArticleInlineMark} from './articleInlineFormatting';
import {checkedAnchor,type MediaAnchor} from './mediaAnchor';
export type MediaPlacement=MediaAnchor & {afterParagraph?:number;flow?:'ROW'|'WRAP';width:number;align:'left'|'right';order:number};
export type ArticleFormatting={
  bold?:boolean;italic?:boolean;underline?:boolean;
  align?:'left'|'center'|'right';
  lineHeight?:number;
  paddingMm?:number;
};
export type NewspaperDesign={
  edits?:Record<string,StoryEdit>;
  articleStyles?:Record<string,ArticleFormatting>;
  inlineMarks?:Record<string,ArticleInlineMark[]>;
  media?:Record<string,Record<string,MediaPlacement>>;
  faces?:Record<string,string>;
  ink?:Record<string,string>;
  proofs?:TypoPatches;
  masthead:{
    paperTitle:string;date:string;publishers:string;kicker:string;tagline:string;
    accent:string;background:string;align:'left'|'center'|'right';titleSize:number;
    headerHeightPct?:number;
    rightImage?:string;leftPct?:number;rightPct?:number;
    logoDataUrl?:string;
  };
  fonts:Record<string,number>;
};

const colors=new Set(['#1c1917','#1e3a8a','#7c2d12','#14532d','#6b21a8','#be123c']);
const backgrounds=new Set(['#f8f3e8','#ffffff','#f1f5f9','#fff7ed','#f0fdf4']);
const clean=(s:unknown,max:number)=>typeof s==='string'?s.trim().slice(0,max):'';

export function defaultDesign(title:string):NewspaperDesign{
  return {masthead:{
    paperTitle:clean(title,80)||'우리 반 신문',date:new Date().toISOString().slice(0,10),
    publishers:'',kicker:'',tagline:'',accent:'#1c1917',background:'#ffffff',
    align:'center',titleSize:42,logoDataUrl:''
  },fonts:{},media:{},faces:{},ink:{},proofs:{}};
}
// 19% of A4 less the 17 mm title margins/date row is ~39 mm, the width of each 20% side.
export const DEFAULT_HEAD_HEIGHT=19;
// A tagged, bounded plain string keeps existing classrooms' rightImage field compatible.
export const HEAD_TEXT='text:';
export const headText=(value?:string)=>typeof value==='string'&&value.startsWith(HEAD_TEXT)?value.slice(HEAD_TEXT.length):null;
export const MAX_MASTHEAD_LOGO_CHARS=35000;
export function validateMastheadLogo(value:unknown):string{
  if(value===undefined||value===null||value==='')return '';
  if(typeof value!=='string'||value.length>MAX_MASTHEAD_LOGO_CHARS||
    !/^data:image\/png;base64,[a-zA-Z0-9+/]+={0,2}$/.test(value))
    throw Error('신문 마크는 작은 PNG 이미지로 저장해 주세요.');
  return value;
}
export async function compressMastheadLogo(file:File):Promise<string>{
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||
    file.size<1||file.size>5*1024*1024)
    throw Error('신문 마크는 PNG·JPEG·WebP, 5MB 이하 이미지여야 합니다.');
  const bitmap=await createImageBitmap(file);
  try{
    for(const size of [640,480,320,240,160,128,96,64,48]){
      const scale=Math.min(1,size/Math.max(bitmap.width,bitmap.height));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));
      canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      const context=canvas.getContext('2d');
      if(!context)throw Error('이미지 크기 조절을 사용할 수 없습니다.');
      context.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const result=canvas.toDataURL('image/png');
      if(result.length<=MAX_MASTHEAD_LOGO_CHARS)return validateMastheadLogo(result);
    }
    throw Error('마크 이미지가 너무 복잡합니다. 간단한 이미지를 사용해 주세요.');
  }finally{bitmap.close();}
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
    !Number.isInteger(h.titleSize)||h.titleSize<18||h.titleSize>144||
    (h.headerHeightPct!==undefined&&(!Number.isInteger(h.headerHeightPct)||h.headerHeightPct<15||h.headerHeightPct>40)))
    throw Error('신문 헤드 디자인의 길이·색상·크기를 확인해 주세요.');
  const edits:Record<string,StoryEdit>={};
  for(const [id,edit] of Object.entries(raw.edits||{})){
    if(!allowedIds.has(id)||!edit||typeof edit.title!=='string'||!edit.title.trim()||edit.title.length>200||
       typeof edit.subtitle!=='string'||edit.subtitle.length>250||typeof edit.content!=='string'||edit.content.length>100000||
       !(edit.source===null||typeof edit.source==='string'&&edit.source.length<64))throw Error('편집한 기사의 제목·부제·본문을 확인해 주세요.');
    edits[id]={title:edit.title,subtitle:edit.subtitle,content:edit.content,source:edit.source,
      ...(edit.appearance?{appearance:normalizeArticleAppearance(edit.appearance)}:{})};
  }
  const text=headText(h.rightImage);
  if(text!==null&&(text.length>80||text.split('\n').length>5))throw Error('오른쪽 문구는 5줄, 80자 이내로 입력해 주세요.');
  const rightImage=text===null?validateMastheadLogo(h.rightImage):HEAD_TEXT+text;
  for(const v of [h.leftPct,h.rightPct])if(v!==undefined&&(!Number.isInteger(v)||v<8||v>35))
    throw Error('신문 헤드의 이미지 너비를 확인해 주세요.');
  const logoDataUrl=validateMastheadLogo(h.logoDataUrl);
  const fonts:Record<string,number>={};
  for(const [id,size] of Object.entries(raw.fonts)){
    if(!allowedIds.has(id)||!Number.isInteger(size)||size<8||size>18)
      throw Error('기사 글자 크기는 8~18px 범위로 지정해 주세요.');
    fonts[id]=size;
  }
  const faces:Record<string,string>={};
  const ink:Record<string,string>={};
  const approvedFonts=new Set(['sans-serif','serif','Georgia','monospace','Noto Serif KR']);
  const approvedInk=new Set(['#111827','#1e3a8a','#7c2d12','#14532d','#6b21a8','#be123c']);
  for(const [id,font] of Object.entries(raw.faces||{})){
    if(!allowedIds.has(id)||!approvedFonts.has(font))throw Error('기사 글꼴을 확인해 주세요.');
    faces[id]=font;
  }
  for(const [id,color] of Object.entries(raw.ink||{})){
    if(!allowedIds.has(id)||!approvedInk.has(color))throw Error('기사 글자색을 확인해 주세요.');
    ink[id]=color;
  }
  const articleStyles:Record<string,ArticleFormatting>={};
  for(const [id,value] of Object.entries(raw.articleStyles||{})){
    if(!allowedIds.has(id)||!value||typeof value!=='object'||Array.isArray(value))
      throw Error('기사 서식 정보를 확인해 주세요.');
    const style=value as ArticleFormatting;
    if(['bold','italic','underline'].some(key=>{
      const v=style[key as keyof ArticleFormatting];
      return v!==undefined&&typeof v!=='boolean';
    })||(style.align!==undefined&&!['left','center','right'].includes(style.align))||
      (style.lineHeight!==undefined&&(!Number.isFinite(style.lineHeight)||
        style.lineHeight<1||style.lineHeight>2))||
      (style.paddingMm!==undefined&&(!Number.isInteger(style.paddingMm)||style.paddingMm<0||style.paddingMm>8)))
      throw Error('기사 굵게·기울임·밑줄·정렬·줄 간격 설정을 확인해 주세요.');
    articleStyles[id]={
      bold:style.bold===true,italic:style.italic===true,
      underline:style.underline===true,
      ...(style.align?{align:style.align}:{}),lineHeight:style.lineHeight||1.32,
      paddingMm:style.paddingMm??2
    };
  }
  const inlineMarks:Record<string,ArticleInlineMark[]>={};
  if(raw.inlineMarks!==undefined){
    if(!raw.inlineMarks||typeof raw.inlineMarks!=='object'||Array.isArray(raw.inlineMarks)||
      Object.keys(raw.inlineMarks).length>36)
      throw Error('기사의 부분 서식 설정을 확인해 주세요.');
    for(const [articleId,ranges] of Object.entries(raw.inlineMarks)){
      if(!allowedIds.has(articleId))throw Error('배치되지 않은 기사의 부분 서식은 저장할 수 없습니다.');
      inlineMarks[articleId]=validateArticleInlineMarks(ranges);
    }
  }
  const proofs:TypoPatches={};
  if(raw.proofs){
    if(Object.keys(raw.proofs).length>36)throw Error('오타 수정 기사 수가 너무 많습니다.');
    for(const [id,patches] of Object.entries(raw.proofs)){
      if(!allowedIds.has(id)||!Array.isArray(patches)||patches.length>16)
        throw Error('오타 수정 기록을 확인해 주세요.');
      for(const patch of patches){
        if(!patch||!Number.isInteger(patch.offset)||patch.offset<0||
          typeof patch.before!=='string'||patch.before.length<1||patch.before.length>30||
          typeof patch.after!=='string'||patch.after.length>30)
          throw Error('오타 수정은 짧은 낱말·문장부호만 가능합니다.');
      }
      proofs[id]=patches;
    }
  }
    const media:NonNullable<NewspaperDesign['media']>={};
  if(raw.media!==undefined){
    if(typeof raw.media!=='object'||raw.media===null||Array.isArray(raw.media)||
      Object.keys(raw.media).length>36)
      throw Error('기사 이미지 배치 정보가 올바르지 않습니다.');
    for(const [articleId,items] of Object.entries(raw.media)){
      if(!allowedIds.has(articleId)||typeof items!=='object'||items===null||
        Array.isArray(items)||Object.keys(items).length>5)
        throw Error('기사별 이미지 설정을 확인해 주세요.');
      const safe:Record<string,MediaPlacement>={};
      for(const [key,placement] of Object.entries(items)){
        if(!/^(photo|photo-2|chart-[A-Za-z0-9_-]{1,80})$/.test(key)||
          !placement||!Number.isInteger(placement.width)||
          placement.width<25||placement.width>100||
          !['left','right'].includes(placement.align)||
          !Number.isInteger(placement.order)||placement.order<0||placement.order>10)
          throw Error('이미지 위치·폭·순서 값이 올바르지 않습니다.');
        if(placement.flow!==undefined&&placement.flow!=='ROW'&&placement.flow!=='WRAP')throw Error('그림과 글 배치를 확인해 주세요.');
        const {afterParagraph}=placement;
        if(afterParagraph!==undefined&&(!Number.isInteger(afterParagraph)||afterParagraph<0||afterParagraph>100001))
          throw Error('그림의 문단 위치를 확인해 주세요.');
        safe[key]={width:placement.width,align:placement.align,order:placement.order,...checkedAnchor(placement),
          ...(afterParagraph!==undefined?{afterParagraph}:{}),...(placement.flow?{flow:placement.flow}:{})};
      }
      media[articleId]=safe;
    }
  }
  return {...(Object.keys(edits).length?{edits}:{}),masthead:{...(rightImage?{rightImage}:{}),...(h.leftPct?{leftPct:h.leftPct}:{}),...(h.rightPct?{rightPct:h.rightPct}:{}),paperTitle:title,date:h.date,publishers:h.publishers,
    kicker:h.kicker,tagline:h.tagline,accent:h.accent,
    background:h.background,align:h.align,titleSize:h.titleSize,
    ...(h.headerHeightPct!==undefined?{headerHeightPct:h.headerHeightPct}:{}),logoDataUrl},fonts,media,faces,ink,proofs,
    ...(Object.keys(inlineMarks).length?{inlineMarks}:{}),
    ...(Object.keys(articleStyles).length?{articleStyles}:{})};
}

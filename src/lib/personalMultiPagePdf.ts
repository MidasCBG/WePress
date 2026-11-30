/** Phase 3: export the exact persisted print-page DOM as one ordered PDF.
 * Never use unsaved editor canvas state. Caller mounts the same print sheet
 * and performs font/image loading + overflow preflight before invoking.
 */
import {toJpeg} from 'html-to-image';
import {jsPDF} from 'jspdf';
import type {NewspaperPaperSize} from '../PersonalPrintablePage';

export function orderedPrintableSheets(root:HTMLElement):HTMLElement[]{
  const sheets=Array.from(root.querySelectorAll<HTMLElement>(
    '.wepress-print-sheet[data-sheet-page]'));
  if(sheets.length<1||sheets.length>3)
    throw Error('PDF로 저장할 신문 지면은 1~3면이어야 합니다.');
  const unique=new Set<number>();
  const ordered=sheets.map(sheet=>{
    const page=Number(sheet.dataset.sheetPage);
    if(!Number.isInteger(page)||page<1||page>3||unique.has(page))
      throw Error('중복되거나 잘못된 신문 지면 번호가 있습니다.');
    unique.add(page);
    return {sheet,page};
  }).sort((a,b)=>a.page-b.page);
  if(ordered.some((entry,index)=>entry.page!==index+1))
    throw Error('신문 지면 번호가 연속되지 않습니다. 1면부터 다시 확인해 주세요.');
  return ordered.map(x=>x.sheet);
}

export const pdfPageDimensions={
  A4:{width:210,height:297},A3:{width:297,height:420}
} as const;

/** A moderate export DPI keeps a three-page PDF practical in a Chromebook. */
export const PDF_EXPORT_DPI=150;
export async function exportNewspaperSheetsPdf(
  root:HTMLElement,paperSize:NewspaperPaperSize,filename:string,
  encode:typeof toJpeg=toJpeg
):Promise<number>{
  const sheets=orderedPrintableSheets(root);
  if(paperSize!=='A4'&&paperSize!=='A3')throw Error('지원하지 않는 신문 용지 크기입니다.');
  const page=pdfPageDimensions[paperSize];
  const pdf=new jsPDF({orientation:'portrait',unit:'mm',
    format:[page.width,page.height],compress:true});
  for(let i=0;i<sheets.length;i++){
    if(i)pdf.addPage([page.width,page.height],'portrait');
    const image=await encode(sheets[i],{
      pixelRatio:PDF_EXPORT_DPI/96,quality:0.9,backgroundColor:'#ffffff',
      cacheBust:false,skipAutoScale:true
    });
    pdf.addImage(image,'JPEG',0,0,page.width,page.height);
  }
  const safe=String(filename||'WePress-신문').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,80);
  pdf.save(safe+'-'+paperSize+'-'+sheets.length+'면.pdf');
  return sheets.length;
}

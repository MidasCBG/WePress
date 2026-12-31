import {toCanvas} from 'html-to-image';
import {doc,getDocFromServer,runTransaction} from 'firebase/firestore';
import type {TeacherFirestore} from './personalFirestore';
import {readyForOutput} from './personalPrintPreflight';

// Keep the layout revision separate from the published newspaper version.
// Earlier snapshots painted the paper white, even for coloured editions.
const renderer=2;
export const coverRecord=(version:number,image:string)=>({version,renderer,image});
const limit=50*1024;
const valid=(value:unknown):value is string=>typeof value==='string'&&value.length<=limit&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(value);
export const coverRef=(ctx:TeacherFirestore,id:string)=>doc(ctx.db,'teachers',ctx.uid,'paperCovers',id);

// Bound even the base64 representation so that busy pages cannot inflate the archive.
export async function renderCover(root:HTMLElement){
  const sheet=root.querySelector<HTMLElement>('.wepress-print-sheet[data-sheet-page="1"]');
  if(!sheet||!sheet.offsetWidth)throw Error('첫 면을 찾을 수 없습니다.');
  await readyForOutput(sheet);
  const canvas=await toCanvas(sheet,{pixelRatio:420/sheet.offsetWidth,cacheBust:false});
  for(const quality of [.86,.76,.65,.5,.35]){
    const image=canvas.toDataURL('image/jpeg',quality);
    if(valid(image))return image;
  }
  throw Error('첫 면 이미지를 줄이지 못했습니다.');
}

// Synthetic keys stay in this browser. They are never requested over the network.
const cacheName='wepress-covers-v1';
const key=(ctx:TeacherFirestore,id:string,version:number)=>
  new URL([ctx.projectId,ctx.uid,id,String(version)].map(encodeURIComponent).join('/'),new URL('./.wepress-covers/',location.href)).href;
export async function cacheCover(ctx:TeacherFirestore,id:string,version:number,image:string){
  try{
    const cache=await caches.open(cacheName);
    await cache.put(key(ctx,id,version),new Response(image,{headers:{'X-WePress-Renderer':String(renderer)}}));
    const entries=await cache.keys();
    await Promise.all(entries.slice(0,Math.max(0,entries.length-100)).map(entry=>cache.delete(entry)));
  }catch{/* Private browsing or a full cache never blocks publication. */}
}
export async function forgetCover(ctx:TeacherFirestore,id:string,version:number){
  try{await (await caches.open(cacheName)).delete(key(ctx,id,version));}catch{}
}
export async function readCover(ctx:TeacherFirestore,id:string,version:number){
  try{
    const hit=await (await caches.open(cacheName)).match(key(ctx,id,version));
    const value=hit?.headers.get('X-WePress-Renderer')===String(renderer)?await hit.text():null;
    if(valid(value))return value;
  }catch{/* The teacher's private copy remains available. */}
  const snap=await getDocFromServer(coverRef(ctx,id));
  const image=snap.get('image');
  if(snap.get('renderer')!==renderer||snap.get('version')!==version||!valid(image))return null;
  void cacheCover(ctx,id,version,image);
  return image;
}

export async function saveLegacyCover(ctx:TeacherFirestore,id:string,version:number,image:string){
  await runTransaction(ctx.db,async tx=>{
    const paper=await tx.get(doc(ctx.db,'teachers',ctx.uid,'newspapers',id));
    if(paper.get('status')!=='PUBLISHED'||Number(paper.get('version')||1)!==version)
      throw Error('신문사 목록을 새로고침해 주세요.');
    tx.set(coverRef(ctx,id),coverRecord(version,image));
  });
  void cacheCover(ctx,id,version,image);
}

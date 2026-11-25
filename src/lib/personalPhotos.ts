/**
 * A deliberately small single-photo preview stored in Firestore.
 * This avoids requiring the paid Firebase Cloud Storage plan for the free
 * classroom prototype. Original-resolution assets need a separate secure
 * Drive/server workflow; never embed large photos in newspaper documents.
 */
import {doc,getDocFromServer,setDoc,deleteDoc,serverTimestamp} from 'firebase/firestore';
import type {StudentPersonalContext} from './personalStudent';
import type {TeacherFirestore} from './personalFirestore';

export const MAX_IMAGE_DATA_URL_CHARS=180000;
const SUPPORTED_TYPES=new Set(['image/jpeg','image/png','image/webp']);

function imageRef(db:StudentPersonalContext['db'],uid:string,paperId:string,studentUid:string){
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(paperId)||!/^[A-Za-z0-9_-]{1,128}$/.test(studentUid))
    throw Error('기사 또는 사진 식별자가 올바르지 않습니다.');
  return doc(db,'teachers',uid,'newspapers',paperId,'articleImages',studentUid);
}

export function validatePreviewImageData(dataUrl:string):void{
  if(typeof dataUrl!=='string'||dataUrl.length>MAX_IMAGE_DATA_URL_CHARS||
     !/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+={0,2}$/.test(dataUrl))
    throw Error('사진은 JPEG 미리보기 180,000자 이하여야 합니다.');
}

/** Strip original metadata/EXIF and downscale in browser to a bounded JPEG. */
export async function compressArticlePhoto(file:File):Promise<string>{
  if(!SUPPORTED_TYPES.has(file.type))throw Error('JPEG, PNG, WebP 사진만 첨부할 수 있습니다.');
  if(file.size===0||file.size>10*1024*1024)
    throw Error('원본 사진은 10MB 이하만 처리할 수 있습니다.');
  const bitmap=await createImageBitmap(file).catch(()=>{
    throw Error('사진을 해석하지 못했습니다. 다른 이미지로 시도해 주세요.');
  });
  try{
    let dimension=960;
    for(let attempt=0;attempt<7;attempt++){
      const scale=Math.min(1,dimension/Math.max(bitmap.width,bitmap.height));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));
      canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      const context=canvas.getContext('2d');
      if(!context)throw Error('사진 처리 기능을 사용할 수 없습니다.');
      context.fillStyle='#ffffff';
      context.fillRect(0,0,canvas.width,canvas.height);
      context.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const dataUrl=canvas.toDataURL('image/jpeg',0.74);
      if(dataUrl.length<=MAX_IMAGE_DATA_URL_CHARS){
        validatePreviewImageData(dataUrl);
        return dataUrl;
      }
      dimension=Math.round(dimension*0.78);
    }
    throw Error('사진을 충분히 줄일 수 없습니다. 더 작은 사진을 사용해 주세요.');
  }finally{
    bitmap.close();
  }
}

export async function getMyArticlePhoto(ctx:StudentPersonalContext):Promise<string|null>{
  const snap=await getDocFromServer(imageRef(ctx.db,ctx.link.teacherUid,ctx.paperId,ctx.uid));
  return snap.exists()&&typeof snap.data().dataUrl==='string'?snap.data().dataUrl:null;
}
export async function saveMyArticlePhoto(ctx:StudentPersonalContext,dataUrl:string):Promise<void>{
  validatePreviewImageData(dataUrl);
  await setDoc(imageRef(ctx.db,ctx.link.teacherUid,ctx.paperId,ctx.uid),{
    dataUrl,updatedAt:serverTimestamp()
  });
}
export async function deleteMyArticlePhoto(ctx:StudentPersonalContext):Promise<void>{
  await deleteDoc(imageRef(ctx.db,ctx.link.teacherUid,ctx.paperId,ctx.uid));
}

export type ArticlePhoto={articleId:string;dataUrl:string};
export async function listTeacherArticlePhotos(
  ctx:TeacherFirestore,paperId:string
):Promise<ArticlePhoto[]>{
  const {getDocs,collection}=await import('firebase/firestore');
  const snaps=await getDocs(collection(ctx.db,'teachers',ctx.uid,'newspapers',paperId,'articleImages'));
  return snaps.docs.map(s=>({articleId:s.id,dataUrl:s.data().dataUrl}))
    .filter(x=>typeof x.dataUrl==='string' && x.dataUrl.startsWith('data:image/jpeg;base64,'));
}

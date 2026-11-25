/**
 * Secondary four-digit newspaper check after claiming a high-entropy student
 * invitation. This is a classroom confirmation, NOT authentication.
 * Never authorize writes based on the four-digit code alone.
 */
import {doc,getDocFromServer} from 'firebase/firestore';
import type {StudentPersonalContext} from './personalStudent';

export function normalizeNewspaperCode(raw:string):string{
  const value=raw.trim();
  if(!/^\d{4}$/.test(value))throw Error('신문사 코드를 숫자 4자리로 입력해 주세요.');
  return value;
}

/**
 * A student may read a code index entry only if its mapped newspaper is the
 * one they have already been authorized to access by Firestore Rules.
 */
export async function confirmStudentNewspaperCode(
  ctx:StudentPersonalContext,entered:string
):Promise<boolean>{
  const code=normalizeNewspaperCode(entered);
  try{
    const record=await getDocFromServer(doc(ctx.db,'teachers',ctx.link.teacherUid,
      'newspaperCodes',code));
    return record.exists()&&record.data().newspaperId===ctx.paperId;
  }catch(error:any){
    if(error?.code==='permission-denied'||error?.code==='not-found')return false;
    throw error;
  }
}

/** Pure newspaper reentry checks shared by browser code and Node tests.
 * The caller must first verify the Firestore documents with their rules.
 */
export function resolveNewspaperCode(
  code:string,
  link:Record<string,unknown>|null,
  folderId:string
):string{
  if(!/^[0-9]{4}$/.test(code))throw Error('신문사 코드는 숫자 4자리입니다.');
  if(!link||link.classFolderId!==folderId)
    throw Error('이 학급에서 사용할 수 있는 신문사 코드가 아닙니다. 선생님께 현재 코드를 확인해 주세요.');
  if(link.status==='PUBLISHED')throw Error('이미 발간한 신문입니다. 새 신문사 코드를 입력해 주세요.');
  const id=typeof link.newspaperId==='string'?link.newspaperId:'';
  if(!id)throw Error('이 코드에 연결된 신문사가 없습니다. 선생님께 확인해 주세요.');
  return id;
}
export function canContinuePaper(status:unknown){
  if(status==='PUBLISHED'||status==='ARCHIVED'||status==='DELETED')return false;
  if(status==='WRITING'||status==='EDITING'||status==='REVIEW'||status==='REVISION')return true;
  throw Error('신문 진행 상태를 확인할 수 없습니다. 선생님께 배정을 확인해 주세요.');
}
export function verifyReturningPaperAccess(
  record:Record<string,unknown>|null,
  paperId:string,
  now=Date.now()
):void{
  if(!record)return; // New enrolment still requires teacher-approved room and code.
  if(record.active!==true)
    throw Error('선생님이 기존 신문사 접근을 종료했습니다. 새로운 신문사 배정을 요청해 주세요.');
  if(record.newspaperId!==paperId)
    throw Error('이 학생은 이미 다른 신문사에 배정되어 있습니다. 선생님께 배정 변경을 요청해 주세요.');
  const expiresAt=record.expiresAt;
  if(expiresAt&&typeof (expiresAt as {toMillis?:()=>number}).toMillis==='function'&&
    (expiresAt as {toMillis:()=>number}).toMillis()<=now)
    throw Error('이전 신문사 입장 권한이 만료되었습니다. 선생님께 접근 기간 연장을 요청해 주세요.');
}

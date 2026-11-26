/** Two-sided editor-transfer handshake. A request never changes the editor.
 * Acceptance atomically updates both the editor assignment and the request.
 */
import {doc,runTransaction,serverTimestamp,Timestamp} from 'firebase/firestore';
import type {StudentPersonalContext} from './personalStudent';
export type EditorTransferRequest={
  fromUid:string;toUid:string;fromName:string;toName:string;
  status:'PENDING'|'ACCEPTED'|'DECLINED';
  createdAt?:Timestamp;respondedAt?:Timestamp;
};
const transferRef=(ctx:StudentPersonalContext)=>
  doc(ctx.db,'teachers',ctx.link.teacherUid,'editorTransferRequests',ctx.paperId);
const assignmentRef=(ctx:StudentPersonalContext)=>
  doc(ctx.db,'teachers',ctx.link.teacherUid,'editorAssignments',ctx.paperId);
const validName=(value:string)=>value.trim().slice(0,40);
export async function requestEditorTransfer(ctx:StudentPersonalContext,
  toUid:string,fromName:string,toName:string):Promise<void>{
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(toUid)||toUid===ctx.uid)
    throw Error('권한을 넘겨받을 친구를 선택해 주세요.');
  const sender=validName(fromName),recipient=validName(toName);
  if(!sender||!recipient)throw Error('학생 이름을 확인한 후 다시 시도해 주세요.');
  await runTransaction(ctx.db,async tx=>{
    const [assignment,current]=await Promise.all([
      tx.get(assignmentRef(ctx)),tx.get(transferRef(ctx))
    ]);
    if(!assignment.exists()||assignment.data().editorUid!==ctx.uid)
      throw Error('현재 편집장만 이양을 요청할 수 있습니다.');
    if(current.exists()&&current.data().status==='PENDING')
      throw Error('다른 친구의 수락을 기다리는 요청이 있습니다.');
    tx.set(transferRef(ctx),{
      fromUid:ctx.uid,toUid,fromName:sender,toName:recipient,
      status:'PENDING',createdAt:serverTimestamp()
    });
  });
}
export async function answerEditorTransfer(ctx:StudentPersonalContext,
  accept:boolean):Promise<void>{
  await runTransaction(ctx.db,async tx=>{
    const [request,assignment]=await Promise.all([
      tx.get(transferRef(ctx)),tx.get(assignmentRef(ctx))
    ]);
    if(!request.exists()||request.data().status!=='PENDING'||
       request.data().toUid!==ctx.uid)
      throw Error('수락할 편집장 권한 요청이 없습니다.');
    if(!assignment.exists()||assignment.data().editorUid!==request.data().fromUid)
      throw Error('편집장이 변경되어 이 요청은 처리할 수 없습니다.');
    tx.update(transferRef(ctx),{
      status:accept?'ACCEPTED':'DECLINED',
      respondedAt:serverTimestamp()
    });
    if(accept){
      tx.update(assignmentRef(ctx),{
        editorUid:ctx.uid,editingUntil:Timestamp.fromMillis(0),
        updatedAt:serverTimestamp()
      });
    }
  });
}

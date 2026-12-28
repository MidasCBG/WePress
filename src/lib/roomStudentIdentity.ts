/** Enrollment names identify possible duplicates, not proof of identity.
 * Different Firebase UIDs never acquire one another's articles from names
 * or the four-digit newspaper code.
 */
export type RoomIdentityCandidate={uid:string;name:string;classNum:number;status:string};
// The existing directory accepts only a 40-character name field. Use a
// canonical roster label in both projects without changing deployed rules.
export function numberedStudent(number:string,name:string){
  const digits=number.trim();
  if(!/^\d{1,2}$/.test(digits)||Number(digits)<1)throw Error('학생 번호를 1~99 사이로 입력해 주세요.');
  const cleaned=name.trim().normalize('NFC');
  if(!cleaned||cleaned.length>36)throw Error('학생 이름을 1~36자로 입력해 주세요.');
  return Number(digits)+'번 '+cleaned;
}
export function studentNumber(label:string){
  return /^([1-9]\d?)번 .+/.exec(label)?.[1]||'';
}
export const rosterKey=(row:Pick<RoomIdentityCandidate,'classNum'|'name'>)=>
  row.classNum+':'+(studentNumber(row.name)?'number:'+studentNumber(row.name):'name:'+row.name.trim().normalize('NFC'));
export function conflictsWithExistingStudent<T extends RoomIdentityCandidate>(
  records:T[],candidate:RoomIdentityCandidate
):T[]{
  return records.filter(other=>other.uid!==candidate.uid&&
    other.status!=='LEFT'&&other.status!=='BLOCKED'&&rosterKey(other)===rosterKey(candidate));
}

/** Show a previously signed-out device only when a matching student requests a move.
 * Do not return inactive rows to the visible classroom roster. */
export function waitingWithPrevious<T extends RoomIdentityCandidate&{personalUid:string|null}>(rows:T[]){
  const visible=visibleRoomMembers(rows);
  return visible.map(row=>{
    if(row.status!=='WAITING'||!studentNumber(row.name))return row;
    const prior=rows.filter(s=>s.uid!==row.uid&&s.personalUid&&s.status==='LEFT'&&
      s.classNum===row.classNum&&s.name===row.name);
    return prior.length?{...row,previous:prior}:row;
  });
}

/** A roster is a list of current memberships, not a permanent audit log.
 * Leaving or being blocked preserves documents and reporter work while
 * removing that UID from the teacher's active waiting-room display.
 */
export function visibleRoomMembers<T extends {status:string}>(records:T[]):T[]{
  return records.filter(row=>row.status!=='LEFT'&&row.status!=='BLOCKED');
}

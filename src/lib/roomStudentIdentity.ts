/** Enrollment names identify possible duplicates, not proof of identity.
 * Different Firebase UIDs never acquire one another's articles from names
 * or the four-digit newspaper code.
 */
export type RoomIdentityCandidate={uid:string;name:string;classNum:number;status:string};
const key=(row:RoomIdentityCandidate)=>row.classNum+':'+row.name.trim().normalize('NFC');
export function conflictsWithExistingStudent(
  records:RoomIdentityCandidate[],candidate:RoomIdentityCandidate
):RoomIdentityCandidate[]{
  return records.filter(other=>other.uid!==candidate.uid&&
    other.status!=='LEFT'&&other.status!=='BLOCKED'&&key(other)===key(candidate));
}

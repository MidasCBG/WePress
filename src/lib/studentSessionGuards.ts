/** A cached student name is display-only, never authority.
 * On refresh, three independent identities must still agree:
 * the tab's original UID, Firebase's authenticated UID and the
 * UID/name returned by the student's private server registration.
 */
export function canRestoreStudent(
  saved:{uid:string;name:string},
  authUid:string|null,
  tabBoundUid:string,
  registered:{uid:string;name:string}|null
):boolean{
  return !!authUid && (!tabBoundUid||tabBoundUid===saved.uid)
    && authUid===saved.uid
    && !!registered
    && registered.uid===saved.uid
    && registered.name===saved.name;
}

/** Editorial proofing: bounded typo substitutions, never delete entire paragraphs.
 * Each patch is applied in sequence to the *current* corrected text. The
 * original journalist-owned article stays unchanged until teacher review.
 */
export type TypoPatch={offset:number;before:string;after:string};
export type TypoPatches=Record<string,TypoPatch[]>;
const newlines=(s:string)=>(s.match(/\n/g)||[]).length;
export function applyTypoPatches(text:string,patches:TypoPatch[]=[]):string{
  if(!Array.isArray(patches)||patches.length>16)throw Error('오타 수정은 기사당 16회까지 가능합니다.');
  let value=text;
  for(const patch of patches){
    if(!patch||!Number.isInteger(patch.offset)||patch.offset<0||
      typeof patch.before!=='string'||typeof patch.after!=='string'||
      patch.before.length<1||patch.before.length>30||patch.after.length>30||
      Math.abs(patch.before.length-patch.after.length)>3||
      newlines(patch.before)!==newlines(patch.after)||
      patch.before===patch.after||
      value.slice(patch.offset,patch.offset+patch.before.length)!==patch.before)
      throw Error('원문에서 짧은 오타만 고칠 수 있습니다. 문장 축약·이동은 기자에게 수정 요청해 주세요.');
    value=value.slice(0,patch.offset)+patch.after+value.slice(patch.offset+patch.before.length);
  }
  return value;
}
export function createTypoPatch(before:string,after:string):TypoPatch{
  if(before===after)throw Error('수정한 내용이 없습니다.');
  let left=0;
  while(left<before.length&&left<after.length&&before[left]===after[left])left++;
  let suffix=0;
  while(suffix<before.length-left&&suffix<after.length-left&&
    before[before.length-1-suffix]===after[after.length-1-suffix])suffix++;
  const source=before.slice(left,before.length-suffix);
  const replacement=after.slice(left,after.length-suffix);
  const patch={offset:left,before:source,after:replacement};
  // Deletion cannot be empty? a real typo may insert, use adjacent char.
  if(!patch.before && left>0){
    patch.offset=left-1;patch.before=before[left-1];patch.after=before[left-1]+replacement;
  }
  applyTypoPatches(before,[patch]);
  return patch;
}

/** Read-only display never crashes when a teacher has since revised the original.
 * A stale proof is ignored; the teacher must refresh and approve the new text.
 */
export function displayTypoPatches(text:string,patches:TypoPatch[]=[]):string{
  try{return applyTypoPatches(text,patches);}
  catch{return text;}
}

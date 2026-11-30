/**
 * Student article draft and image helpers.
 * Local copy is scoped to an individual browser origin, newspaper and student;
 * it is not a substitute for server persistence.
 */
export const ARTICLE_IMAGE_MAX_BYTES = 950_000;
export const ARTICLE_REQUEST_MAX_CHARS = 2_850_000;

export const draftKey = (schoolId: string, newspaperId: string, studentId: string) =>
  'wepress:article-draft:v2:' + [schoolId, newspaperId, studentId].map(encodeURIComponent).join(':');

export function loadStudentDraft(key: string) {
  try {
    const value = localStorage.getItem(key);
    const obj = value && JSON.parse(value);
    if (!obj || obj.format !== 'wepress-draft-v2') return null;
    return obj;
  } catch { return null; }
}

export function saveStudentDraft(key: string, draft: any) {
  try {
    localStorage.setItem(key, JSON.stringify({
      format: 'wepress-draft-v2', updatedAt: new Date().toISOString(), ...draft
    }));
    return true;
  } catch { return false; }
}

export function clearStudentDraft(key: string) {
  try { localStorage.removeItem(key); } catch { /* browser storage disabled */ }
}

export function approximateRequestLength(article: any) {
  return JSON.stringify({article}).length;
}

/** Convert to JPEG data URL under 950 KB, bounded by 1600px long edge. */
export async function compressArticleImage(file: Blob): Promise<string> {
  if (!file?.type?.startsWith('image/')) throw Error('이미지 파일을 선택해 주세요.');
  if (file.size > 20_000_000) throw Error('20MB를 초과하는 사진은 불러올 수 없습니다. 먼저 사진 크기를 줄여주세요.');
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) throw Error('지원되지 않는 이미지 형식입니다. JPG 또는 PNG를 사용해 주세요.');
  try {
    let ratio = Math.min(1, 1600 / Math.max(img.width, img.height));
    for(let attempt = 0; attempt < 8; attempt++) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * ratio));
      canvas.height = Math.max(1, Math.round(img.height * ratio));
      const ctx = canvas.getContext('2d', {alpha:false});
      if(!ctx) throw Error('이미지 편집 기능을 사용할 수 없습니다.');
      ctx.fillStyle='#ffffff';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      const quality = Math.max(.48, .84 - attempt*.05);
      const data = canvas.toDataURL('image/jpeg',quality);
      const bytes = Math.floor((data.length-data.indexOf(',')-1)*3/4);
      if(bytes <= ARTICLE_IMAGE_MAX_BYTES) return data;
      ratio *= .82;
    }
    throw Error('이미지를 저장 가능한 크기로 줄이지 못했습니다. 다른 사진을 선택해 주세요.');
  } finally {
    img.close?.();
  }
}

export function downloadStudentDraft(draft: any) {
  const payload = {format:'wepress-student-backup-v1', savedAt:new Date().toISOString(),
    schoolId:draft.schoolId,newspaperId:draft.newspaperId,
    title:draft.title||'',subtitle:draft.subtitle||'',content:draft.content||'',appearance:draft.appearance||null,
    inlineMarks:draft.inlineMarks||[],paragraphAlignments:draft.paragraphAlignments||[],
    imageData:draft.imageData||null,chartAttachment:draft.chartAttachment||null};
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
  const link=document.createElement('a');
  const url=URL.createObjectURL(blob);
  link.href=url;link.download='WePress_내기사_작업본.json';
  document.body.appendChild(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export async function parseStudentBackup(file: File, schoolId: string) {
  if(!file || file.size > 2_000_000)throw Error('2MB 이하의 WePress 작업본만 열 수 있습니다.');
  const raw=JSON.parse(await file.text());
  if(raw.format !== 'wepress-student-backup-v1' || raw.schoolId !== schoolId)
    throw Error('해당 학교에서 저장한 WePress 기사 작업본이 아닙니다.');
  if(typeof raw.content!=='string' || raw.content.length>12000 || typeof raw.title!=='string' || raw.title.length>200)
    throw Error('작업본 내용이 올바르지 않습니다.');
  if(raw.imageData && (typeof raw.imageData!=='string' || raw.imageData.length>1_400_000))
    throw Error('첨부 이미지가 너무 큽니다.');
  return raw;
}

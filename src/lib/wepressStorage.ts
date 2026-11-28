/** WePress editable project backups and image exports. No mock-success messages. */
export const BACKUP_FORMAT = 'wepress-editable';
export const BACKUP_VERSION = 1;

const safeFilename = (name: string) =>
  (name || '신문사').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 80);

export function createBackup(newspaper: any, db: any) {
  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_VERSION,
    savedAt: new Date().toISOString(),
    source: 'WePress',
    schoolId: newspaper.schoolId,
    newspaper: JSON.parse(JSON.stringify(newspaper)),
    articles: (db.articles || []).filter((article: any) => article.newspaperId === newspaper.id)
      .map((article: any) => JSON.parse(JSON.stringify(article))),
    surveys: (db.surveys || []).filter((survey: any) => survey.newspaperId === newspaper.id)
      .map((survey: any) => JSON.parse(JSON.stringify(survey))),
  };
}

export function validateBackup(input: any, schoolId: string) {
  if (!input || input.format !== BACKUP_FORMAT || input.formatVersion !== BACKUP_VERSION ||
      !input.newspaper || !Array.isArray(input.articles) || !Array.isArray(input.surveys)) {
    throw Error('WePress에서 만든 편집 가능한 프로젝트 파일(.json)이 아닙니다.');
  }
  if (input.schoolId !== schoolId || input.newspaper.schoolId !== schoolId) {
    throw Error('다른 학교의 신문사 파일은 현재 학교로 불러올 수 없습니다.');
  }
  if (typeof input.newspaper.id !== 'string' || typeof input.newspaper.title !== 'string' ||
      !Array.isArray(input.newspaper.layoutItems) || !Array.isArray(input.newspaper.members)) {
    throw Error('프로젝트에 필요한 편집 정보가 올바르지 않습니다.');
  }
  if (JSON.stringify(input).length > 15_000_000) throw Error('파일 크기가 허용 범위를 초과했습니다.');
  return input;
}

export function mergeBackup(db: any, backup: any, newspaperId: string) {
  const original=db.newspapers.find((n:any)=>n.id===newspaperId);
  if(!original)throw Error('현재 신문사를 찾지 못했습니다.');
  // Import ONLY editable content. Never overwrite membership, access codes, school, owner or publication decisions.
  const articleIdMap=new Map<string,string>();
  for(const a of backup.articles) articleIdMap.set(a.id, 'ART-'+crypto.randomUUID());
  const edit = {
    ...original,
    styleId:backup.newspaper.styleId,
    paperId:backup.newspaper.paperId,
    fontColor:backup.newspaper.fontColor,
    publishDate:backup.newspaper.publishDate,
    layoutItems:backup.newspaper.layoutItems.map((i:any)=>({
      ...i,id:'LAY-'+crypto.randomUUID(),articleId:articleIdMap.get(i.articleId)||i.articleId
    }))
  };
  const articles = backup.articles.map((item: any) => ({
    ...item,id:articleIdMap.get(item.id),newspaperId
  }));
  const surveys = []; // Do not import student survey identities or responses into a different class.
  return {
    ...db,
    newspapers: db.newspapers.map((n: any) => n.id === newspaperId ? edit : n),
    articles: [...db.articles.filter((a: any) => a.newspaperId !== newspaperId), ...articles],
    surveys: db.surveys, // School survey replies are not replaced by an example layout backup.
  };
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadEditable(backup: any) {
  const name = safeFilename(backup.newspaper.title);
  const blob = new Blob([JSON.stringify(backup, null, 2)], {type:'application/json;charset=utf-8'});
  downloadBlob(blob, `WePress_${name}_편집본.json`);
}

export async function downloadNewspaperImage(element: HTMLElement, name: string, format: 'png' | 'pdf') {
  if (!element) throw Error('신문 지면을 찾지 못했습니다.');
  const {toPng} = await import('html-to-image');
  const data = await toPng(element, {
    pixelRatio: 2,
    cacheBust: true,
    backgroundColor: '#ffffff',
    filter(node: HTMLElement) { return node?.dataset?.noExport !== 'true'; }
  });
  if (format === 'png') {
    const response = await fetch(data);
    downloadBlob(await response.blob(), `WePress_${safeFilename(name)}.png`);
  } else {
    const {jsPDF} = await import('jspdf');
    const pdf = new jsPDF({orientation:'portrait', unit:'px', format:[element.offsetWidth,element.offsetHeight]});
    pdf.addImage(data,'PNG',0,0,element.offsetWidth,element.offsetHeight);
    pdf.save(`WePress_${safeFilename(name)}.pdf`);
  }
}

declare global {
  interface Window { google?: any; }
}

const CLIENT_ID = import.meta.env?.VITE_GOOGLE_CLIENT_ID || '';

export function requestDriveToken(): Promise<string> {
  if (!CLIENT_ID) return Promise.reject(Error('Google OAuth 클라이언트 ID 설정이 필요합니다.'));
  if (!window.google?.accounts?.oauth2) return Promise.reject(Error('Google 인증 스크립트가 로드되지 않았습니다.'));
  return new Promise((resolve,reject) => {
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: 'openid email profile https://www.googleapis.com/auth/drive.file',
      callback: (result: any) => {
        if (result?.error || !result?.access_token) return reject(Error('Google Drive 접근 권한을 얻지 못했습니다.'));
        resolve(result.access_token);
      },
      error_callback: () => reject(Error('Google Drive 인증 창이 닫히거나 차단되었습니다.'))
    });
    tokenClient.requestAccessToken({prompt:'consent'});
  });
}

async function driveRequest(url: string, token: string, init: RequestInit = {}) {
  const response = await fetch(url,{
    ...init, headers:{Authorization:`Bearer ${token}`,...(init.headers || {})}
  });
  if(!response.ok){
    const error = await response.json().catch(()=>null);
    throw Error(error?.error?.message || `Google Drive 요청 실패 (HTTP ${response.status})`);
  }
  return response;
}

export async function saveDriveBackup(backup:any, token:string) {
  const boundary = 'wepress_' + crypto.randomUUID().replaceAll('-','');
  const metadata = {
    name:`WePress_${safeFilename(backup.newspaper.title)}_${new Date().toISOString().slice(0,10)}.json`,
    mimeType:'application/json',
    appProperties:{wepress:'editable',version:String(BACKUP_VERSION)}
  };
  const payload = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(backup)}\r\n--${boundary}--`;
  const r=await driveRequest('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',token,{
    method:'POST',headers:{'Content-Type':`multipart/related; boundary=${boundary}`},body:payload
  });
  return r.json();
}

export async function listDriveBackups(token:string) {
  const q="mimeType = 'application/json' and trashed = false and appProperties has { key='wepress' and value='editable' }";
  const url='https://www.googleapis.com/drive/v3/files?q='+encodeURIComponent(q)+'&fields='+encodeURIComponent('nextPageToken,files(id,name,createdTime)')+'&pageSize=100';
  const r=await driveRequest(url,token);
  return (await r.json()).files || [];
}

export async function loadDriveBackup(id:string,token:string) {
  const r=await driveRequest('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(id)+'?alt=media',token);
  return r.json();
}

/**
 * Firebase Cloud Function school directory client.
 * NEIS secret remains on the Firebase server; the browser only sends a
 * public school-name search query. No Cloudflare classroom or school API.
 */
const SCHOOL_SEARCH_URL=String(import.meta.env.VITE_WEPRESS_SCHOOL_SEARCH_URL||'').trim();
export type NeisSchool={
  id:string;name:string;region:string;office:string;
  officeCode:string;schoolCode:string;type:string;
};
export async function searchSchoolsFirebase(query:string,signal?:AbortSignal):Promise<{schools:NeisSchool[]}>{
  const name=query.trim().replace(/\s+/g,' ');
  if(name.length<2)return {schools:[]};
  if(name.length>50)throw Error('학교 이름은 50자 이내로 입력해 주세요.');
  if(!/^https:\/\//i.test(SCHOOL_SEARCH_URL))
    throw Error('Firebase 학교 검색 기능이 아직 연결되지 않았습니다. 관리자에게 학교 검색 함수 배포를 요청해 주세요.');
  const url=new URL(SCHOOL_SEARCH_URL);
  url.searchParams.set('name',name);
  const response=await fetch(url.toString(),{method:'GET',signal,cache:'no-store'});
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw Error(typeof data?.error==='string'?data.error:'학교 검색 오류 (HTTP '+response.status+')');
  if(!Array.isArray(data?.schools))throw Error('Firebase 학교 검색 응답이 올바르지 않습니다.');
  return {schools:data.schools.filter((school:unknown)=>{
    const item=school as NeisSchool;
    return item&&typeof item.id==='string'&&typeof item.name==='string';
  })};
}

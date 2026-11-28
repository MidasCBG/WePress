/**
 * School-name search uses the existing free Cloudflare NEIS proxy.
 * Only school metadata is requested; class rosters, students and newspapers
 * remain exclusively on Firebase. NEIS_API_KEY stays in the Worker secret.
 */
const API_BASE=String(import.meta.env.VITE_WEPRESS_NEIS_API_BASE_URL||'https://wepress-neis-api.whiteplus20.workers.dev')
  .trim().replace(/\/+$/,'');
export type NeisSchool={
  id:string;name:string;region:string;office:string;
  officeCode:string;schoolCode:string;type:string;
};
export async function searchSchoolsCloudflare(query:string,signal?:AbortSignal):Promise<{schools:NeisSchool[]}>{
  const name=query.trim().replace(/\s+/g,' ');
  if(name.length<2)return {schools:[]};
  if(name.length>50)throw Error('학교 이름은 50자 이내로 입력해 주세요.');
  if(!/^https:\/\//i.test(API_BASE))
    throw Error('학교 검색 서버 주소가 올바르지 않습니다.');
  const url=new URL(API_BASE+'/api/schools');
  url.searchParams.set('name',name);
  const response=await fetch(url.toString(),{method:'GET',signal});
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw Error(typeof data?.error==='string'?data.error:'학교 검색 오류 (HTTP '+response.status+')');
  if(!Array.isArray(data?.schools))throw Error('학교 검색 결과 형식이 올바르지 않습니다.');
  return {schools:data.schools.filter((school:unknown)=>{
    const item=school as NeisSchool;
    return item&&typeof item.id==='string'&&typeof item.name==='string';
  })};
}

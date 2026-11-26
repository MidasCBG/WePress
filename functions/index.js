'use strict';
const {onRequest}=require('firebase-functions/v2/https');
const {defineSecret}=require('firebase-functions/params');

const NEIS_API_KEY=defineSecret('NEIS_API_KEY');
const ORIGINS=['https://midascbg.github.io',/^http:\/\/localhost:\d+$/,/^http:\/\/127\.0\.0\.1:\d+$/];
const memo=new Map();
const TTL=24*60*60*1000;
const MAX_CACHE_ENTRIES=400;
const send=(response,status,body)=>response.status(status).set('Cache-Control','public, max-age=300').json(body);

function parseNeis(data){
  const rows=data?.schoolInfo?.[1]?.row;
  if(!rows){
    const result=data?.RESULT||data?.schoolInfo?.[0]?.head?.find(item=>item.RESULT)?.RESULT;
    if(result?.CODE==='INFO-200')return [];
    throw Error('NEIS_RESPONSE_ERROR:'+String(result?.CODE||'UNKNOWN'));
  }
  return rows.map(row=>({
    id:String(row.ATPT_OFCDC_SC_CODE||'')+'-'+String(row.SD_SCHUL_CODE||''),
    name:String(row.SCHUL_NM||''),
    region:String(row.ORG_RDNMA||''),
    office:String(row.ATPT_OFCDC_SC_NM||''),
    officeCode:String(row.ATPT_OFCDC_SC_CODE||''),
    schoolCode:String(row.SD_SCHUL_CODE||''),
    type:String(row.SCHUL_KND_SC_NM||'')
  })).filter(row=>row.name&&row.schoolCode&&row.officeCode);
}
exports.searchSchools=onRequest({
  region:'asia-northeast3',
  cors:ORIGINS,
  secrets:[NEIS_API_KEY],
  maxInstances:3,
  concurrency:20,
  timeoutSeconds:15,
  memory:'256MiB'
},async(request,response)=>{
  if(request.method!=='GET'){
    response.set('Allow','GET');
    return send(response,405,{error:'학교 검색은 GET 요청만 지원합니다.'});
  }
  const name=typeof request.query.name==='string'
    ?request.query.name.trim().replace(/\s+/g,' '):'';
  if(name.length<2)return send(response,200,{schools:[]});
  if(name.length>50)return send(response,400,{error:'학교 이름은 50자 이하여야 합니다.'});
  const cacheKey=name.toLocaleLowerCase('ko-KR');
  const cached=memo.get(cacheKey);
  if(cached&&Date.now()-cached.time<TTL)return send(response,200,cached.body);
  const secret=NEIS_API_KEY.value();
  if(!secret)return send(response,503,{error:'학교 검색 관리자 설정이 필요합니다.'});
  const target=new URL('https://open.neis.go.kr/hub/schoolInfo');
  Object.entries({KEY:secret,Type:'json',pIndex:'1',pSize:'100',SCHUL_NM:name})
    .forEach(([key,value])=>target.searchParams.set(key,value));
  try{
    const upstream=await fetch(target.toString(),{signal:AbortSignal.timeout(9000)});
    if(!upstream.ok)throw Error('NEIS_HTTP_'+upstream.status);
    const data=await upstream.json();
    const body={schools:parseNeis(data)};
    if(memo.size>=MAX_CACHE_ENTRIES)memo.delete(memo.keys().next().value);
    memo.set(cacheKey,{body,time:Date.now()});
    return send(response,200,body);
  }catch(error){
    console.error('NEIS school lookup failed',error?.message||'unknown');
    return send(response,502,{error:'학교 정보 서버가 응답하지 않습니다. 잠시 후 다시 검색해 주세요.'});
  }
});

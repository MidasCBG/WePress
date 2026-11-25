/**
 * WePress Worker + D1 backend (v1.1.0 initial shared-data service).
 * This file is intentionally NOT auto-deployed. Configure D1 and
 * GOOGLE_CLIENT_ID/TEACHER_ALLOWED_EMAILS before first deployment.
 * Student join is self-reported; protect school use with policy/limits.
 */
const ORIGINS = new Set(['https://midascbg.github.io','http://localhost:5173','http://127.0.0.1:5173']);
const today = () => new Date().toISOString();
const token = () => crypto.randomUUID() + '-' + crypto.randomUUID();
const id = (prefix) => prefix + '-' + crypto.randomUUID();
const fail = (message, status = 400) => Object.assign(new Error(message),{status});
const parse = (value, fallback=null) => {try{return JSON.parse(value)}catch{return fallback}};
const toNumber = (x) => Number(x);

async function hashToken(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2,'0')).join('');
}
function inScope(np,student) {
  const scope = parse(np.target_scope, {});
  return scope.grades?.includes(Number(student.grade)) &&
    (scope.type === 'GRADE' || scope.classNum === Number(student.class_num));
}
function baseHeaders(origin) {
  return {'Content-Type':'application/json; charset=utf-8',
    'Cache-Control':'no-store',
    'Vary':'Origin',
    ...(ORIGINS.has(origin) ? {'Access-Control-Allow-Origin':origin,
      'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers':'Content-Type, Authorization'} : {})
  };
}
const respond = (data,status,origin) => new Response(JSON.stringify(data),{status,headers:baseHeaders(origin)});
async function jsonBody(request) {
  const type = request.headers.get('content-type') || '';
  if(!type.includes('application/json')) throw fail('JSON 요청이 필요합니다.');
  const body=await request.text();
  if(body.length>3_000_000)throw fail('요청 데이터가 너무 큽니다.',413);
  return parse(body,{});
}
async function teacher(request,env,credentialOverride=null) {
  const auth=credentialOverride || (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i,'');
  if(!auth)throw fail('Google 로그인이 필요합니다.',401);
  if(!env.GOOGLE_CLIENT_ID || !env.TEACHER_ALLOWED_EMAILS)throw fail('관리자가 교사 인증 정책을 구성해야 합니다.',503);
  const r=await fetch('https://oauth2.googleapis.com/tokeninfo?id_token='+encodeURIComponent(auth));
  if(!r.ok)throw fail('Google 로그인 인증이 만료되었거나 올바르지 않습니다.',401);
  const g=await r.json();
  if(g.aud!==env.GOOGLE_CLIENT_ID || !['accounts.google.com','https://accounts.google.com'].includes(g.iss) ||
    g.email_verified !== 'true' && g.email_verified !== true ||
    !g.sub || !g.exp || Number(g.exp)*1000 <= Date.now())throw fail('Google ID 토큰을 확인하지 못했습니다.',401);
  const allowed=env.TEACHER_ALLOWED_EMAILS.split(',').map(e=>e.trim().toLowerCase()).filter(Boolean);
  if(!allowed.includes(g.email?.toLowerCase()))throw fail('허용된 교사 계정이 아닙니다.',403);
  return {sub:g.sub,email:g.email,name:g.name || g.email};
}
async function student(request,env){
  const bearer=(request.headers.get('Authorization') || '').replace(/^Bearer\s+/i,'');
  if(!bearer)throw fail('학생 접속 정보가 없습니다. 다시 학급으로 입장해주세요.',401);
  const digest=await hashToken(bearer);
  const row=await env.DB.prepare('SELECT * FROM students WHERE token_hash=?').bind(digest).first();
  if(!row)throw fail('유효하지 않은 학생 접속 정보입니다.',401);
  const expelled=await env.DB.prepare('SELECT 1 FROM expelled_students WHERE student_id=?').bind(row.id).first();
  if(expelled)throw fail('교사가 학급 입장을 종료했습니다. 담당 선생님께 문의하세요.',403);
  await env.DB.prepare('UPDATE students SET last_seen=? WHERE id=?').bind(today(),row.id).run();
  return row;
}
async function requireNewspaperTeacher(env,owner,npId) {
  const paper=await env.DB.prepare('SELECT * FROM newspapers WHERE id=? AND teacher_sub=?').bind(npId,owner.sub).first();
  if(!paper) throw fail('신문사를 조회하거나 변경할 권한이 없습니다.',403);
  return paper;
}
async function schoolSearch(request,env){
  const url=new URL(request.url);
  const name=(url.searchParams.get('name') || '').trim();
  if(name.length<2)return {schools:[]};
  if(name.length>50)throw fail('학교명은 50자 이하여야 합니다.');
  if(!env.NEIS_API_KEY)throw fail('나이스 인증키가 설정되지 않았습니다.',503);

  // Cache normalized search results for one day; never cache an API key or an error.
  // Cloudflare's regional cache saves upstream NEIS calls, not Worker invocations.
  const cache=typeof caches!=='undefined' ? caches.default : null;
  const cacheKey=new Request(url.origin+'/__wepress_cache/schools?q='+encodeURIComponent(name.replace(/\s+/g,' ').toLocaleLowerCase('ko-KR')));
  if(cache) {
    try {
      const hit=await cache.match(cacheKey);
      if(hit) return await hit.json();
    } catch { /* upstream fetch remains available */ }
  }
  const remember=async (result)=>{
    if(cache)try {
      const response=new Response(JSON.stringify(result),{
        headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=86400'}
      });
      await cache.put(cacheKey,response);
    } catch { /* Do not prevent valid search on a cache error */ }
    return result;
  };
  const api=new URL('https://open.neis.go.kr/hub/schoolInfo');
  for(const [k,v] of [['KEY',env.NEIS_API_KEY],['Type','json'],['pIndex','1'],['pSize','100'],['SCHUL_NM',name]])api.searchParams.set(k,v);
  const r=await fetch(api.toString());
  if(!r.ok)throw fail('나이스 학교 정보 조회 실패',502);
  const body=await r.json();
  const rows=body.schoolInfo?.[1]?.row;
  if(!rows){
    const result=body.RESULT || body.schoolInfo?.[0]?.head?.find(x=>x.RESULT)?.RESULT;
    if(result?.CODE==='INFO-200')return remember({schools:[]});
    throw fail('나이스 응답 오류: '+(result?.CODE||'UNKNOWN'),502);
  }
  return remember({schools:rows.map(x=>({
    id:x.ATPT_OFCDC_SC_CODE+'-'+x.SD_SCHUL_CODE,
    name:x.SCHUL_NM,region:x.ORG_RDNMA||'',office:x.ATPT_OFCDC_SC_NM||'',
    officeCode:x.ATPT_OFCDC_SC_CODE,schoolCode:x.SD_SCHUL_CODE,type:x.SCHUL_KND_SC_NM||''
  }))});
}
function paperRecord(row){
  return {...parse(row.payload_json,{}),
    id:row.id,schoolId:row.school_id,teacherId:row.teacher_sub,
    title:row.title,code:row.code,status:row.status,version:row.version,
    publishedAt:row.published_at};
}
async function members(env,npId){
  const rows=(await env.DB.prepare(
    `SELECT s.id,s.name,s.grade,s.class_num,m.is_editor,m.confirmed_version,s.last_seen
     FROM newspaper_members m JOIN students s ON s.id=m.student_id WHERE m.newspaper_id=?`).bind(npId).all()).results;
  return rows.map(x=>({id:x.id,name:x.name,grade:x.grade,classNum:x.class_num,
    online:Date.now()-Date.parse(x.last_seen)<30000,confirmedVersion:x.confirmed_version,isEditor:!!x.is_editor}));
}
async function createPapers(env,owner,input) {
  const school=String(input.schoolId || '');
  const count=Math.floor(Number(input.count||1));
  if(!/^\w+-\w+$/.test(school)||count<1||count>20)throw fail('학교와 신문사 수를 확인해주세요.');
  const grade=Number(input.grade);
  const grades=(input.teacherType==='SUBJECT' ? (input.grades||[]) : [grade]).map(Number)
    .filter(x=>Number.isInteger(x)&&x>=1&&x<=6);
  if(!grades.length)throw fail('담당 학년을 지정해주세요.');
  const cls=Number(input.classNum||0);
  const scope=input.teacherType==='HOMEROOM'&&cls>=1?{type:'CLASS',grades,classNum:cls}:{type:'GRADE',grades,classNum:null};
  await env.DB.prepare('INSERT OR IGNORE INTO teachers(google_sub,email,display_name) VALUES(?,?,?)')
    .bind(owner.sub,owner.email,String(input.teacherName || owner.name).slice(0,60)).run();
  const existing=await env.DB.prepare('SELECT COUNT(*) as count FROM newspapers WHERE teacher_sub=? AND school_id=?')
    .bind(owner.sub,school).first();
  const created=[];
  for(let i=0;i<count;i++){
    let ok=false;
    for(let k=0;k<25;k++){
      const num=String(crypto.getRandomValues(new Uint32Array(1))[0]%10000).padStart(4,'0');
      const title=(existing.count+i+1)+'번 신문사';
      const rowId=id('NP');
      const payload={id:rowId,schoolId:school,code:num,teacherId:owner.sub,
        teacherName:String(input.teacherName||owner.name).slice(0,60),targetScope:scope,title,
        publishDate:new Date().toLocaleDateString('ko-KR'),participants:'',status:'WRITING',
        editorId:null,lastEditorId:null,version:1,styleId:'classic-times',paperId:'newsprint',
        fontColor:'#1c1917',members:[],layoutItems:[],memos:[]};
      try{
        await env.DB.prepare('INSERT INTO newspapers(id,school_id,teacher_sub,title,code,target_scope,status,version,payload_json) VALUES(?,?,?,?,?,?,?,?,?)')
          .bind(rowId,school,owner.sub,title,num,JSON.stringify(scope),'WRITING',1,JSON.stringify(payload)).run();
        created.push(payload);ok=true;break;
      }catch(e){if(!String(e.message).includes('UNIQUE'))throw e;}
    }
    if(!ok)throw fail('중복 없는 신문사 코드를 생성하지 못했습니다.',503);
  }
  return {newspapers:created};
}
async function articlesFor(env,npId,onlyAuthorId=null){
  const rows=onlyAuthorId
    ? (await env.DB.prepare('SELECT payload_json FROM newspaper_articles WHERE newspaper_id=? AND author_student_id=?').bind(npId,onlyAuthorId).all()).results
    : (await env.DB.prepare('SELECT payload_json FROM newspaper_articles WHERE newspaper_id=?').bind(npId).all()).results;
  return rows.map(x=>parse(x.payload_json,{}));
}
async function teacherArticles(env,papers){
  const out=[];
  for(const paper of papers){
    if(paper.status!=='WRITING')out.push(...await articlesFor(env,paper.id));
  }
  return out;
}
async function teacherState(env,owner){
  const records=(await env.DB.prepare('SELECT * FROM newspapers WHERE teacher_sub=? ORDER BY created_at,id')
    .bind(owner.sub).all()).results;
  const papers=[];
  for(const r of records) papers.push({...paperRecord(r),members:await members(env,r.id)});
  const schoolIds=[...new Set(records.map(r=>r.school_id))];
  const students=[];
  for(const schoolId of schoolIds){
    const rows=(await env.DB.prepare(`SELECT s.id,s.school_id,s.name,s.grade,s.class_num,
      s.newspaper_id,s.assigned_newspaper_id,s.last_seen FROM students s
      LEFT JOIN expelled_students e ON e.student_id=s.id
      WHERE s.school_id=? AND e.student_id IS NULL`)
      .bind(schoolId).all()).results;
    for(const st of rows){
      if(records.some(n=>n.school_id===st.school_id&&inScope(n,st)))students.push({
        id:st.id,schoolId:st.school_id,name:st.name,grade:st.grade,classNum:st.class_num,
        newspaperId:st.newspaper_id,assignedNewspaperId:st.assigned_newspaper_id,
        online:Date.now()-Date.parse(st.last_seen)<30000
      });
    }
  }
  return {newspapers:papers,students,articles:await teacherArticles(env,papers)};
}
async function joinStudent(env,input) {
  const school=String(input.schoolId||'');
  const grade=Number(input.grade),classNum=Number(input.classNum);
  const name=String(input.name||'').trim();
  if(!/^\w+-\w+$/.test(school)||!Number.isInteger(grade)||grade<1||grade>6||
    !Number.isInteger(classNum)||classNum<1||classNum>30||name.length<1||name.length>40)throw fail('학교·학년·학급·이름을 정확히 입력해주세요.');
  const ns=(await env.DB.prepare('SELECT target_scope FROM newspapers WHERE school_id=?').bind(school).all()).results;
  if(!ns.some(x=>inScope(x,{grade,class_num:classNum})))throw fail('해당 학급에 생성된 신문사가 없습니다.',404);
  const secret=token(),rowId=id('STU');
  const recoveryCode = Array.from(crypto.getRandomValues(new Uint8Array(12)), x => x.toString(16).padStart(2,'0')).join('').toUpperCase();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO students(id,school_id,name,grade,class_num,token_hash) VALUES(?,?,?,?,?,?)')
      .bind(rowId,school,name,grade,classNum,await hashToken(secret)),
    env.DB.prepare('INSERT INTO student_recovery(student_id,recovery_hash) VALUES(?,?)')
      .bind(rowId,await hashToken(recoveryCode))
  ]);
  return {studentToken:secret,recoveryCode,student:{id:rowId,schoolId:school,name,grade,classNum,newspaperId:null,assignedNewspaperId:null}};
}
async function studentState(env,person){
  const nps=(await env.DB.prepare('SELECT * FROM newspapers WHERE school_id=?').bind(person.school_id).all()).results;
  const papers=[];
  for(const paper of nps)if(inScope(paper,person)){
    const record=paperRecord(paper);
    // Never disclose draft articles or notes to students outside this newspaper.
    if(person.newspaper_id!==paper.id){
      delete record.layoutItems;delete record.memos;delete record.members;
      // Never reveal another newspaper company's entry code to students.
      if(person.assigned_newspaper_id!==paper.id) delete record.code;
    }else record.members=await members(env,paper.id);
    papers.push(record);
  }
  const allArticles=person.newspaper_id ? await articlesFor(env,person.newspaper_id) : [];
  const joined=nps.find(p=>p.id===person.newspaper_id);
  const accessible=joined?.status==='WRITING' ? allArticles.filter(a=>a.authorId===person.id) : allArticles;
  return {student:{id:person.id,schoolId:person.school_id,name:person.name,grade:person.grade,classNum:person.class_num,
    newspaperId:person.newspaper_id,assignedNewspaperId:person.assigned_newspaper_id},
    newspapers:papers,articles:accessible};
}
async function recordEvent(env,np,kind,message){
  await env.DB.prepare('INSERT INTO publication_events(newspaper_id,school_id,kind,message) VALUES(?,?,?,?)')
    .bind(np.id,np.school_id,kind,message).run();
}
async function main(request,env){
  const u=new URL(request.url),p=u.pathname;
  if(p==='/api/schools'&&request.method==='GET')return schoolSearch(request,env);
  if(p==='/api/v1/health'&&request.method==='GET')return {ok:!!env.DB,version:'1.1.0',database:!!env.DB};
  // Discover only the teacher-owned Firebase client configuration for the
  // selected school/grade/class. Never expose student rosters here.
  if(p==='/api/v1/classroom/find'&&request.method==='GET'){
    const school=String(u.searchParams.get('schoolId')||'');
    const grade=Number(u.searchParams.get('grade'));
    const classNum=Number(u.searchParams.get('classNum'));
    if(!/^[A-Za-z0-9_-]{2,100}$/.test(school)||
       !Number.isInteger(grade)||grade<1||grade>6||
       !Number.isInteger(classNum)||classNum<1||classNum>99)
      throw fail('학교·학년·반을 정확히 선택해 주세요.');
    const row=await env.DB.prepare(
      'SELECT school_id,school_name,grade,class_num,academic_year,teacher_uid,project_id,app_id,api_key,auth_domain FROM firebase_class_directory WHERE school_id=? AND grade=? AND class_num=?'
    ).bind(school,grade,classNum).first();
    if(!row)throw fail('아직 선생님이 개설하지 않은 학급입니다.',404);
    return {classroom:{
      schoolId:row.school_id,schoolName:row.school_name,
      year:row.academic_year,grade:row.grade,classNum:row.class_num,
      teacherUid:row.teacher_uid,projectId:row.project_id,
      appId:row.app_id,apiKey:row.api_key,authDomain:row.auth_domain
    }};
  }
  if(p==='/api/v1/classroom/register'&&request.method==='POST'){
    const owner=await teacher(request,env);
    const data=await jsonBody(request);
    const school=String(data.schoolId||''),grade=Number(data.grade),classNum=Number(data.classNum);
    const year=Number(data.year),schoolName=String(data.schoolName||'').trim();
    const teacherUid=String(data.teacherUid||''),projectId=String(data.projectId||'');
    const appId=String(data.appId||''),apiKey=String(data.apiKey||''),authDomain=String(data.authDomain||'');
    if(!/^[A-Za-z0-9_-]{2,100}$/.test(school)||
       !Number.isInteger(grade)||grade<1||grade>6||
       !Number.isInteger(classNum)||classNum<1||classNum>99||
       !Number.isInteger(year)||year<2020||year>2100||
       schoolName.length<1||schoolName.length>100||
       !/^[A-Za-z0-9:_-]{1,128}$/.test(teacherUid)||
       !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)||
       appId.length<6||appId.length>250||apiKey.length<15||apiKey.length>250||
       authDomain!==projectId+'.firebaseapp.com'&&authDomain!==projectId+'.web.app')
      throw fail('학급 또는 Firebase 연결 정보가 올바르지 않습니다.');
    const prior=await env.DB.prepare(
      'SELECT teacher_sub FROM firebase_class_directory WHERE school_id=? AND grade=? AND class_num=?'
    ).bind(school,grade,classNum).first();
    if(prior&&prior.teacher_sub!==owner.sub)
      throw fail('해당 학교·학급은 다른 교사 계정에 등록되어 있습니다. 관리자에게 확인해 주세요.',409);
    await env.DB.prepare(
      'INSERT INTO firebase_class_directory(school_id,school_name,grade,class_num,academic_year,teacher_sub,teacher_uid,project_id,app_id,api_key,auth_domain,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(school_id,grade,class_num) DO UPDATE SET school_name=excluded.school_name,academic_year=excluded.academic_year,teacher_uid=excluded.teacher_uid,project_id=excluded.project_id,app_id=excluded.app_id,api_key=excluded.api_key,auth_domain=excluded.auth_domain,updated_at=excluded.updated_at'
    ).bind(school,schoolName,grade,classNum,year,owner.sub,teacherUid,projectId,appId,apiKey,authDomain,today()).run();
    return {ok:true,schoolId:school,grade,classNum};
  }

  if(!p.startsWith('/api/v1/'))throw fail('요청 경로를 찾을 수 없습니다.',404);
  if(!env.DB)throw fail('D1 데이터베이스 바인딩(DB)을 설정해야 합니다.',503);
  if(request.method==='POST'&&p==='/api/v1/teacher/newspapers'){
    const data=await jsonBody(request),owner=await teacher(request,env,data.googleCredential);
    return createPapers(env,owner,data);
  }
  if(request.method==='GET'&&p==='/api/v1/teacher/state')return teacherState(env,await teacher(request,env));
  if(request.method==='POST'&&p==='/api/v1/student/join')return joinStudent(env,await jsonBody(request));
  if(request.method==='POST'&&p==='/api/v1/student/recover'){
    const body=await jsonBody(request);
    const code=String(body.recoveryCode||'').trim().replace(/[-\s]/g,'').toUpperCase();
    const schoolId=String(body.schoolId||'');
    if(!/^[A-F0-9]{24}$/.test(code)||!/^[\w-]+$/.test(schoolId))
      throw fail('이어하기 코드 형식을 확인해 주세요.',400);
    const hash=await hashToken(code);
    const row=await env.DB.prepare(`SELECT s.* FROM students s
      JOIN student_recovery r ON r.student_id=s.id
      WHERE r.recovery_hash=? AND s.school_id=?`).bind(hash,schoolId).first();
    if(!row)throw fail('해당 학교의 이어하기 코드를 확인하지 못했습니다.',401);
    if(await env.DB.prepare('SELECT 1 FROM expelled_students WHERE student_id=?').bind(row.id).first())
      throw fail('교사가 학급 입장을 종료한 학생입니다.',403);
    const secret=token();
    await env.DB.prepare('UPDATE students SET token_hash=?,last_seen=? WHERE id=?')
      .bind(await hashToken(secret),today(),row.id).run();
    return {studentToken:secret,student:{
      id:row.id,schoolId:row.school_id,name:row.name,
      grade:row.grade,classNum:row.class_num,newspaperId:row.newspaper_id,
      assignedNewspaperId:row.assigned_newspaper_id
    }};
  }
  if(request.method==='GET'&&p==='/api/v1/student/state')return studentState(env,await student(request,env));
  if(request.method==='POST'&&p==='/api/v1/student/enter'){
    const person=await student(request,env),body=await jsonBody(request);
    const np=await env.DB.prepare('SELECT * FROM newspapers WHERE school_id=? AND code=?')
      .bind(person.school_id,String(body.code||'')).first();
    if(!np||!inScope(np,person))throw fail('이 학교·학급에 유효한 신문사 코드가 없습니다.',404);
    if(person.newspaper_id&&person.newspaper_id!==np.id)throw fail('이미 다른 신문사에 입장했습니다.',409);
    const record=paperRecord(np),prevMembers=await members(env,np.id);
    await env.DB.batch([
      env.DB.prepare('INSERT OR IGNORE INTO newspaper_members(newspaper_id,student_id,is_editor) VALUES(?,?,?)')
        .bind(np.id,person.id,prevMembers.length===0?1:0),
      env.DB.prepare('UPDATE students SET newspaper_id=?,last_seen=? WHERE id=?')
        .bind(np.id,today(),person.id)
    ]);
    const everyone=await members(env,np.id);
    record.members=everyone;record.editorId=everyone.find(x=>x.isEditor)?.id||record.editorId;
    record.lastEditorId=record.editorId;
    await env.DB.prepare('UPDATE newspapers SET payload_json=? WHERE id=?').bind(JSON.stringify(record),np.id).run();
    await recordEvent(env,np,'JOIN',person.name+' 학생이 신문사에 입장했습니다.');
    return {newspaper:record,student:{id:person.id,newspaperId:np.id}};
  }
  if(request.method==='POST'&&p==='/api/v1/teacher/expel'){
    const owner=await teacher(request,env),body=await jsonBody(request);
    const st=await env.DB.prepare('SELECT * FROM students WHERE id=?').bind(String(body.studentId||'')).first();
    if(!st)throw fail('학생 정보를 확인할 수 없습니다.',404);
    // An owner may expel only a student within the scope of their own newspapers.
    const scoped=(await env.DB.prepare('SELECT * FROM newspapers WHERE teacher_sub=? AND school_id=?')
      .bind(owner.sub,st.school_id).all()).results;
    const allowed=scoped.some(np=>inScope(np,st) &&
      (!st.newspaper_id || st.newspaper_id===np.id));
    if(!allowed)throw fail('이 학생을 퇴장시킬 교사 권한이 없습니다.',403);
    await env.DB.batch([
      env.DB.prepare('INSERT OR IGNORE INTO expelled_students(student_id,teacher_sub,school_id) VALUES(?,?,?)')
        .bind(st.id,owner.sub,st.school_id),
      env.DB.prepare('DELETE FROM newspaper_members WHERE student_id=?').bind(st.id),
      env.DB.prepare('UPDATE students SET newspaper_id=NULL,assigned_newspaper_id=NULL,token_hash=?,last_seen=? WHERE id=?')
        .bind(await hashToken(token()),today(),st.id)
    ]);
    // Keep authored articles for review; expulsion must not delete student work.
    // If the expelled student was editor, assign a remaining member so that
    // the newspaper is not permanently locked without an editor.
    if(st.newspaper_id){
      const paper=scoped.find(np=>np.id===st.newspaper_id);
      if(paper){
        const current=paperRecord(paper);
        if(current.editorId===st.id){
          const left=await members(env,paper.id);
          const next=left[0]?.id||null;
          if(next)await env.DB.prepare('UPDATE newspaper_members SET is_editor=1 WHERE newspaper_id=? AND student_id=?')
            .bind(paper.id,next).run();
          const updated={...current,editorId:next,lastEditorId:next,
            members:await members(env,paper.id)};
          await env.DB.prepare('UPDATE newspapers SET payload_json=? WHERE id=?')
            .bind(JSON.stringify(updated),paper.id).run();
          await recordEvent(env,paper,'EDITOR_CHANGED','선생님의 퇴장 처리로 편집장이 변경되었습니다.');
        }
      }
    }
    return {ok:true,studentId:st.id};
  }
  if(request.method==='POST'&&p==='/api/v1/teacher/assign'){
    const owner=await teacher(request,env),body=await jsonBody(request),np=await requireNewspaperTeacher(env,owner,body.newspaperId);
    const st=await env.DB.prepare('SELECT * FROM students WHERE id=?').bind(body.studentId).first();
    if(!st||st.school_id!==np.school_id||!inScope(np,st))throw fail('배정할 수 없는 학생입니다.',403);
    if(st.newspaper_id && st.newspaper_id!==np.id)throw fail('이미 다른 신문사에 참여한 학생입니다.',409);
    await env.DB.prepare('UPDATE students SET assigned_newspaper_id=? WHERE id=?')
      .bind(np.id,st.id).run();
    await recordEvent(env,np,'ASSIGNED',st.name+' 학생에게 신문사를 배정했습니다.');
    return {ok:true};
  }
  if(request.method==='POST'&&p==='/api/v1/student/confirm'){
    const person=await student(request,env),np=await env.DB.prepare('SELECT * FROM newspapers WHERE id=?')
      .bind(person.newspaper_id).first();
    if(!np||!['EDITING','REVISION'].includes(np.status))throw fail('현재 지면을 확정할 수 없습니다.',409);
    const membership=await env.DB.prepare('UPDATE newspaper_members SET confirmed_version=? WHERE newspaper_id=? AND student_id=?')
      .bind(np.version,np.id,person.id).run();
    if(!membership.meta?.changes)throw fail('신문사에 소속되지 않은 학생입니다.',403);
    return {ok:true,version:np.version};
  }
  if(request.method==='POST'&&p==='/api/v1/student/request-publication'){
    const person=await student(request,env),np=await env.DB.prepare('SELECT * FROM newspapers WHERE id=?').bind(person.newspaper_id).first();
    if(!np||!['EDITING','REVISION'].includes(np.status))throw fail('발간 요청을 할 수 없습니다.',409);
    const editor=await env.DB.prepare('SELECT * FROM newspaper_members WHERE newspaper_id=? AND student_id=? AND is_editor=1')
      .bind(np.id,person.id).first();
    if(!editor)throw fail('편집장만 발간을 요청할 수 있습니다.',403);
    const outstanding=await env.DB.prepare('SELECT COUNT(*) AS count FROM newspaper_members WHERE newspaper_id=? AND confirmed_version<>?')
      .bind(np.id,np.version).first();
    if(outstanding.count>0)throw fail('모든 모둠원이 최신 지면을 확정해야 합니다.',409);
    await env.DB.prepare("UPDATE newspapers SET status='REVIEW' WHERE id=?").bind(np.id).run();
    await recordEvent(env,np,'REQUEST','학생 편집장이 교사에게 발간을 요청했습니다.');
    return {status:'REVIEW'};
  }
  if(request.method==='POST'&&p==='/api/v1/student/article'){
    const person=await student(request,env),body=await jsonBody(request);
    const np=await env.DB.prepare('SELECT * FROM newspapers WHERE id=?').bind(person.newspaper_id).first();
    if(!np||!['WRITING','EDITING','REVISION'].includes(np.status))throw fail('현재 원고를 수정할 수 없습니다.',409);
    if(!await env.DB.prepare('SELECT 1 FROM newspaper_members WHERE newspaper_id=? AND student_id=?')
      .bind(np.id,person.id).first())throw fail('신문사 소속 학생이 아닙니다.',403);
    const article=body.article;
    if(!article||typeof article.title!=='string'||typeof article.content!=='string'||article.title.length>200||
      article.content.length>12000||article.authorId!==person.id||article.newspaperId!==np.id)throw fail('원고 내용이 올바르지 않습니다.');
    const old=await env.DB.prepare('SELECT author_student_id FROM newspaper_articles WHERE id=?').bind(article.id).first();
    if(old&&old.author_student_id!==person.id)throw fail('다른 학생의 기사입니다.',403);
    if (JSON.stringify(article).length > 2_850_000) throw fail('기사와 이미지 용량이 너무 큽니다. 사진을 줄여주세요.',413);
    // Autosaving must not invalidate everyone's page confirmation every few seconds.
    const statements=[
      env.DB.prepare(`INSERT INTO newspaper_articles(id,newspaper_id,author_student_id,payload_json) VALUES(?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET payload_json=excluded.payload_json,updated_at=CURRENT_TIMESTAMP`)
        .bind(article.id,np.id,person.id,JSON.stringify(article))
    ];
    if (!body.autosave) statements.push(
      env.DB.prepare('UPDATE newspapers SET version=version+1 WHERE id=?').bind(np.id)
    );
    await env.DB.batch(statements);
    return {ok:true,autosave:Boolean(body.autosave)};
  }
  if(request.method==='POST'&&p==='/api/v1/student/stage'){
    const person=await student(request,env);
    const np=await env.DB.prepare('SELECT * FROM newspapers WHERE id=?').bind(person.newspaper_id).first();
    if(!np||np.status!=='WRITING')throw fail('현재 단계는 변경할 수 없습니다.',409);
    const editor=await env.DB.prepare('SELECT 1 FROM newspaper_members WHERE newspaper_id=? AND student_id=? AND is_editor=1')
      .bind(np.id,person.id).first();
    if(!editor)throw fail('편집장만 지면 편집을 시작할 수 있습니다.',403);
    await env.DB.prepare("UPDATE newspapers SET status='EDITING' WHERE id=?").bind(np.id).run();
    await recordEvent(env,np,'EDITING','신문사가 지면 편집 단계로 전환되었습니다.');
    return {status:'EDITING'};
  }
  if(request.method==='POST'&&p==='/api/v1/student/layout'){
    const person=await student(request,env),body=await jsonBody(request);
    const np=await env.DB.prepare('SELECT * FROM newspapers WHERE id=?').bind(person.newspaper_id).first();
    if(!np||!['EDITING','REVISION'].includes(np.status))throw fail('현재 지면을 편집할 수 없습니다.',409);
    const editor=await env.DB.prepare('SELECT 1 FROM newspaper_members WHERE newspaper_id=? AND student_id=? AND is_editor=1')
      .bind(np.id,person.id).first();
    if(!editor)throw fail('편집장만 지면을 바꿀 수 있습니다.',403);
    if(!Array.isArray(body.layoutItems)||body.layoutItems.length>60)throw fail('지면 편집 정보가 올바르지 않습니다.');
    const layoutItems=body.layoutItems.map(l=>({
      id:String(l.id).slice(0,90),articleId:String(l.articleId).slice(0,90),
      x:Math.max(0,Math.min(2000,Number(l.x)||0)),y:Math.max(0,Math.min(3000,Number(l.y)||0)),
      width:Math.max(40,Math.min(2000,Number(l.width)||0)),height:Math.max(40,Math.min(3000,Number(l.height)||0))
    }));
    const record=paperRecord(np);
    record.layoutItems=layoutItems;
    for(const key of ['styleId','paperId','fontColor','title','publishDate','participants'])
      if(typeof body[key]==='string' && body[key].length<200)record[key]=body[key];
    await env.DB.prepare('UPDATE newspapers SET payload_json=?,version=version+1 WHERE id=?')
      .bind(JSON.stringify(record),np.id).run();
    return {ok:true};
  }
  if(request.method==='POST'&&p==='/api/v1/student/transfer-editor'){
    const person=await student(request,env),body=await jsonBody(request);
    const np=await env.DB.prepare('SELECT * FROM newspapers WHERE id=?').bind(person.newspaper_id).first();
    if(!np||np.status==='PUBLISHED'||np.status==='REVIEW')throw fail('편집장을 변경할 수 없는 단계입니다.',409);
    const self=await env.DB.prepare('SELECT 1 FROM newspaper_members WHERE newspaper_id=? AND student_id=? AND is_editor=1')
      .bind(np.id,person.id).first();
    const next=await env.DB.prepare('SELECT 1 FROM newspaper_members WHERE newspaper_id=? AND student_id=?')
      .bind(np.id,body.nextEditorId).first();
    if(!self||!next)throw fail('편집장만 모둠원에게 권한을 이양할 수 있습니다.',403);
    await env.DB.batch([
      env.DB.prepare('UPDATE newspaper_members SET is_editor=0 WHERE newspaper_id=?').bind(np.id),
      env.DB.prepare('UPDATE newspaper_members SET is_editor=1 WHERE newspaper_id=? AND student_id=?')
        .bind(np.id,body.nextEditorId)
    ]);
    const record=paperRecord(np);record.editorId=body.nextEditorId;record.lastEditorId=body.nextEditorId;
    await env.DB.prepare('UPDATE newspapers SET payload_json=? WHERE id=?').bind(JSON.stringify(record),np.id).run();
    return {ok:true};
  }
  if(request.method==='POST'&&p==='/api/v1/teacher/stage'){
    const owner=await teacher(request,env),body=await jsonBody(request);
    const np=await requireNewspaperTeacher(env,owner,body.newspaperId);
    if(np.status!=='WRITING')throw fail('기사 작성 단계에서만 전환할 수 있습니다.',409);
    await env.DB.prepare("UPDATE newspapers SET status='EDITING' WHERE id=?").bind(np.id).run();
    return {status:'EDITING'};
  }
  if(request.method==='POST'&&p==='/api/v1/teacher/revision'){
    const owner=await teacher(request,env),body=await jsonBody(request);
    const np=await requireNewspaperTeacher(env,owner,body.newspaperId);
    if(np.status!=='REVIEW')throw fail('발간 요청이 도착했을 때 수정 요청할 수 있습니다.',409);
    const text=String(body.content||'').trim();if(!text||text.length>2000)throw fail('메모를 2000자 이내로 입력해주세요.');
    const rec=paperRecord(np);rec.memos=[...(rec.memos||[]),{
      id:id('MEMO'),teacherName:rec.teacherName,content:text,
      targetX:Number(body.targetX)||0,targetY:Number(body.targetY)||0,status:'ACTIVE'}];
    await env.DB.prepare("UPDATE newspapers SET status='REVISION',payload_json=? WHERE id=?")
      .bind(JSON.stringify(rec),np.id).run();
    await recordEvent(env,np,'REVISION','선생님이 신문사에 지면 수정 요청을 보냈습니다.');
    return {status:'REVISION',memos:rec.memos};
  }
  if(request.method==='POST'&&p==='/api/v1/teacher/edit-article'){
    const owner=await teacher(request,env),body=await jsonBody(request);
    const np=await requireNewspaperTeacher(env,owner,body.newspaperId);
    if(!['EDITING','REVIEW','REVISION','PUBLISHED'].includes(np.status))throw fail('현재 기사를 수정할 수 없습니다.',409);
    if(!['title','content','subtitle'].includes(body.field))throw fail('수정할 수 없는 원고 항목입니다.');
    const current=await env.DB.prepare('SELECT * FROM newspaper_articles WHERE id=? AND newspaper_id=?')
      .bind(body.articleId,np.id).first();
    if(!current)throw fail('기사가 없습니다.',404);
    const item=parse(current.payload_json,{});
    const value=String(body.value||'');
    if(value.length>(body.field==='content'?12000:200))throw fail('너무 긴 원고 내용입니다.');
    item[body.field]=value;
    await env.DB.prepare('UPDATE newspaper_articles SET payload_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=?')
      .bind(JSON.stringify(item),body.articleId).run();
    return {ok:true};
  }
  if(request.method==='POST'&&p==='/api/v1/teacher/edit-layout'){
    const owner=await teacher(request,env),body=await jsonBody(request);
    const np=await requireNewspaperTeacher(env,owner,body.newspaperId);
    if(!['EDITING','REVIEW','REVISION','PUBLISHED'].includes(np.status))throw fail('지면을 수정할 수 없습니다.',409);
    if(!['x','y','width','height'].includes(body.field))throw fail('수정할 수 없는 지면 정보입니다.');
    const rec=paperRecord(np);
    rec.layoutItems=(rec.layoutItems||[]).map(x=>x.articleId===body.articleId
      ? {...x,[body.field]:Math.max(0,Math.min(3000,Number(body.value)||0))}:x);
    await env.DB.prepare('UPDATE newspapers SET payload_json=? WHERE id=?').bind(JSON.stringify(rec),np.id).run();
    return {ok:true};
  }
  if(request.method==='POST'&&p==='/api/v1/teacher/import-backup'){
    const owner=await teacher(request,env),body=await jsonBody(request);
    const np=await requireNewspaperTeacher(env,owner,body.newspaperId);
    if(np.status==='WRITING')throw fail('기사 작성 단계에는 교사 편집본을 덮어쓸 수 없습니다.',409);
    const b=body.backup;
    if(!b||b.format!=='wepress-editable'||b.formatVersion!==1||b.schoolId!==np.school_id||
      !b.newspaper||!Array.isArray(b.newspaper.layoutItems)||!Array.isArray(b.articles)||
      b.articles.length>60)throw fail('이 학교에서 생성한 올바른 편집본이 아닙니다.');
    const idMap=new Map(b.articles.map(a=>[a.id,id('ART')]));
    const old=paperRecord(np);
    const restored={
      ...old,
      styleId:typeof b.newspaper.styleId==='string'?b.newspaper.styleId:old.styleId,
      paperId:typeof b.newspaper.paperId==='string'?b.newspaper.paperId:old.paperId,
      fontColor:typeof b.newspaper.fontColor==='string'?b.newspaper.fontColor:old.fontColor,
      publishDate:typeof b.newspaper.publishDate==='string'?b.newspaper.publishDate:old.publishDate,
      layoutItems:b.newspaper.layoutItems.filter(x=>idMap.has(x.articleId)).map(x=>({
        id:id('LAY'),articleId:idMap.get(x.articleId),x:Number(x.x)||0,y:Number(x.y)||0,
        width:Number(x.width)||300,height:Number(x.height)||250
      }))
    };
    const imported=b.articles.map(a=>({
      ...a,id:idMap.get(a.id),newspaperId:np.id,
      title:String(a.title||'').slice(0,200),
      content:String(a.content||'').slice(0,12000),
      authorId:null,
      authorName:String(a.authorName||'보관 원고').slice(0,60),
      importedExample:true
    }));
    const statements=[
      env.DB.prepare('DELETE FROM newspaper_articles WHERE newspaper_id=?').bind(np.id),
      env.DB.prepare('UPDATE newspapers SET payload_json=?,version=version+1 WHERE id=?').bind(JSON.stringify(restored),np.id),
      ...imported.map(a=>env.DB.prepare('INSERT INTO newspaper_articles(id,newspaper_id,author_student_id,payload_json) VALUES(?,?,NULL,?)')
        .bind(a.id,np.id,JSON.stringify(a)))
    ];
    await env.DB.batch(statements);
    await recordEvent(env,np,'RESTORE','선생님이 편집 가능한 보관본을 다시 열었습니다.');
    return {newspaper:{...restored,version:np.version+1},articles:imported};
  }
  if(request.method==='POST'&&p==='/api/v1/teacher/final-publish'){
    const owner=await teacher(request,env),body=await jsonBody(request),np=await requireNewspaperTeacher(env,owner,body.newspaperId);
    if(np.status!=='REVIEW')throw fail('학생 발간 요청 후에만 교사가 발간할 수 있습니다.',409);
    await env.DB.prepare("UPDATE newspapers SET status='PUBLISHED',published_at=? WHERE id=?")
      .bind(today(),np.id).run();
    await recordEvent(env,np,'PUBLISHED','선생님이 최종 신문을 발간했습니다. 신문사 화면에서 확인하세요.');
    return {ok:true,status:'PUBLISHED',publishedAt:today()};
  }
  if(request.method==='GET'&&p==='/api/v1/student/updates'){
    const person=await student(request,env);
    const events=(await env.DB.prepare(
      "SELECT id,kind,message,created_at FROM publication_events WHERE newspaper_id=? AND id>? ORDER BY id DESC LIMIT 30")
      .bind(person.newspaper_id||'',Number(u.searchParams.get('after')||0)).all()).results;
    return {events};
  }
  throw fail('아직 지원하지 않는 작업입니다.',404);
}
export default {
  async fetch(request,env){
    const origin=request.headers.get('Origin') || '';
    if(origin&&!ORIGINS.has(origin))return respond({error:'허용되지 않은 출처입니다.'},403,origin);
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers:baseHeaders(origin)});
    try {return respond(await main(request,env),200,origin);}
    catch(e) {return respond({error:e?.message||'서버 처리 중 오류가 발생했습니다.'},e.status||500,origin);}
  }
};

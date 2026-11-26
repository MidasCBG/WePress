/** Local, Google-sub scoped classroom shortcuts. Never store ID tokens,
 * OAuth credentials or Firebase project secrets with these conveniences.
 * Deleting a shortcut NEVER deletes a teacher project, class or articles. */
export type TeacherRecentClass={
  schoolId:string;schoolName:string;year:number;teacherType:'HOMEROOM'|'SUBJECT';
  grade:number|null;classNum:number|null;grades:number[];subjects:string[];name:string;
  accessedAt:number;
};
export const currentSchoolYear=(date=new Date())=>
  date.getMonth()>=2?date.getFullYear():date.getFullYear()-1;
const key=(googleSub:string)=>'wepress:teacher-recent-classes:v1:'+encodeURIComponent(googleSub);
const valid=(record:any):record is TeacherRecentClass=>{
  if(!record||typeof record!=='object'||typeof record.schoolId!=='string'||
    !/^[A-Za-z0-9_-]{2,100}$/.test(record.schoolId)||
    typeof record.schoolName!=='string'||record.schoolName.length>100||
    typeof record.name!=='string'||record.name.length>40||
    !Number.isInteger(record.year)||record.year<2020||record.year>2100||
    !['HOMEROOM','SUBJECT'].includes(record.teacherType)||
    !Array.isArray(record.grades)||!Array.isArray(record.subjects))return false;
  if(!record.grades.every((n:any)=>Number.isInteger(n)&&n>=1&&n<=6))return false;
  if(!record.subjects.every((n:any)=>typeof n==='string'&&n.length<35))return false;
  if(record.teacherType==='HOMEROOM')
    return Number.isInteger(record.grade)&&record.grade>=1&&record.grade<=6&&
      Number.isInteger(record.classNum)&&record.classNum>=1&&record.classNum<=99;
  return record.grades.length>0&&record.subjects.length>0;
};
export const recentIdentity=(r:TeacherRecentClass)=>
  [r.schoolId,r.year,r.teacherType,r.grade??'',r.classNum??'',
    [...r.grades].sort((a,b)=>a-b).join(','),[...r.subjects].sort().join(',')].join('|');
export function readTeacherRecentClasses(googleSub:string):TeacherRecentClass[]{
  if(!googleSub)return [];
  try{
    const saved=JSON.parse(localStorage.getItem(key(googleSub))||'[]');
    return Array.isArray(saved)?saved.filter(valid).slice(0,20):[];
  }catch{return [];}
}
export function rememberTeacherRecentClass(googleSub:string,
  entry:Omit<TeacherRecentClass,'accessedAt'>):TeacherRecentClass[]{
  if(!googleSub||!valid({...entry,accessedAt:Date.now()}))return readTeacherRecentClasses(googleSub);
  const next={...entry,accessedAt:Date.now()} as TeacherRecentClass;
  const entries=[next,...readTeacherRecentClasses(googleSub).filter(x=>recentIdentity(x)!==recentIdentity(next))].slice(0,20);
  try{localStorage.setItem(key(googleSub),JSON.stringify(entries));}catch{}
  return entries;
}
export function forgetTeacherRecentClass(googleSub:string,identity:string):TeacherRecentClass[]{
  const entries=readTeacherRecentClasses(googleSub).filter(x=>recentIdentity(x)!==identity);
  try{localStorage.setItem(key(googleSub),JSON.stringify(entries));}catch{}
  return entries;
}

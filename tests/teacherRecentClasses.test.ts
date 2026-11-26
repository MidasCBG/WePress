import {test} from 'node:test';
import assert from 'node:assert/strict';
import {currentSchoolYear,readTeacherRecentClasses,rememberTeacherRecentClass,
  forgetTeacherRecentClass,recentIdentity} from '../src/lib/teacherRecentClasses';

const values=new Map<string,string>();
Object.defineProperty(globalThis,'localStorage',{
  configurable:true,value:{
    getItem:(key:string)=>values.get(key)??null,
    setItem:(key:string,value:string)=>{values.set(key,String(value));},
    removeItem:(key:string)=>{values.delete(key);},
    clear:()=>values.clear()
  }
});
const classItem=(year:number,grade=6,classNum=2)=>({
  schoolId:'B10001',schoolName:'샘플초등학교',
  year,teacherType:'HOMEROOM' as const,grade,classNum,
  grades:[],subjects:[],name:'홍교사'
});
test('Korean academic year changes March 1, not January 1',()=>{
  assert.equal(currentSchoolYear(new Date('2027-02-28T12:00:00+09:00')),2026);
  assert.equal(currentSchoolYear(new Date('2027-03-01T12:00:00+09:00')),2027);
  assert.equal(currentSchoolYear(new Date('2026-11-26T12:00:00+09:00')),2026);
});
test('recent teacher profiles are scoped by verified Google subject and academic year',()=>{
  rememberTeacherRecentClass('account-a',classItem(2026));
  rememberTeacherRecentClass('account-a',classItem(2027));
  rememberTeacherRecentClass('account-b',classItem(2026,5,1));
  assert.deepEqual(readTeacherRecentClasses('account-a').map(x=>x.year),[2027,2026]);
  assert.equal(readTeacherRecentClasses('account-b').length,1);
  rememberTeacherRecentClass('account-a',classItem(2026));
  assert.deepEqual(readTeacherRecentClasses('account-a').map(x=>x.year),[2026,2027]);
  const p=readTeacherRecentClasses('account-a')[0];
  assert.equal(recentIdentity(p),recentIdentity({...p,accessedAt:0}));
  forgetTeacherRecentClass('account-a',recentIdentity(p));
  assert.deepEqual(readTeacherRecentClasses('account-a').map(x=>x.year),[2027]);
  assert.equal(readTeacherRecentClasses('account-b').length,1);
});
test('invalid grade and class shortcuts are rejected without deleting a valid profile',()=>{
  rememberTeacherRecentClass('account-c',classItem(2026));
  rememberTeacherRecentClass('account-c',{...classItem(2026),classNum:100});
  assert.equal(readTeacherRecentClasses('account-c').length,1);
});

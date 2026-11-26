import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validEntry} from '../src/TeacherStorageUsage';

test('Firestore Spark manual usage accepts known numerical values and blanks',()=>{
  assert.equal(validEntry(''),null);
  assert.equal(validEntry('   '),null);
  assert.equal(validEntry('0'),0);
  assert.equal(validEntry('1,234'),1234);
  assert.equal(validEntry('12.5'),12.5);
  assert.equal(validEntry('99999'),99999);
});

test('Firestore Spark usage refuses negative and nonnumeric entries',()=>{
  for(const bad of ['-1','1e6','NaN','ten','12.4.5','Infinity']){
    assert.equal(Number.isNaN(validEntry(bad)),true,bad);
  }
});

test('Spark storage display never calls billing-gated Cloud Monitoring API',()=>{
  const code=readFileSync(new URL('../src/TeacherStorageUsage.tsx',import.meta.url),'utf8');
  assert.equal(code.includes('monitoring.googleapis.com'),false);
  assert.equal(code.includes('https://www.googleapis.com/auth/monitoring.read'),false);
  assert.match(code,/Firebase 공식 사용량 확인/);
  assert.match(code,/localStorage\.setItem/);
});

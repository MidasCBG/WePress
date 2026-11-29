import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LIVE_API_BASE,LIVE_API_ENABLED,requestWePress} from '../src/lib/wepressApi';

test('retired D1 API stays disabled even if VITE URL is present elsewhere',()=>{
  assert.equal(LIVE_API_BASE,'');
  assert.equal(LIVE_API_ENABLED,false);
});
test('retired network client fails closed without contacting a server',async()=>{
  let calls=0;
  const original=globalThis.fetch;
  globalThis.fetch=(async()=>{calls++;throw Error('unexpected network request');}) as typeof fetch;
  try{
    await assert.rejects(requestWePress('student/article',{method:'POST'}),/D1/);
    assert.equal(calls,0);
  }finally{globalThis.fetch=original;}
});
test('school lookup stays on the NEIS-only proxy',()=>{
  const source=readFileSync('src/lib/schoolLookupFirebase.ts','utf8');
  assert.match(source,/\/api\/schools/);
  assert.doesNotMatch(source,/requestWePress|\/api\/v1\/student/);
});

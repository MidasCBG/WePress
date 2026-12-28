import {test} from 'node:test';
import assert from 'node:assert/strict';
import {firebaseConnectionKey,getFirebaseConnection,saveFirebaseConnection,assertPersonalProject} from '../src/lib/firebaseProvisioning';
import {forgetLink,storageFailure,linkKeys,storageErrorMessage} from '../src/lib/teacherStorage';
import {classifyPersonalRules,ownerPinnedRules,WEPRESS_PERSONAL_RULES_VERSION} from '../src/lib/firebaseFirestoreSetup';

test('storage: expired configuration, Google account, offline and denied need distinct actions',()=>{
  for(const code of ['auth/api-key-not-valid.-please-pass-a-valid-api-key.','auth/invalid-api-key','API_KEY_INVALID','PROJECT_NOT_FOUND']){
    assert.equal(storageFailure({code}),'invalid');
    assert.doesNotMatch(storageErrorMessage(new Error(code)),/auth\/|API_KEY/);
  }
  assert.equal(storageFailure({code:'unavailable'}),'offline');
  assert.equal(storageFailure({code:'permission-denied'}),'denied');
  assert.equal(storageFailure({code:'auth/user-token-expired'}),'login');
  assert.equal(storageFailure(new Error('unknown')),'unknown');
});
test('storage: never link the public directory as a private project',()=>{
  assert.throws(()=>assertPersonalProject('wepress-515805'));
  assert.throws(()=>assertPersonalProject('../test'));
  assert.doesNotThrow(()=>assertPersonalProject('demo-newspaper'));
});
test('storage: disconnect only this browser link, retain drafts and reject stale writes',()=>{
  const map=new Map<string,string>();
  const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    setItem:(k:string,v:string)=>map.set(k,v),getItem:(k:string)=>map.get(k)??null,removeItem:(k:string)=>map.delete(k)
  }});
  try{
    const a={ownerSub:'a',projectId:'demo-first',apiKey:'fixture',authDomain:'demo.invalid',appId:'demo',status:'SETUP_REQUIRED' as const,createdAt:'2026'};
    const b={...a,ownerSub:'b'};
    saveFirebaseConnection(a);saveFirebaseConnection(b);
    const next={...a,status:'READY' as const};
    assert.throws(()=>saveFirebaseConnection(next));
    saveFirebaseConnection(next,a);
    assert.throws(()=>saveFirebaseConnection(a,a));
    assert.throws(()=>forgetLink('b',next,13));
    assert.throws(()=>forgetLink('a',a,13));
    assert.deepEqual(getFirebaseConnection('a'),next);
    for(const key of Object.values(linkKeys('a',a.projectId,13)))map.set(key,'verified');
    map.set('draft','keep');
    forgetLink('a',next,13);
    assert.deepEqual([...map.keys()],[firebaseConnectionKey('b'),'draft']);
    assert.equal(getFirebaseConnection('a'),null);
    assert.throws(()=>saveFirebaseConnection(next,a));
  }finally{
    if(old)Object.defineProperty(globalThis,'localStorage',old);
    else Reflect.deleteProperty(globalThis,'localStorage');
  }
});
test('rules: compare published content and exact owner, protect modified or newer rules',()=>{
  const rules=ownerPinnedRules('owner-12');
  const state=(s:string)=>classifyPersonalRules(s,'owner-12').status;
  assert.equal(WEPRESS_PERSONAL_RULES_VERSION,13);
  assert.equal(state(rules.replace(/\n/g,'\r\n')),'current');
  assert.equal(state(rules.replace('V13','V12')),'outdated');
  assert.equal(state(rules.replace('V13','V14')),'custom');
  assert.equal(state(rules.replace('V13','V12').replace('owner-12','owner-123')),'custom');
  assert.equal(state(rules+'\n// changed by teacher'),'custom');
  assert.equal(state('not a ruleset'),'custom');
  assert.equal(state('service cloud.firestore {match /databases/{database}/documents{match /{document=**}{allow read, write: if false;}}}'),'unconfigured');
});

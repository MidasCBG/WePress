import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mediaSubscriptions,type MediaWatch} from '../src/lib/newsroomMedia';
import {sharedChanges,readEditorView} from '../src/lib/personalEditorWorkspace';

function setup(){
  const calls:Array<{source:string;ids:string[];receive:Parameters<MediaWatch>[2];fail:()=>void;closed:boolean}>=[];
  let result={photos:{} as Record<string,string>,ready:false,failed:false};
  const pool=mediaSubscriptions((source,ids,receive,fail)=>{
    const call={source,ids,receive,fail,closed:false};
    calls.push(call);
    return ()=>{call.closed=true;};
  },(data,ready,failed)=>{result={photos:data.photos,ready,failed};});
  return {calls,pool,result:()=>result};
}

test('five groups of five sequential arrivals request exactly 75 attachment document IDs',()=>{
  let count=0;
  for(let group=0;group<5;group++){
    const {calls,pool,result}=setup();
    const ids:string[]=[];
    for(let i=1;i<=5;i++){
      ids.push(String(i));
      pool.update(ids,false);
      assert.equal(result().ready,false);
      const fresh=calls.slice(-3);
      for(const watch of fresh){
        assert.deepEqual(watch.ids,[String(i)]);
        watch.receive(new Map([[String(i),'image-'+i]]));
      }
      assert.equal(result().ready,true);
      assert.equal(result().photos['1'],'image-1');
      pool.update([...ids].reverse(),false);
      assert.equal(calls.length,i*3);
    }
    calls[0].receive(new Map([['1','updated']]));
    assert.equal(result().photos['1'],'updated');
    pool.update(ids,true);
    assert.ok(calls.every(c=>c.closed));
    count+=calls.reduce((n,c)=>n+c.ids.length,0);
    pool.close();
  }
  assert.equal(count,75);
});

test('server readiness, deletion, errors and stale callbacks are isolated',()=>{
  const {calls,pool,result}=setup();
  pool.update(['a'],false);
  calls[0].receive(new Map([['a','photo']]));
  calls[1].receive(null);
  calls[2].receive(new Map());
  assert.equal(result().ready,false);
  calls[1].receive(new Map());
  assert.equal(result().ready,true);
  calls[0].receive(new Map());
  assert.equal(result().photos.a,undefined);
  pool.update(['b'],false);
  calls[0].receive(new Map([['a','stale']]));
  calls[2].fail();
  assert.equal(result().failed,false);
  calls[3].fail();
  assert.equal(result().failed,true);
  pool.close();
  assert.ok(calls.every(c=>c.closed));
});
test('sealed papers wait for all batches, then close without losing the proof',()=>{
  const {calls,pool,result}=setup();
  const ids=Array.from({length:36},(_,i)=>String(i));
  pool.update(ids,true);
  assert.equal(calls.length,6);
  calls[0].receive(new Map([['0','final']]));
  calls.slice(1,5).forEach(c=>c.receive(new Map()));
  assert.equal(result().ready,false);
  calls[5].receive(new Map());
  assert.ok(calls.every(c=>c.closed));
  calls[0].receive(new Map([['0','late']]));
  assert.equal(result().photos['0'],'final');
  assert.equal(result().ready,true);
  pool.close();
});
test('equivalent Firestore maps are skipped and a divider move omits stories, edits and images',()=>{
  const before={stories:[{id:'a',title:'소식'}],slots:[{x:4}],design:{masthead:{rightImage:'image',leftPct:20},edits:{a:{title:'교정'}}}};
  const after={...before,stories:[{title:'소식',id:'a'}],design:{...before.design,masthead:{leftPct:20,rightImage:'image'}}};
  assert.deepEqual(sharedChanges(before,after),{});
  after.design.masthead.leftPct=19;
  assert.deepEqual(sharedChanges(before,after),{'design.masthead.leftPct':19});
  assert.deepEqual(Object.keys(sharedChanges(before,{...before,design:{masthead:before.design.masthead}})),['design.edits']);
});

test('updating a single manuscript omits the text of all other submissions',()=>{
  const a={id:'a',content:'기존'},b={id:'b',content:'유지'};
  const stories={a,b};
  assert.deepEqual(sharedChanges({stories},{stories:{b,a:{...a,content:'수정'}}}),{'stories.a.content':'수정'});
  assert.deepEqual(readEditorView({stories}).stories,[a,b]);
  assert.deepEqual(readEditorView({stories:[a,b]}).stories,[a,b]);
});

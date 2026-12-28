import {test} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {TeacherDeskNav,SoundChoice,useDeskAlerts,additions,recommendedTab} from '../src/TeacherDesk';
import {approvalInterruption} from '../src/lib/firebaseFirestoreSetup';
test('initial view follows classroom progress',()=>{
  assert.equal(recommendedTab(0,0,false,0),'setup');
  assert.equal(recommendedTab(2,1,false,1),'students');
  assert.equal(recommendedTab(2,1,false,0),'news');
  assert.equal(recommendedTab(2,2,false,0),'archive');
  assert.equal(recommendedTab(0,0,true,0),'archive');
});
test('identical, removed and replaced waiting requests',()=>{
  assert.deepEqual(additions(['a','b'],['b','a']),[]);
  assert.deepEqual(additions(['a','b'],['a']),[]);
  assert.deepEqual(additions(['a','b'],['a','c']),['c']);
});
test('teacher notices distinguish urgency and clear on approval',()=>{
  function Desk({waiting,repeated}:{waiting:string[];repeated:string[]}){
    const summary={id:'f',waiting,repeated,members:{},error:false,ready:true};
    const alerts={...useDeskAlerts(summary,'test'),flash:1,notice:!!waiting.length};
    return <><SoundChoice alerts={alerts}/><TeacherDeskNav tab="news" settings={false} choose={()=>{}} configure={()=>{}}
      total={4} issued={1} closed={false} summary={summary} alerts={alerts}/></>;
  }
  const html=renderToStaticMarkup(<Desk waiting={['one']} repeated={[]}/>);
  assert.match(html,/승인 알림음 꺼짐/);
  assert.match(html,/desk-step pending/);
  assert.match(html,/학생 관리로 이동/);
  assert.match(renderToStaticMarkup(<Desk waiting={['one']} repeated={['one']}/>),/desk-step urgent/);
  assert.doesNotMatch(renderToStaticMarkup(<Desk waiting={[]} repeated={[]}/>),/desk-badge|desk-pulse|desk-notice/);
});
test('Google popup advice differs for blocked, closed and denied',()=>{
  assert.match(approvalInterruption('popup_failed_to_open').message,/팝업을 허용/);
  assert.match(approvalInterruption('popup_closed').message,/창이 닫혔/);
  assert.match(approvalInterruption('denied').message,/관리 권한/);
});

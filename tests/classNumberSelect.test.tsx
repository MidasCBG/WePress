import {test} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ClassNumberSelect,{isValidClassNumber} from '../src/ClassNumberSelect';

test('classroom number validation: positive whole numbers from 1 through 99',()=>{
  for(const value of ['1','10','11','25','99',1,10,99]){
    assert.equal(isValidClassNumber(value),true,String(value));
  }
  for(const value of ['',0,'0','00','01','10.5',11.3,-1,'-3','100','1000','abc',null,undefined]){
    assert.equal(isValidClassNumber(value),false,String(value));
  }
});

test('classroom picker shows exactly ten preset class choices and manual option',()=>{
  const html=renderToStaticMarkup(React.createElement(ClassNumberSelect,{value:'',onChange:()=>{}}));
  assert.equal((html.match(/<option value="\d+"/g)||[]).length,10);
  for(let number=1;number<=10;number++)
    assert.match(html,new RegExp('<option value="'+number+'">'+number+'반</option>'));
  assert.match(html,/직접 입력 \(11~99반\)/);
  assert.doesNotMatch(html,/<option value="11">/);
  assert.doesNotMatch(html,/반 번호 직접 입력/);
});

test('saved class 11 to 99 shows manual input and stays selectable',()=>{
  const html=renderToStaticMarkup(React.createElement(ClassNumberSelect,{
    value:'15',onChange:()=>{},required:true
  }));
  assert.match(html,/<option value="manual" selected="">/);
  assert.match(html,/aria-label="반 번호 직접 입력"/);
  assert.match(html,/value="15"/);
  assert.match(html,/max="99"/);
});

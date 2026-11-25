import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enforceStudentAccess, validateInvitation } from '../server/studentAccess.mjs';

const now=Date.parse('2026-11-25T12:00:00Z');
const base={
  projectId:'owner-project',teacherUid:'teacher-a',schoolId:'school-a',
  classFolderId:'2026-g6-c2',newspaperId:'paper-a',
};
const session={...base,studentId:'student-a',expiresAt:now+3600000,
  teacherApproved:true,revokedAt:null,isEditor:false};
const resource={...base,authorId:'student-a',status:'WRITING',lockedForReview:false};

test('approved member can edit only own article in exact owner/project/class/paper',()=>{
  assert.equal(enforceStudentAccess(session,resource,'write-own-article',now),true);
  assert.throws(()=>enforceStudentAccess(session,{...resource,authorId:'student-b'},'write-own-article',now));
  for(const key of ['projectId','teacherUid','schoolId','classFolderId','newspaperId']){
    assert.throws(()=>enforceStudentAccess(session,{...resource,[key]:'different'},'read-paper',now));
  }
});

test('not approved, expired, revoked or anonymous students cannot access data',()=>{
  for(const change of [
    {teacherApproved:false},{expiresAt:now-1},{revokedAt:now},{studentId:null},
  ]) assert.throws(()=>enforceStudentAccess({...session,...change},resource,'read-paper',now));
  assert.throws(()=>enforceStudentAccess(null,resource,'read-paper',now));
});

test('editor can lay out but cannot final-publish or view other students articles',()=>{
  assert.throws(()=>enforceStudentAccess(session,resource,'save-layout',now));
  assert.equal(enforceStudentAccess({...session,isEditor:true},resource,'save-layout',now),true);
  assert.throws(()=>enforceStudentAccess({...session,isEditor:true},resource,'final-publish',now));
  assert.throws(()=>enforceStudentAccess({...session,isEditor:true},{...resource,authorId:'other'},'read-own-article',now));
});

test('review lock and published state protect updates',()=>{
  assert.throws(()=>enforceStudentAccess({...session,isEditor:true},{...resource,lockedForReview:true},'save-layout',now));
  assert.throws(()=>enforceStudentAccess(session,{...resource,status:'PUBLISHED'},'write-own-article',now));
  assert.equal(enforceStudentAccess(session,{...resource,status:'PUBLISHED'},'read-paper',now),true);
});

test('invitation must be scoped, teacher-approved and not expired',()=>{
  const invite={...base,invitationId:'invite-a',
    requiresTeacherApproval:true,revokedAt:null,expiresAt:now+60000};
  assert.equal(validateInvitation(invite,base,now),true);
  assert.throws(()=>validateInvitation({...invite,expiresAt:now-1},base,now));
  assert.throws(()=>validateInvitation({...invite,requiresTeacherApproval:false},base,now));
  assert.throws(()=>validateInvitation({...invite,revokedAt:now},base,now));
  assert.throws(()=>validateInvitation(invite,{...base,projectId:'project-b'},now));
});

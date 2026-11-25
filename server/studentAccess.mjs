/**
 * Server-side authorization kernel for the future student invitation gateway.
 *
 * This file is deliberately separate from the browser bundle. It DOES NOT
 * authenticate an untrusted bearer token itself. The gateway must look up
 * a SHA-256 hash of the token using a server-side trusted database, validate
 * expiration/revocation, and supply the authenticated session to these checks.
 *
 * The public four-digit newspaper selection code is NOT an access capability.
 */
export const STUDENT_ACTIONS = Object.freeze([
  'read-paper','read-own-article','write-own-article',
  'save-layout','confirm-layout','request-publication'
]);

export function enforceStudentAccess(session, resource, action, now=Date.now()) {
  if (!session || typeof session!=='object' || !resource || typeof resource!=='object')
    throw deny();
  if (!STUDENT_ACTIONS.includes(action))throw deny();
  if (!session.studentId || !session.projectId || !session.teacherUid ||
      !session.schoolId || !session.classFolderId || !session.newspaperId)
    throw deny();
  if(!Number.isFinite(session.expiresAt)||session.expiresAt<=now ||
     session.revokedAt!=null || session.teacherApproved!==true)
    throw deny();
  for(const key of ['projectId','teacherUid','schoolId','classFolderId','newspaperId']){
    if(resource[key]!==session[key])throw deny();
  }
  if (resource.status==='PUBLISHED' && action!=='read-paper' && action!=='read-own-article')
    throw deny();
  if(action==='read-own-article'||action==='write-own-article'){
    if(resource.authorId!==session.studentId)throw deny();
  }
  if(action==='save-layout'||action==='request-publication'){
    if(session.isEditor!==true)throw deny();
  }
  // Teacher review, expulsion, final publication and role assignments must
  // never be granted by a student's session, even if editor.
  if(resource.lockedForReview===true && action!=='read-paper' && action!=='read-own-article')
    throw deny();
  return true;
}

export function validateInvitation(invitation, classContext, now=Date.now()) {
  if (!invitation || typeof invitation!=='object' || !classContext)
    throw deny();
  if(invitation.revokedAt!=null ||
     !Number.isFinite(invitation.expiresAt) || invitation.expiresAt<=now ||
     !invitation.projectId || !invitation.teacherUid || !invitation.schoolId ||
     !invitation.classFolderId || !invitation.invitationId)
    throw deny();
  if(invitation.requiresTeacherApproval!==true)
    throw deny();
  for(const key of ['projectId','teacherUid','schoolId','classFolderId']){
    if(invitation[key]!==classContext[key])throw deny();
  }
  return true;
}

function deny(){
  const error=new Error('이 자료에 접근할 권한이 없습니다.');
  error.status=403;
  return error;
}

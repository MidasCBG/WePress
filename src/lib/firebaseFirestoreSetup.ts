/**
 * Explicit teacher-authorized management of a single personal Firebase project.
 * No Cloud OAuth token is persisted. Never overwrite unrecognized security rules.
 */
import { assertPersonalProject, type FirebaseConnection } from './firebaseProvisioning';
import { connectTeacherFirestore, verifyPersonalFirestoreWrites } from './personalFirestore';
import {doc,setDoc,serverTimestamp} from 'firebase/firestore';

export const WEPRESS_PERSONAL_RULES_VERSION=14;
export const WEPRESS_PERSONAL_RULES_MARKER='WEPRESS_RULES_V'+WEPRESS_PERSONAL_RULES_VERSION;

export function ownerPinnedRules(uid: string): string {
  if (!/^[A-Za-z0-9:_-]{1,128}$/.test(uid)) throw Error('잘못된 Firebase 사용자 식별자입니다.');
  return `rules_version = '2';
// WEPRESS_OWNER_UID:${uid}
// WEPRESS_RULES_V14: submitted desk feed, formatted stories and three-part masthead
service cloud.firestore {
  match /databases/{database}/documents {
    function teacher() {
      return request.auth != null
        && request.auth.uid == '${uid}'
        && request.auth.token.firebase.sign_in_provider == 'google.com';
    }
    function anonymousStudent() {
      return request.auth != null
        && request.auth.token.firebase.sign_in_provider == 'anonymous';
    }
    function studentRef() {
      return /databases/$(database)/documents/teachers/${uid}/studentAccess/$(request.auth.uid);
    }
    function hasPaperAccess(paperId) {
      return anonymousStudent()
        && exists(studentRef())
        && get(studentRef()).data.active == true
        && get(studentRef()).data.newspaperId == paperId
        && get(studentRef()).data.expiresAt > request.time
        // Revoking the classroom membership also invalidates paper access,
        // even if a previously issued access record remains active.
        && (
          get(studentRef()).data.get('classFolderId',null) == null
          || (
            exists(/databases/$(database)/documents/teachers/${uid}/classLobbies/$(get(studentRef()).data.classFolderId)/students/$(request.auth.uid))
            && get(/databases/$(database)/documents/teachers/${uid}/classLobbies/$(get(studentRef()).data.classFolderId)/students/$(request.auth.uid)).data.status == 'APPROVED'
          )
        );
    }
    function paperEditable(paperId) {
      return get(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)).data.status
        in ['WRITING', 'EDITING', 'REVISION']
        && !exists(/databases/$(database)/documents/teachers/${uid}/publicationRequests/$(paperId));
    }
    match /teachers/${uid} {
      allow read, write: if teacher();
      // Classroom selection narrows the routing scope. Each anonymous UID may
      // create only its own lobby record for one existing teacher-owned folder.
      // A student's self-reported name is NOT proof of identity.
      match /classLobbies/{folderId}/students/{studentUid} {
        function folder(){
          return get(/databases/$(database)/documents/teachers/${uid}/classrooms/$(folderId)).data;
        }
        allow get: if teacher() || (anonymousStudent() && studentUid == request.auth.uid);
        // Approved classmates may see their class roster (names and attendance
        // state) so survey authors can identify outstanding recipients. This
        // never exposes answers; survey response docs remain author-only.
        allow list: if teacher() || activeClassMember(folderId);
        allow create: if anonymousStudent()
          && studentUid == request.auth.uid
          && exists(/databases/$(database)/documents/teachers/${uid}/classrooms/$(folderId))
          && request.resource.data.keys().hasOnly([
            'name','schoolId','year','grade','classNum','status','assignedNewspaperId','createdAt'
          ])
          && request.resource.data.name is string
          && request.resource.data.name.size() >= 1
          && request.resource.data.name.size() <= 40
          && request.resource.data.schoolId == folder().schoolId
          && request.resource.data.year == folder().year
          && request.resource.data.grade == folder().grade
          && request.resource.data.classNum == folder().classNum
          && request.resource.data.status == 'WAITING'
          && request.resource.data.assignedNewspaperId == null
          && request.resource.data.createdAt == request.time;
        // Students can voluntarily leave a room. That revokes their paper
        // access immediately because hasPaperAccess requires APPROVED.
        // They cannot self-approve, unblock or change any other property.
        allow update: if teacher() || (
          anonymousStudent() && studentUid == request.auth.uid
          && resource.data.status in ['WAITING','APPROVED']
          && request.resource.data.status == 'LEFT'
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status'])
        );
        allow delete: if teacher();
      }
      function activeClassMember(folderId) {
        return anonymousStudent()
          && exists(/databases/$(database)/documents/teachers/${uid}/classLobbies/$(folderId)/students/$(request.auth.uid))
          && get(/databases/$(database)/documents/teachers/${uid}/classLobbies/$(folderId)/students/$(request.auth.uid)).data.status == 'APPROVED';
      }



      // Student-authored class surveys are shared ONLY among teacher-approved
      // students in the same school/year/class folder.
      match /classLobbies/{folderId}/surveys/{surveyId} {
        function allowedMember() {
          return activeClassMember(folderId)
            && exists(studentRef())
            && get(studentRef()).data.active == true
            && get(studentRef()).data.classFolderId == folderId
            && get(studentRef()).data.expiresAt > request.time;
        }
        function ownLobby() {
          return /databases/$(database)/documents/teachers/${uid}/classLobbies/$(folderId)/students/$(request.auth.uid);
        }
        function surveyDoc() {
          return /databases/$(database)/documents/teachers/${uid}/classLobbies/$(folderId)/surveys/$(surveyId);
        }
        allow get, list: if teacher() || allowedMember();
        allow create: if allowedMember()
          && request.resource.data.keys().hasOnly([
            'title','questions','folderId','newspaperId',
            'creatorUid','creatorName','active','createdAt','audience'
          ])
          && request.resource.data.audience in ['NEWSPAPER','CLASS']
          && request.resource.data.folderId == folderId
          && request.resource.data.newspaperId == get(studentRef()).data.newspaperId
          && request.resource.data.creatorUid == request.auth.uid
          && request.resource.data.creatorName == get(ownLobby()).data.name
          && request.resource.data.title is string
          && request.resource.data.title.size() >= 1
          && request.resource.data.title.size() <= 100
          && request.resource.data.questions is list
          && request.resource.data.questions.size() >= 1
          && request.resource.data.questions.size() <= 10
          && request.resource.data.active == true
          && request.resource.data.createdAt == request.time;
        allow update: if teacher() || (
          allowedMember()
          && resource.data.creatorUid == request.auth.uid
          && resource.data.active == true
          && request.resource.data.active == false
          && request.resource.data.closedAt == request.time
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['active','closedAt'])
        );
        allow delete: if teacher();
        match /responses/{studentUid} {
          // Only the responding student and the survey author can read a
          // personal answer, including private "Other" written details.
          allow get: if allowedMember() &&
            (studentUid == request.auth.uid || get(surveyDoc()).data.creatorUid == request.auth.uid);
          allow list: if allowedMember() &&
            get(surveyDoc()).data.creatorUid == request.auth.uid;
          allow create: if allowedMember()
            && studentUid == request.auth.uid
            && (get(surveyDoc()).data.get('audience','CLASS') == 'CLASS'
                || (get(surveyDoc()).data.audience == 'NEWSPAPER'
                    && get(surveyDoc()).data.newspaperId == get(studentRef()).data.newspaperId))
            && get(surveyDoc()).data.active == true
            && get(surveyDoc()).data.creatorUid != request.auth.uid
            && request.resource.data.keys().hasOnly(['answers','answeredAt'])
            && request.resource.data.answers is list
            && request.resource.data.answers.size() <= 10
            && request.resource.data.answeredAt == request.time;
          allow update, delete: if teacher();
        }
      }

      match /invitations/{invitationId} {
        allow get: if teacher() || (
          anonymousStudent() && (
            (resource.data.status == 'open' && resource.data.studentUid == null
             && resource.data.expiresAt > request.time)
            || resource.data.studentUid == request.auth.uid
          )
        );
        allow list, create, delete: if teacher();
        allow update: if teacher() || (
          anonymousStudent()
          && resource.data.status == 'open'
          && resource.data.studentUid == null
          && resource.data.expiresAt > request.time
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['studentUid', 'status'])
          && request.resource.data.studentUid == request.auth.uid
          && request.resource.data.status == 'claimed'
        );
      }

      match /studentAccess/{studentUid} {
        allow get: if teacher() || (anonymousStudent() && studentUid == request.auth.uid);
        allow list: if teacher();
        allow create: if teacher() || (
          anonymousStudent()
          && studentUid == request.auth.uid
          && request.resource.data.keys().hasOnly(['invitationId','newspaperId','expiresAt','active'])
          && request.resource.data.active == true
          && exists(/databases/$(database)/documents/teachers/${uid}/invitations/$(request.resource.data.invitationId))
          && get(/databases/$(database)/documents/teachers/${uid}/invitations/$(request.resource.data.invitationId)).data.status == 'claimed'
          && get(/databases/$(database)/documents/teachers/${uid}/invitations/$(request.resource.data.invitationId)).data.studentUid == request.auth.uid
          && get(/databases/$(database)/documents/teachers/${uid}/invitations/$(request.resource.data.invitationId)).data.newspaperId == request.resource.data.newspaperId
          && get(/databases/$(database)/documents/teachers/${uid}/invitations/$(request.resource.data.invitationId)).data.accessExpiresAt == request.resource.data.expiresAt
          && request.resource.data.expiresAt > request.time
        ) || (
          // No per-student invitation: an approved classroom scope plus an
          // existing four-digit paper code grants ONLY that single paper.
          anonymousStudent()
          && studentUid == request.auth.uid
          && request.resource.data.keys().hasOnly([
            'newspaperId','classFolderId','code','active','expiresAt'
          ])
          && request.resource.data.active == true
          && request.resource.data.code is string
          && request.resource.data.code.matches('[0-9]{4}')
          && activeClassMember(request.resource.data.classFolderId)
          && exists(/databases/$(database)/documents/teachers/${uid}/newspaperCodes/$(request.resource.data.code))
          && get(/databases/$(database)/documents/teachers/${uid}/newspaperCodes/$(request.resource.data.code)).data.newspaperId == request.resource.data.newspaperId
          && get(/databases/$(database)/documents/teachers/${uid}/newspaperCodes/$(request.resource.data.code)).data.classFolderId == request.resource.data.classFolderId
          && get(/databases/$(database)/documents/teachers/${uid}/classLobbies/$(request.resource.data.classFolderId)/students/$(request.auth.uid)).data.assignedNewspaperId == null
          && request.resource.data.expiresAt > request.time
          && request.resource.data.expiresAt <= request.time + duration.value(90,'d')
        );
        allow update: if teacher();
        // Student may release ONLY their own classroom group-code assignment.
        // This revokes newspaper access immediately; no articles are deleted.
        allow delete: if teacher() || (
          anonymousStudent()
          && studentUid == request.auth.uid
          && resource.data.get('code',null) is string
          && resource.data.get('classFolderId',null) is string
          && exists(/databases/$(database)/documents/teachers/${uid}/classLobbies/$(resource.data.classFolderId)/students/$(studentUid))
          && get(/databases/$(database)/documents/teachers/${uid}/classLobbies/$(resource.data.classFolderId)/students/$(studentUid)).data.status == 'APPROVED'
        );
      }

      // Editors may submit a bounded change proposal. Canonical news data remains teacher-only.
      // Student article must be submitted before they can lead the newspaper.
      function editorCandidate(paperId,studentUid) {
        return exists(/databases/$(database)/documents/teachers/${uid}/studentAccess/$(studentUid))
          && get(/databases/$(database)/documents/teachers/${uid}/studentAccess/$(studentUid)).data.active == true
          && get(/databases/$(database)/documents/teachers/${uid}/studentAccess/$(studentUid)).data.newspaperId == paperId
          && get(/databases/$(database)/documents/teachers/${uid}/studentAccess/$(studentUid)).data.expiresAt > request.time
          && exists(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articles/$(studentUid))
          && get(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articles/$(studentUid)).data.submitted == true;
      }

      // Publication request locks all student edits for that newspaper.
      // Only the current editor who saved the matching committed view can hand off.
      match /publicationRequests/{paperId} {
        function currentView() {
          return /databases/$(database)/documents/teachers/${uid}/editorViews/$(paperId);
        }
        function currentAssignment() {
          return /databases/$(database)/documents/teachers/${uid}/editorAssignments/$(paperId);
        }
        allow get: if teacher() || hasPaperAccess(paperId);
        allow list: if teacher();
        allow create: if hasPaperAccess(paperId)
          && paperEditable(paperId)
          && exists(currentAssignment())
          && get(currentAssignment()).data.editorUid == request.auth.uid
          && exists(currentView())
          && get(currentView()).data.editorUid == request.auth.uid
          && request.resource.data.keys().hasOnly(['editorUid','baseVersion','revision','requestedAt'])
          && request.resource.data.editorUid == request.auth.uid
          && request.resource.data.baseVersion == get(currentView()).data.baseVersion
          && request.resource.data.revision == get(currentView()).data.revision
          && request.resource.data.requestedAt == request.time;
        allow update: if false;
        allow delete: if teacher();
      }
      // A classroom editor's invitation is only a request. The editorUid
      // changes on the recipient's ACCEPTED response in the SAME transaction.
      match /editorTransferRequests/{paperId} {
        function assignmentPath() {
          return /databases/$(database)/documents/teachers/${uid}/editorAssignments/$(paperId);
        }
        function assignmentOwner() {
          return exists(assignmentPath()) &&
            get(assignmentPath()).data.editorUid == request.auth.uid;
        }
        function shape() {
          return request.resource.data.keys().hasOnly(
            ['fromUid','toUid','fromName','toName','status','createdAt','respondedAt'])
            && request.resource.data.fromUid is string
            && request.resource.data.toUid is string
            && request.resource.data.fromName is string
            && request.resource.data.fromName.size() > 0
            && request.resource.data.fromName.size() <= 40
            && request.resource.data.toName is string
            && request.resource.data.toName.size() > 0
            && request.resource.data.toName.size() <= 40;
        }
        function newRequest() {
          return assignmentOwner() && shape()
            && request.resource.data.keys().hasOnly(
              ['fromUid','toUid','fromName','toName','status','createdAt'])
            && request.resource.data.fromUid == request.auth.uid
            && request.resource.data.toUid != request.auth.uid
            && editorCandidate(paperId,request.resource.data.toUid)
            && request.resource.data.status == 'PENDING'
            && request.resource.data.createdAt == request.time;
        }
        allow get: if teacher() || hasPaperAccess(paperId);
        allow list: if teacher();
        allow create: if hasPaperAccess(paperId) && paperEditable(paperId)
          && newRequest();
        allow update: if teacher() || (
          hasPaperAccess(paperId) && paperEditable(paperId)
          && (
            (resource.data.status != 'PENDING' && newRequest())
            ||
            (resource.data.status == 'PENDING'
              && request.auth.uid == resource.data.toUid
              && assignmentOwner() == false
              && exists(assignmentPath())
              && get(assignmentPath()).data.editorUid == resource.data.fromUid
              && request.resource.data.diff(resource.data).affectedKeys()
                 .hasOnly(['status','respondedAt'])
              && request.resource.data.respondedAt == request.time
              && request.resource.data.status in ['ACCEPTED','DECLINED']
              && (
                (request.resource.data.status == 'ACCEPTED'
                  && getAfter(assignmentPath()).data.editorUid == request.auth.uid
                  && getAfter(assignmentPath()).data.updatedAt == request.time)
                ||
                (request.resource.data.status == 'DECLINED'
                  && getAfter(assignmentPath()).data.editorUid == resource.data.fromUid)
              )
            )
          )
        );
        allow delete: if teacher();
      }
      match /editorAssignments/{paperId} {
        allow get: if teacher() || hasPaperAccess(paperId);
        allow list, delete: if teacher();
        allow create: if teacher() || (hasPaperAccess(paperId)
          && paperEditable(paperId) && editorCandidate(paperId,request.auth.uid)
          && request.resource.data.keys().hasOnly(['editorUid','editingUntil','updatedAt'])
          && request.resource.data.keys().hasAll(['editorUid','editingUntil','updatedAt'])
          && request.resource.data.editorUid == request.auth.uid
          && request.resource.data.editingUntil == timestamp.date(1970,1,1)
          && request.resource.data.updatedAt == request.time);
        // Recipient acceptance is the ONLY student path to editorUid change.
        allow update: if teacher() || (
          hasPaperAccess(paperId) && paperEditable(paperId)
          && request.resource.data.editorUid == request.auth.uid
          && resource.data.editorUid != request.auth.uid
          && request.resource.data.diff(resource.data).affectedKeys()
             .hasOnly(['editorUid','editingUntil','updatedAt'])
          && request.resource.data.editingUntil == timestamp.date(1970,1,1)
          && request.resource.data.updatedAt == request.time
          && exists(/databases/$(database)/documents/teachers/${uid}/editorTransferRequests/$(paperId))
          && get(/databases/$(database)/documents/teachers/${uid}/editorTransferRequests/$(paperId)).data.status == 'PENDING'
          && get(/databases/$(database)/documents/teachers/${uid}/editorTransferRequests/$(paperId)).data.toUid == request.auth.uid
          && get(/databases/$(database)/documents/teachers/${uid}/editorTransferRequests/$(paperId)).data.fromUid == resource.data.editorUid
          && getAfter(/databases/$(database)/documents/teachers/${uid}/editorTransferRequests/$(paperId)).data.status == 'ACCEPTED'
          && getAfter(/databases/$(database)/documents/teachers/${uid}/editorTransferRequests/$(paperId)).data.respondedAt == request.time
        ) || (hasPaperAccess(paperId)
          && paperEditable(paperId)
          && resource.data.editorUid == request.auth.uid
          && request.resource.data.keys().hasOnly(['editorUid','editingUntil','updatedAt'])
          && request.resource.data.keys().hasAll(['editorUid','editingUntil','updatedAt'])
          && request.resource.data.updatedAt == request.time
          && (
            (request.resource.data.editorUid != request.auth.uid
              && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['editorUid','editingUntil','updatedAt'])
              && false)
            ||
            (request.resource.data.editorUid == request.auth.uid
              && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['editingUntil','updatedAt'])
              && request.resource.data.editingUntil is timestamp
              && request.resource.data.editingUntil <= request.time + duration.value(21,'m'))
          ));
      }
      match /editorViews/{paperId} {
        function currentEditor() {
          return hasPaperAccess(paperId) && paperEditable(paperId)
            && editorCandidate(paperId,request.auth.uid)
            && exists(/databases/$(database)/documents/teachers/${uid}/editorAssignments/$(paperId))
            && get(/databases/$(database)/documents/teachers/${uid}/editorAssignments/$(paperId)).data.editorUid == request.auth.uid;
        }
        function boundedDesign() {
          return request.resource.data.keys().hasOnly(['editorUid','baseVersion','revision','slots','design','updatedAt','stories'])
            && request.resource.data.get('stories',{}) is map
            && request.resource.data.get('stories',{}).size() <= 36
            && request.resource.data.keys().hasAll(['editorUid','baseVersion','revision','slots','design','updatedAt'])
            && request.resource.data.editorUid == request.auth.uid
            && request.resource.data.baseVersion is int
            && request.resource.data.baseVersion == get(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)).data.version
            && request.resource.data.revision is int
            && request.resource.data.revision > 0
            && request.resource.data.slots is list
            && request.resource.data.slots.size() > 0
            && request.resource.data.slots.size() <= 36
            && request.resource.data.design is map
            && request.resource.data.design.keys().hasOnly(['masthead','fonts','media','faces','ink','proofs','articleStyles','inlineMarks','edits'])
            && request.resource.data.design.get('edits',{}) is map
            && request.resource.data.design.get('edits',{}).size() <= 36
            && request.resource.data.design.keys().hasAll(['masthead','fonts'])
            && request.resource.data.design.fonts is map
            && request.resource.data.design.fonts.size() <= 36
            && request.resource.data.design.get('media',{}) is map
            && request.resource.data.design.get('media',{}).size() <= 36
            && request.resource.data.design.get('faces',{}) is map
            && request.resource.data.design.get('faces',{}).size() <= 36
            && request.resource.data.design.get('ink',{}) is map
            && request.resource.data.design.get('ink',{}).size() <= 36
            && request.resource.data.design.get('proofs',{}) is map
            && request.resource.data.design.get('proofs',{}).size() <= 36
            && request.resource.data.design.get('articleStyles',{}) is map
            && request.resource.data.design.get('articleStyles',{}).size() <= 36
            && request.resource.data.design.get('inlineMarks',{}) is map
            && request.resource.data.design.get('inlineMarks',{}).size() <= 36
            && request.resource.data.design.masthead is map
            && request.resource.data.design.masthead.keys().hasOnly(['paperTitle','date','publishers','kicker','tagline','accent','background','align','titleSize','headerHeightPct','logoDataUrl','rightImage','leftPct','rightPct'])
            && request.resource.data.design.masthead.get('rightImage','') is string
            && request.resource.data.design.masthead.get('rightImage','').size() <= 35000
            && request.resource.data.design.masthead.get('leftPct',20) is int
            && request.resource.data.design.masthead.get('leftPct',20) >= 8
            && request.resource.data.design.masthead.get('leftPct',20) <= 35
            && request.resource.data.design.masthead.get('rightPct',20) is int
            && request.resource.data.design.masthead.get('rightPct',20) >= 8
            && request.resource.data.design.masthead.get('rightPct',20) <= 35
            && request.resource.data.design.masthead.get('headerHeightPct',24) is int
            && request.resource.data.design.masthead.get('headerHeightPct',24) >= 15
            && request.resource.data.design.masthead.get('headerHeightPct',24) <= 40
            && request.resource.data.design.masthead.paperTitle is string
            && request.resource.data.design.masthead.paperTitle.size() > 0
            && request.resource.data.design.masthead.paperTitle.size() <= 80
            && request.resource.data.design.masthead.logoDataUrl is string
            && request.resource.data.design.masthead.logoDataUrl.size() <= 35000
            && request.resource.data.updatedAt == request.time;
        }
        allow get: if teacher() || hasPaperAccess(paperId);
        allow list: if teacher();
        allow create: if currentEditor() && boundedDesign()
          && request.resource.data.revision == 1;
        allow update: if currentEditor() && boundedDesign()
          && request.resource.data.revision == resource.data.revision + 1;
        allow delete: if teacher();
      }
      match /editorProposals/{paperId} {
        function editorPermission() {
          return hasPaperAccess(paperId)
            && get(studentRef()).data.get('role','WRITER') == 'EDITOR'
            && paperEditable(paperId);
        }
        allow get: if teacher() || (editorPermission() && resource.data.editorUid == request.auth.uid);
        allow list: if teacher();
        allow create, update: if editorPermission()
          && request.resource.data.keys().hasOnly(['editorUid','fromSlot','toSlot','note','updatedAt'])
          && request.resource.data.editorUid == request.auth.uid
          && (resource == null || resource.data.editorUid == request.auth.uid)
          && request.resource.data.fromSlot is string
          && request.resource.data.toSlot is string
          && request.resource.data.fromSlot.matches('slot-([1-9]|1[0-2])')
          && request.resource.data.toSlot.matches('slot-([1-9]|1[0-2])')
          && request.resource.data.fromSlot != request.resource.data.toSlot
          && request.resource.data.note is string
          && request.resource.data.note.size() <= 500
          && request.resource.data.updatedAt == request.time;
        allow delete: if teacher();
      }

      // Four digits are only a secondary confirmation after a valid invitation.
      // Never expose a global code search or grant student access by code alone.
      match /newspaperCodes/{code} {
        allow get: if teacher() || hasPaperAccess(resource.data.newspaperId)
          || (activeClassMember(resource.data.classFolderId));
        allow list, create, update, delete: if teacher();
      }

      match /publicPapers/{paperId} {
        allow get: if teacher() || hasPaperAccess(paperId);
        allow list, write: if teacher();
      }
      match /newspapers/{paperId} {
        // A student must not read the whole teacher record: it contains
        // internal codes, private memos and class/editorial metadata.
        allow get, list, write: if teacher();

        // Student article survey result images: each student can only change
        // their own document; all members of the same newspaper may view them.
        match /articleCharts/{studentUid} {
          function authorMayEdit() {
            return !exists(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articles/$(studentUid))
              || get(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articles/$(studentUid)).data.submitted != true
              || (
                exists(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articleUnlockRequests/$(studentUid))
                && get(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articleUnlockRequests/$(studentUid)).data.status == 'APPROVED'
              );
          }

          allow get, list: if teacher() || hasPaperAccess(paperId);
          allow create, update: if teacher() || (
            hasPaperAccess(paperId) && paperEditable(paperId)
            && studentUid == request.auth.uid && authorMayEdit()
            && request.resource.data.keys().hasOnly(['authorUid','charts','updatedAt'])
            && request.resource.data.authorUid == request.auth.uid
            && request.resource.data.charts is list
            && request.resource.data.charts.size() >= 1
            && request.resource.data.charts.size() <= 4
            && request.resource.data.updatedAt == request.time
          );
          allow delete: if teacher() || (
            hasPaperAccess(paperId) && paperEditable(paperId)
            && studentUid == request.auth.uid && authorMayEdit()
          );
        }

        // Image placement belongs to the reporting student; editors can only
        // resize the containing article and may not rewrite the reporter's
        // paragraph anchors, text-wrap mode, or image order.
        // Only the appointed student editor can ask another submitted
        // journalist to revise; the journalist alone can mark their request done.
        match /editorRevisionRequests/{studentUid} {
          function appointed() {
            return hasPaperAccess(paperId)
              && exists(/databases/$(database)/documents/teachers/${uid}/editorAssignments/$(paperId))
              && get(/databases/$(database)/documents/teachers/${uid}/editorAssignments/$(paperId)).data.editorUid == request.auth.uid;
          }
          function validRequest() {
            return request.resource.data.keys().hasOnly(['editorUid','articleUid','message','status','createdAt'])
              && request.resource.data.editorUid == request.auth.uid
              && request.resource.data.articleUid == studentUid
              && request.resource.data.status == 'OPEN'
              && request.resource.data.message is string
              && request.resource.data.message.size() > 0
              && request.resource.data.message.size() <= 2000
              && request.resource.data.createdAt == request.time
              && exists(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articles/$(studentUid))
              && get(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articles/$(studentUid)).data.submitted == true;
          }
          allow get: if teacher() || (hasPaperAccess(paperId) &&
            (request.auth.uid == studentUid || appointed()));
          allow list: if teacher() || appointed();
          allow create: if appointed() && paperEditable(paperId) && validRequest();
          allow update: if teacher() || (
            paperEditable(paperId) && (
              (appointed() && resource.data.status == 'RESOLVED' && validRequest())
              || (hasPaperAccess(paperId) && request.auth.uid == studentUid &&
                resource.data.status == 'OPEN'
                && request.resource.data.status == 'RESOLVED'
                && request.resource.data.resolvedAt == request.time
                && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status','resolvedAt']))
            )
          );
          allow delete: if teacher();
        }

        match /articleMedia/{studentUid} {
          function authorMayEdit() {
            return !exists(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articles/$(studentUid))
              || get(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articles/$(studentUid)).data.submitted != true
              || (
                exists(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articleUnlockRequests/$(studentUid))
                && get(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articleUnlockRequests/$(studentUid)).data.status == 'APPROVED'
              );
          }

          allow get, list: if teacher() || hasPaperAccess(paperId);
          allow create, update: if hasPaperAccess(paperId)
            && paperEditable(paperId)
            && studentUid == request.auth.uid && authorMayEdit()
            && request.resource.data.keys().hasOnly(['items','updatedAt'])
            && request.resource.data.items is list
            && request.resource.data.items.size() <= 5
            && request.resource.data.updatedAt == request.time;
          allow delete: if teacher() || (hasPaperAccess(paperId)
            && paperEditable(paperId) && studentUid == request.auth.uid && authorMayEdit());
        }

        match /articleImages/{studentUid} {
          function authorMayEdit() {
            return !exists(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articles/$(studentUid))
              || get(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articles/$(studentUid)).data.submitted != true
              || (
                exists(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articleUnlockRequests/$(studentUid))
                && get(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articleUnlockRequests/$(studentUid)).data.status == 'APPROVED'
              );
          }

          // Photos are part of the submitted newspaper; approved members
          // of this one paper may view them for page layout, never other papers.
          allow get, list: if teacher() || hasPaperAccess(paperId);
          allow create, update: if teacher() || (
            hasPaperAccess(paperId) && paperEditable(paperId)
            && studentUid == request.auth.uid && authorMayEdit()
            && request.resource.data.keys().hasOnly(['dataUrl','updatedAt'])
            && request.resource.data.dataUrl is string
            && request.resource.data.dataUrl.size() <= 180000
            && request.resource.data.dataUrl.matches('^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$')
            && request.resource.data.updatedAt == request.time
          );
          allow delete: if teacher() || (
            hasPaperAccess(paperId) && paperEditable(paperId)
            && studentUid == request.auth.uid && authorMayEdit()
          );
        }

        match /surveys/{surveyId} {
          allow get, list: if teacher() || hasPaperAccess(paperId);
          allow create, update, delete: if teacher();
          match /responses/{studentUid} {
            allow get: if teacher() || (hasPaperAccess(paperId) && studentUid == request.auth.uid);
            allow list: if teacher();
            allow create: if hasPaperAccess(paperId)
              && paperEditable(paperId)
              && studentUid == request.auth.uid
              && get(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/surveys/$(surveyId)).data.active == true
              && request.resource.data.keys().hasOnly(['choice','answeredAt'])
              && request.resource.data.choice is int
              && request.resource.data.choice >= 0
              && request.resource.data.choice < get(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/surveys/$(surveyId)).data.options.size()
              && request.resource.data.answeredAt == request.time;
            allow update, delete: if teacher();
          }
        }

        // Submitted article is locked until the current editor approves the
        // author's request. Approval can be consumed only in the same
        // transaction as the final resubmission.
        match /articleUnlockRequests/{studentUid} {
          function articlePath() {
            return /databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articles/$(studentUid);
          }
          function assignmentPath() {
            return /databases/$(database)/documents/teachers/${uid}/editorAssignments/$(paperId);
          }
          function appointedEditor() {
            return hasPaperAccess(paperId) && exists(assignmentPath())
              && get(assignmentPath()).data.editorUid == request.auth.uid;
          }
          allow get: if teacher() || (
            hasPaperAccess(paperId) && (
              request.auth.uid == studentUid || appointedEditor()
            ));
          allow list: if teacher() || appointedEditor();
          allow create: if hasPaperAccess(paperId) && paperEditable(paperId)
            && studentUid == request.auth.uid
            && exists(articlePath()) && get(articlePath()).data.submitted == true
            && request.resource.data.keys().hasOnly(['reporterUid','status','message','requestedAt'])
            && request.resource.data.reporterUid == request.auth.uid
            && request.resource.data.status == 'PENDING'
            && request.resource.data.message is string
            && request.resource.data.message.size() >= 1
            && request.resource.data.message.size() <= 500
            && request.resource.data.requestedAt == request.time;
          allow update: if teacher() || (
            paperEditable(paperId)
            && (
              (hasPaperAccess(paperId) && studentUid == request.auth.uid
                && resource.data.status == 'CLOSED'
                && request.resource.data.keys().hasOnly(['reporterUid','status','message','requestedAt'])
                && request.resource.data.reporterUid == request.auth.uid
                && request.resource.data.status == 'PENDING'
                && request.resource.data.message is string
                && request.resource.data.message.size() >= 1
                && request.resource.data.message.size() <= 500
                && request.resource.data.requestedAt == request.time)
              ||
              (appointedEditor() && resource.data.status == 'PENDING'
                && request.resource.data.diff(resource.data).affectedKeys()
                  .hasOnly(['status','approvedBy','approvedAt'])
                && request.resource.data.status == 'APPROVED'
                && request.resource.data.approvedBy == request.auth.uid
                && request.resource.data.approvedAt == request.time)
              ||
              (hasPaperAccess(paperId) && studentUid == request.auth.uid
                && resource.data.status == 'APPROVED'
                && request.resource.data.diff(resource.data).affectedKeys()
                  .hasOnly(['status','closedAt'])
                && request.resource.data.status == 'CLOSED'
                && request.resource.data.closedAt == request.time
                && getAfter(articlePath()).data.submitted == true
                && getAfter(articlePath()).data.updatedAt == request.time)
            )
          );
          allow delete: if teacher();
        }
        match /articles/{articleId} {
          // Queries must explicitly filter by submitted. Drafts stay private.
          allow list: if hasPaperAccess(paperId) && resource.data.submitted == true
            && get(/databases/$(database)/documents/teachers/${uid}/editorAssignments/$(paperId)).data.editorUid == request.auth.uid;
          function validWriterAppearance() {
            return request.resource.data.get('appearance',null) == null || (
              request.resource.data.appearance is map
              && request.resource.data.appearance.keys().hasOnly(['fontFamily','fontSizePct','color','textAlign','sections'])
              && request.resource.data.appearance.get('sections',{}) is map
              && request.resource.data.appearance.get('sections',{}).keys().hasOnly(['title','subtitle','content'])
              && request.resource.data.appearance.keys().hasAll(['fontFamily','fontSizePct','color','textAlign'])
              && request.resource.data.appearance.fontFamily in ['serif','sans-serif','monospace']
              && request.resource.data.appearance.fontSizePct in [80,90,100,110,120,130,140]
              && request.resource.data.appearance.color in ['#111827','#374151','#1d4ed8','#991b1b','#166534']
              && request.resource.data.appearance.textAlign in ['left','center','right','justify']
            );
          }
          allow get: if teacher() || (
            hasPaperAccess(paperId) && articleId == request.auth.uid
            && (resource == null || resource.data.authorUid == request.auth.uid)
          );
          allow list, delete: if teacher();
          allow create: if teacher() || (
            hasPaperAccess(paperId) && paperEditable(paperId)
            && articleId == request.auth.uid
            && request.resource.data.keys().hasOnly(['authorUid','title','subtitle','content','appearance','submitted','updatedAt'])
            && request.resource.data.authorUid == request.auth.uid
            && request.resource.data.title is string
            && request.resource.data.title.size() <= 200
            && request.resource.data.get('subtitle','') is string
            && request.resource.data.get('subtitle','').size() <= 250
            && request.resource.data.content is string
            && request.resource.data.content.size() <= 100000
            && validWriterAppearance()
            && request.resource.data.submitted is bool
            && request.resource.data.updatedAt == request.time
          );
          allow update: if teacher() || (
            hasPaperAccess(paperId) && paperEditable(paperId)
            && articleId == request.auth.uid
            && (
              (resource.data.submitted != true && (
                !exists(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articleUnlockRequests/$(articleId))
                || get(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articleUnlockRequests/$(articleId)).data.status == 'CLOSED'
              ))
              ||
              (resource.data.submitted == true
                && request.resource.data.submitted == true
                && exists(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articleUnlockRequests/$(articleId))
                && get(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articleUnlockRequests/$(articleId)).data.status == 'APPROVED'
                && getAfter(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articleUnlockRequests/$(articleId)).data.status == 'CLOSED'
                && getAfter(/databases/$(database)/documents/teachers/${uid}/newspapers/$(paperId)/articleUnlockRequests/$(articleId)).data.closedAt == request.time)
            )
            && resource.data.authorUid == request.auth.uid
            && request.resource.data.authorUid == request.auth.uid
            && request.resource.data.diff(resource.data).affectedKeys()
              .hasOnly(['title','subtitle','content','appearance','submitted','updatedAt'])
            && request.resource.data.title is string
            && request.resource.data.title.size() <= 200
            && request.resource.data.get('subtitle','') is string
            && request.resource.data.get('subtitle','').size() <= 250
            && request.resource.data.content is string
            && request.resource.data.content.size() <= 100000
            && validWriterAppearance()
            && request.resource.data.submitted is bool
            && request.resource.data.updatedAt == request.time
          );
        }
      }

      match /{document=**} {
        allow read, write: if teacher();
      }
    }
    match /{document=**} { allow read, write: if false; }
  }
}`;
}

const scopes='openid email profile https://www.googleapis.com/auth/cloud-platform';
export function approvalInterruption(type?:string){
  const message=type==='popup_failed_to_open'?'Google 승인 창을 열지 못했습니다. 주소창에서 이 사이트의 팝업을 허용한 뒤 다시 시도하세요.':
    type==='popup_closed'?'승인이 끝나기 전에 창이 닫혔습니다. 다시 시도하고 Google 승인 화면을 끝까지 진행하세요.':
    type==='denied'?'Google 관리 권한을 받지 못했습니다. 교사 계정을 선택하고 Firebase 설정 권한 요청을 확인하세요.':
    'Google 권한 요청이 중단되었습니다. 창을 다시 열어 승인해 주세요.';
  return Object.assign(Error(message),{name:'ApprovalInterrupted'});
}
async function authorize(clientId:string, ownerSub:string):Promise<string> {
  if(!clientId || !ownerSub)throw Error('교사 로그인 정보가 없습니다.');
  const google=window.google?.accounts?.oauth2;
  if(!google?.initTokenClient)throw Error('Google 권한 승인 모듈이 준비되지 않았습니다.');
  const token=await new Promise<string>((resolve,reject)=>{
    google.initTokenClient({
      client_id:clientId, scope:scopes, prompt:'consent',
      callback:(v:{access_token?:string;error?:string})=>
        v.access_token&&!v.error?resolve(v.access_token):reject(approvalInterruption('denied')),
      error_callback:(event:{type?:string})=>reject(approvalInterruption(event?.type))
    }).requestAccessToken({prompt:'consent'});
  });
  const info=await api(token,'https://www.googleapis.com/oauth2/v3/userinfo');
  if(info.sub!==ownerSub)throw Error('프로젝트 설정 권한을 승인한 Google 계정이 교사 로그인 계정과 다릅니다.');
  return token;
}
async function api(token:string,url:string,method='GET',body?:unknown):Promise<any>{
  const response=await fetch(url,{
    method,
    headers:{Authorization:'Bearer '+token,...(body===undefined?{}:{'Content-Type':'application/json'})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),
  });
  if(response.status===404)return {notFound:true};
  const data=await response.json().catch(()=>({}));
  if(!response.ok){
    const message=String(data.error?.message||data.message||'설정 요청 실패 (HTTP '+response.status+')');
    if(/Identity Toolkit API has not been used|Identity Toolkit API.*disabled/i.test(message)){
      const number=message.match(/project\s+(\d+)/i)?.[1];
      const target=number?('?project='+number):'';
      throw Error('Firebase 인증에 필요한 Identity Toolkit API가 비활성화되어 있습니다. '+
        'Google Cloud의 API 설정에서 한 번 활성화한 뒤 다시 실행하세요. '+
        'https://console.cloud.google.com/apis/library/identitytoolkit.googleapis.com'+target+
        (number?' (오류가 가리킨 프로젝트 번호: '+number+')':''));
    }
    throw Error(message);
  }
  return data;
}
const pause=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
/**
 * A few Google endpoints return a terminal sentinel ("DONE_OPERATION") instead
 * of the name of a pollable long-running operation. Never send that sentinel to
 * an operations.get endpoint. Always verify the actual service/database state.
 */
export function isPollableGoogleOperation(name:unknown):name is string{
  return typeof name==='string'
    && /^((projects\/[^/]+\/databases\/[^/]+\/operations\/[^/]+)|(operations\/[^/]+))$/.test(name)
    && name!=='DONE_OPERATION';
}
async function wait(token:string,name:string){
  if(!isPollableGoogleOperation(name))return;
  for(let i=0;i<30;i++){
    const op=await api(token,'https://firestore.googleapis.com/v1/'+name.replace(/^\//,''));
    if(op.done){if(op.error)throw Error(op.error.message||'데이터베이스 준비 실패');return;}
    await pause(2000);
  }
  throw Error('Firestore 데이터베이스 생성 작업이 아직 진행 중입니다. 기존 프로젝트를 유지하고 상태를 확인해 주세요.');
}
async function service(token:string,projectId:string,serviceName:string){
  const url=`https://serviceusage.googleapis.com/v1/projects/${projectId}/services/${serviceName}`;
  const before=await api(token,url);
  // Idempotency: if this API is already enabled, do not request another job.
  if(before.state==='ENABLED')return;
  if(before.notFound)throw Error(serviceName+' API를 찾지 못했습니다. Google Cloud 프로젝트와 API 설정을 확인해 주세요.');
  const operation=await api(token,url+':enable','POST',{});
  if(operation.error)throw Error(operation.error.message||serviceName+' 활성화 실패');
  const operationName=String(operation.name||'');
  if(isPollableGoogleOperation(operationName)&&!operation.done){
    let completed=false;
    for(let i=0;i<25;i++){
      const status=await api(token,'https://serviceusage.googleapis.com/v1/'+operationName.replace(/^\//,''));
      if(status.done){
        if(status.error)throw Error(status.error.message||serviceName+' 활성화 실패');
        completed=true;break;
      }
      await pause(1500);
    }
    // A service may reach ENABLED even if the operation endpoint does not
    // report done promptly; check the authoritative resource below.
    if(!completed){ /* Verify the service state before reporting any failure. */ }
  }
  for(let i=0;i<20;i++){
    const current=await api(token,url);
    if(current.state==='ENABLED')return;
    await pause(1500);
  }
  throw Error(serviceName+' 활성화 완료를 확인하지 못했습니다. 프로젝트 API 설정을 확인하고 재시도해 주세요.');
}
async function database(token:string,projectId:string,region:string){
  const endpoint=`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)`;
  const current=await api(token,endpoint);
  if(!current.notFound){
    if(current.type!=='FIRESTORE_NATIVE')throw Error('기존 데이터베이스의 모드가 Firestore Native가 아닙니다.');
    return;
  }
  const operation=await api(token,`https://firestore.googleapis.com/v1/projects/${projectId}/databases?databaseId=(default)`,'POST',{
    type:'FIRESTORE_NATIVE',locationId:region
  });
  if(operation.error)throw Error(operation.error.message||'데이터베이스 생성 실패');
  if(isPollableGoogleOperation(operation.name))await wait(token,operation.name);
  // Verify actual database state, including terminal or missing operation name.
  for(let i=0;i<30;i++){
    const status=await api(token,endpoint);
    if(!status.notFound){
      if(status.type!=='FIRESTORE_NATIVE')throw Error('생성된 데이터베이스가 Firestore Native 모드가 아닙니다.');
      return;
    }
    await pause(2000);
  }
  throw Error('Firestore 생성 완료 여부를 확인하지 못했습니다. 기존 프로젝트에서 데이터베이스 상태를 확인해 주세요.');
}
async function ensureGoogleAuthProvider(token:string,projectId:string){
  const name=`projects/${projectId}/defaultSupportedIdpConfigs/google.com`;
  const url='https://identitytoolkit.googleapis.com/admin/v2/'+name;
  const current=await api(token,url);
  if(current.notFound){
    // Google provider creation requires an OAuth client ID AND a confidential
    // client secret. Never request, expose or persist that secret in a
    // GitHub Pages browser app.
    throw Error('GOOGLE_PROVIDER_NOT_CONFIGURED: Firebase 콘솔 → Authentication → [시작하기](처음인 경우) → [로그인 방법] → [Google]을 사용 설정하고 프로젝트 지원 이메일을 선택해 저장한 다음, WePress 2단계에서 [Google·익명 로그인 설정 확인]을 눌러 주세요. 교사 개인 프로젝트에 최초 한 번만 필요한 설정입니다.');
  }else if(!current.enabled){
    await api(token,url+'?updateMask=enabled','PATCH',{...current,enabled:true});
  }
}
/**
 * Anonymous sign-in supports students without Google accounts.
 * An OAuth-approved project owner may enable this sign-in method without
 * supplying or handling any confidential OAuth client secret.
 */
async function ensureAnonymousAuthProvider(token:string,projectId:string){
  const url='https://identitytoolkit.googleapis.com/admin/v2/projects/'+projectId+'/config';
  const config=await api(token,url);
  if(config.notFound)throw Error('Firebase Authentication 구성이 준비되지 않았습니다.');
  if(config.signIn?.anonymous?.enabled===true)return;
  await api(token,url+'?updateMask=signIn.anonymous.enabled','PATCH',{
    signIn:{anonymous:{enabled:true}}
  });
}
/**
 * Stage-2 prerequisite: verify the teacher's Google sign-in provider before
 * attempting the step-3 database/security initialization. No client secret
 * is ever requested or stored by the browser.
 */
export async function verifyPersonalGoogleAuthProvider(args:{
  connection:FirebaseConnection;clientId:string;ownerSub:string;
  googleIdToken:string;email:string;
}):Promise<void>{
  if(args.connection.ownerSub!==args.ownerSub)
    throw Error('다른 교사 계정의 Firebase 프로젝트를 점검할 수 없습니다.');
  assertPersonalProject(args.connection.projectId);
  const token=await authorize(args.clientId,args.ownerSub);
  await service(token,args.connection.projectId,'identitytoolkit.googleapis.com');
  await ensureGoogleAuthProvider(token,args.connection.projectId);
  try{
    // Anonymous sign-in is required for students without Google accounts.
    // The teacher's explicit OAuth authorization enables it safely via admin API.
    await ensureAnonymousAuthProvider(token,args.connection.projectId);
  }catch(error){
    throw Error('ANONYMOUS_PROVIDER_NOT_CONFIGURED: 학생용 익명 로그인을 자동으로 활성화하지 못했습니다. Firebase 콘솔 → Authentication → 로그인 방법 → 익명 → 사용 설정 → 저장을 완료한 다음 [Google·익명 로그인 설정 확인]을 다시 눌러 주세요. 세부 오류: '+(error instanceof Error?error.message:String(error)));
  }
  // A provider can be enabled while the WePress OAuth client belongs to a
  // different Google Cloud project. Verify actual Firebase sign-in here, not
  // later during Firestore security-rule configuration.
  try{
    await connectTeacherFirestore(args.connection,args.googleIdToken,args.email);
  }catch(error){
    const message=error instanceof Error?error.message:String(error);
    if(/id_token is not allowed|audience.*not authorized|Invalid Idp Response|auth\/invalid-credential/i.test(message)){
      throw Error('GOOGLE_OAUTH_CLIENT_NOT_ALLOWED: Google 로그인은 켜져 있지만 WePress OAuth 클라이언트 ID가 이 Firebase 프로젝트에서 허용되지 않았습니다. Firebase 콘솔 → Authentication → 로그인 방법 → Google을 눌러 [외부 프로젝트의 클라이언트 ID 허용 목록]을 펼치고 WePress 클라이언트 ID '+args.clientId+' 를 추가해 저장하세요. 그다음 이 단계에서 다시 확인해 주세요. 원본 오류: '+message);
    }
    throw Error('FIREBASE_TEACHER_SIGNIN_FAILED: Firebase에 교사 계정으로 실제 로그인하지 못했습니다. Google 제공업체의 외부 클라이언트 ID 허용 목록과 인증된 계정을 확인해 주세요. 세부 오류: '+message);
  }
}

/**
 * Only a canonical deny-all ruleset can be replaced automatically.
 * A ruleset containing any custom match, method, or permission is rejected.
 */
export function isDefaultDenyRules(source:string):boolean{
  const compact=source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,'')
    .replace(/\s+/g,'');
  return /^(rules_version='2';)?servicecloud\.firestore\{match\/databases\/\{database\}\/documents\{match\/\{document=\*\*\}\{allowread,write:iffalse;\}\}\}$/.test(compact);
}
/**
 * Firebase Rules projects.releases.patch expects UpdateReleaseRequest, NOT a
 * flat Release object. The release object and update mask belong in the JSON
 * request body. See Firebase Rules REST v1 projects.releases.patch.
 */
export function makeReleasePatchRequest(releaseName:string,rulesetName:string){
  if(!/^projects\/[^/]+\/releases\/cloud\.firestore(?:\/[^/]+)?$/.test(releaseName)||
     !/^projects\/[^/]+\/rulesets\/[^/]+$/.test(rulesetName)||
     releaseName.split('/')[1]!==rulesetName.split('/')[1]){
    throw Error('보안 규칙 갱신 대상 프로젝트가 올바르지 않습니다.');
  }
  return {
    release:{name:releaseName,rulesetName},
    updateMask:'rulesetName'
  };
}

/** Published content is authoritative. The version comment alone cannot prove a match. */
export function classifyPersonalRules(source:string,uid:string){
  const normalize=(s:string)=>s.replace(/\r\n/g,'\n').trim();
  if(normalize(source)===normalize(ownerPinnedRules(uid)))
    return {status:'current' as const,version:WEPRESS_PERSONAL_RULES_VERSION};
  if(isDefaultDenyRules(source))return {status:'unconfigured' as const,version:null};
  const owners=[...source.matchAll(/^\/\/ WEPRESS_OWNER_UID:([^\s]+)\s*$/gm)];
  const markers=[...source.matchAll(/^\/\/ WEPRESS_RULES_V(\d+)\b/gm)];
  const version=markers.length===1?Number(markers[0][1]):null;
  if(owners.length===1&&owners[0][1]===uid&&version&&version<WEPRESS_PERSONAL_RULES_VERSION)
    return {status:'outdated' as const,version};
  return {status:'custom' as const,version:null};
}

async function readPublishedRules(token:string,projectId:string,name:string,uid:string){
  if(!name||!/^projects\/[^/]+\/rulesets\/[^/]+$/.test(name)||name.split('/')[1]!==projectId)
    throw Error('규칙 게시 위치가 연결된 Firebase 프로젝트와 일치하지 않습니다.');
  const ruleset=await api(token,'https://firebaserules.googleapis.com/v1/'+name);
  if(ruleset.notFound)throw Error('게시된 규칙을 읽을 수 없습니다. 잠시 후 다시 확인하세요.');
  const files=ruleset.source?.files;
  if(!Array.isArray(files)||files.length!==1||files[0].name!=='firestore.rules')
    return {status:'custom' as const,version:null};
  const source=String(files[0].content||'');
  const status=classifyPersonalRules(source,uid);
  if(status.status==='outdated'&&status.version===13){
    // The marker alone can survive hand edits. Compare with the shipped V13
    // template, ignoring only line endings, outer whitespace and owner ID.
    const normalized=source.trim().replace(/\r\n/g,'\n');
    const canonical=normalized.replace('// WEPRESS_OWNER_UID:'+uid,'// WEPRESS_OWNER_UID:\0')
      .replaceAll('/teachers/'+uid+'/', '/teachers/\0/')
      .replaceAll('/teachers/'+uid+' {','/teachers/\0 {')
      .replaceAll("'"+uid+"'", "'\0'");
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical));
    const fingerprint=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
    if(fingerprint!=='5ca5a52ffe308524532acacd5c5340a88f8691384bab04c670530235bb3bd3a2')
      return {status:'custom' as const,version:null};
  }
  return status;
}

/** User-triggered, read-only inspection of the ACTUALLY published Firestore
 * ruleset. Never infer server state solely from a previous local setup flag.
 * Google Cloud management access is requested only after a teacher clicks.
 */
export async function inspectPersonalFirestoreRules(args:{
  connection:FirebaseConnection;clientId:string;ownerSub:string;
  googleIdToken:string;email:string;
}):Promise<{status:'current'|'outdated'|'custom'|'unconfigured';version:number|null}>{
  if(args.connection.ownerSub!==args.ownerSub)
    throw Error('다른 교사 계정의 Firebase 규칙을 확인할 수 없습니다.');
  assertPersonalProject(args.connection.projectId);
  const token=await authorize(args.clientId,args.ownerSub);
  const teacher=await connectTeacherFirestore(args.connection,args.googleIdToken,args.email);
  const projectId=args.connection.projectId;
  const release=await api(token,'https://firebaserules.googleapis.com/v1/projects/'+projectId+'/releases/cloud.firestore');
  if(release.notFound)return {status:'unconfigured',version:null};
  return readPublishedRules(token,projectId,String(release.rulesetName||''),teacher.uid);
}
async function releaseRules(token:string,projectId:string,uid:string){
  const releaseName=`projects/${projectId}/releases/cloud.firestore`;
  const current=await api(token,'https://firebaserules.googleapis.com/v1/'+releaseName);
  if(!current.notFound){
    const status=await readPublishedRules(token,projectId,current.rulesetName,uid);
    if(status.status==='current')return current.rulesetName;
    if(status.status==='custom')
      throw Error('다른 교사의 규칙이거나 직접 수정한 규칙입니다. 기존 설정을 보호하기 위해 변경하지 않았습니다.');
  }
  const compiled=await api(token,`https://firebaserules.googleapis.com/v1/projects/${projectId}/rulesets`,'POST',{
    source:{files:[{name:'firestore.rules',content:ownerPinnedRules(uid)}]}
  });
  if(!compiled.name)throw Error('보안 규칙 생성 결과가 올바르지 않습니다.');
  const latest=await api(token,'https://firebaserules.googleapis.com/v1/'+releaseName);
  if(latest.rulesetName!==current.rulesetName||!!latest.notFound!==!!current.notFound)
    throw Error('다른 창에서 규칙이 바뀌었습니다. 실제 규칙을 다시 확인하세요.');
  if(current.notFound){
    await api(token,`https://firebaserules.googleapis.com/v1/projects/${projectId}/releases`,'POST',{
      name:releaseName,rulesetName:compiled.name
    });
  }else{
    // UpdateReleaseRequest wraps the Release in "release". Sending
    // rulesetName at the top level results in INVALID_ARGUMENT:
    // "Unknown name \"rulesetName\": Cannot find field".
    await api(token,'https://firebaserules.googleapis.com/v1/'+releaseName,'PATCH',
      makeReleasePatchRequest(releaseName,compiled.name));
  }
  return compiled.name;
}
export async function preparePersonalFirestore(args:{
  rulesOnly?:boolean;
  connection:FirebaseConnection;clientId:string;ownerSub:string;
  googleIdToken:string;email:string;region?:'asia-northeast3'|'asia-northeast1';
  onProgress?:(message:string)=>void;
}):Promise<{projectId:string;uid:string}>{
  const {connection,ownerSub}=args;
  if(connection.ownerSub!==ownerSub)throw Error('다른 Google 계정의 저장 공간은 설정할 수 없습니다.');
  assertPersonalProject(connection.projectId);
  if(args.rulesOnly&&connection.status!=='READY')throw Error('먼저 수업용 Firebase 연결을 완료하세요.');
  const region=args.region||'asia-northeast3';
  const progress=(s:string)=>args.onProgress?.(s);
  progress('Google 프로젝트 관리 권한 요청');
  const token=await authorize(args.clientId,ownerSub);
  try{
    if(!args.rulesOnly){
      progress('Firestore API 사용 상태 확인');
      await service(token,connection.projectId,'firestore.googleapis.com');
      progress('Firebase 인증 API 사용 상태 확인');
      await service(token,connection.projectId,'identitytoolkit.googleapis.com');
      progress('Firestore 보안 규칙 API 사용 상태 확인');
      await service(token,connection.projectId,'firebaserules.googleapis.com');
      progress('개인 데이터베이스 준비');
      await database(token,connection.projectId,region);
      progress('교사 Google 로그인 활성화');
      await ensureGoogleAuthProvider(token,connection.projectId);
      progress('학생용 익명 인증 준비');
      await ensureAnonymousAuthProvider(token,connection.projectId);
    }
    progress('교사 개인 Firebase 계정 인증');
    const ctx=await Promise.race([
      connectTeacherFirestore(connection,args.googleIdToken,args.email),
      new Promise<never>((_,reject)=>setTimeout(()=>reject(
        Error('Firebase 교사 인증이 30초 이상 응답하지 않습니다. Authentication 로그인 제공업체 및 허용된 OAuth 클라이언트 ID를 확인해 주세요.')
      ),30000))
    ]);
    progress('교사와 학생의 역할에 맞게 보안 규칙 적용');
    const targetRuleset=await releaseRules(token,connection.projectId,ctx.uid);
    // The Rules API confirms a release before Firestore's serving layer has
    // necessarily received it. Confirm the release target, then retry only
    // transient permission-denied errors for a short bounded window.
    progress('보안 규칙 게시 상태 확인');
    const activeRelease=await api(token,
      'https://firebaserules.googleapis.com/v1/projects/'+connection.projectId+'/releases/cloud.firestore');
    if(activeRelease.notFound||activeRelease.rulesetName!==targetRuleset||!/^projects\/[^/]+\/rulesets\/[^/]+$/.test(String(activeRelease.rulesetName||''))){
      throw Error('Firestore 보안 규칙 게시 상태를 확인하지 못했습니다. 새 프로젝트를 만들지 말고 잠시 후 다시 시도해 주세요.');
    }
    const afterRules=async(label:string,action:()=>Promise<void>)=>{
      const delays=[0,1500,2500,4000,6000];
      for(let attempt=0;attempt<delays.length;attempt++){
        if(delays[attempt])await pause(delays[attempt]);
        try{await action();return;}
        catch(error){
          const message=error instanceof Error?error.message:String(error);
          const permissionDenied=/permission-denied|missing or insufficient permissions/i.test(message);
          if(!permissionDenied)throw Error(label+' 실패: '+message);
          if(attempt===delays.length-1)
            throw Error(label+'에서 Firestore 접근 권한이 거부되었습니다. 보안 규칙 전파를 기다려도 해결되지 않았습니다. 기존 프로젝트의 Firestore 데이터베이스, 규칙 게시 상태, 교사 Firebase Google 로그인 계정이 일치하는지 확인한 후 [저장 공간 준비 및 연결 확인]을 다시 실행하세요. 원본 오류: '+message);
          progress(label+' · 새 보안 규칙 반영 대기 ('+(attempt+1)+'/'+delays.length+')');
        }
      }
    };
    // A teacher-only marker allows the classroom UI to refuse student
    // onboarding until the stricter approved-only rules have really been
    // published to the teacher's project.
    progress('교사 전용 보안 설정 저장 확인');
    await afterRules('교사 전용 보안 설정 저장',()=>setDoc(
      doc(ctx.db,'teachers',ctx.uid,'securityStatus','rules'),
      {version:WEPRESS_PERSONAL_RULES_VERSION,updatedAt:serverTimestamp()},{merge:true}
    ));
    progress('실제 쓰기·읽기 및 임시 데이터 삭제 확인');
    await afterRules('쓰기·읽기·삭제 확인',()=>verifyPersonalFirestoreWrites(ctx));
    progress(args.rulesOnly?'보안 규칙과 저장 확인 완료':'개인 저장 공간 초기화 완료');
    return {projectId:connection.projectId,uid:ctx.uid};
  }finally{
    // OAuth access token remains in memory only for this explicit operation.
  }
}

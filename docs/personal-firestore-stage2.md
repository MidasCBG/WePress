# WePress 개인 Firestore · 2단계

## 범위
- 교사마다 독립 Firebase 프로젝트와 `(default)` Firestore를 사용한다.
- 교사는 **동일 Google 계정**으로 Firebase Authentication에 로그인한다. Firebase `uid`를 데이터 소유자 키로 사용한다.
- `teachers/{firebaseUid}/...` 경로만 해당 교사가 읽고 쓸 수 있다.
- 기존 테스트용 신문사/원고의 자동 복사 및 삭제는 하지 않는다. 사용자가 이전 자료를 보존할 필요가 없다고 했으므로 신규 Firestore는 빈 상태에서 시작해도 된다.
- 기존 학생 API와 D1는 **아직 유지**한다. 이 브랜치를 기존 운영 환경에 바로 적용한다고 학생 데이터가 Firestore로 전환되지는 않는다.

## 준비
1. 교사가 Firebase 개인 프로젝트를 생성하거나 연결한다(기존 1단계 화면).
2. Firebase 콘솔에서 Firestore 데이터베이스를 **Native 모드**의 `(default)` DB로 생성한다. 리전은 생성 후 변경이 어려우므로 교사가 선택해야 한다.
3. Authentication에서 **Google 제공업체**를 활성화한다. 개인 Firebase 프로젝트마다 이 설정이 필요하다.
4. `firestore.rules`를 해당 **교사 개인 Firebase 프로젝트**에 배포한다. 예: `firebase deploy --only firestore:rules --project PROJECT_ID`. 주의: 다른 교사 프로젝트나 운영 중인 프로젝트의 기존 규칙을 덮어쓰지 말 것.
5. 교사 화면의 **내 Firestore 연결 점검** 버튼으로 실제 인증 및 읽기 성공 여부를 확인한다.

## 새 개인 Firestore 구조
```text
teachers/{firebaseUid}                         # sequence, teacher settings
teachers/{firebaseUid}/newspapers/{paperId}     # paper metadata, layout, editorial state
teachers/{firebaseUid}/newspaperCodes/{code}    # per-owner code uniqueness
teachers/{firebaseUid}/creationRequests/{uuid}  # idempotency receipt
teachers/{firebaseUid}/newspapers/{paperId}/articles/{articleId} # planned articles
```

## 생성 수량 문제
`createPersonalNewspapers(ctx,draft,count,requestId)`는 1~20개 정수만 받아 한 Firestore 트랜잭션으로 **정확히 count개**의 신문사 및 receipt를 생성한다. 같은 requestId가 재전송되면 기존 receipt를 반환하고 새 문서는 생성하지 않는다. 코드 충돌은 모두 롤백된다. 원래 2개 요청 시 9개가 생긴 문제의 기존 D1 원인을 이 함수만으로 수정했다고 볼 수는 없다.

## 절대 지켜야 할 데이터 보안
- Firebase 웹 API 키는 공개 설정값이며 **보안 키가 아니다**. 실제 접근 제한은 Firebase Authentication + Firestore rules에 의존한다.
- `Google sub`와 `Firebase auth.uid`는 동일하다고 가정하지 않는다.
- 학생에게 교사 Firebase ID 토큰, 관리자 OAuth 토큰, 서비스 계정 키를 전달하지 않는다.
- 학생 초대 코드만으로 읽기/쓰기 허용 규칙을 만들지 않는다.
- 학생 참여, 기사 제출, 동시 편집, 신문 발간은 **별도 학생 게이트웨이**에서 학교·신문사·학생 세션을 검증하기 전까지 개인 Firestore에서 활성화하지 않는다. 모든 학생의 직접 Firestore 접근은 명시적으로 거부된다.
- Firebase Admin SDK나 서버 OAuth는 Firestore 보안 규칙을 우회할 수 있으므로 서버에서도 권한을 검증해야 한다.
- 실제 학생 정보 운영 전 교사 A / 교사 B / 미로그인 사용자 / 위조 학생 요청에 대한 거부 테스트를 완료한다.

## 검증 항목
- 올바른 프로젝트에서 인증한 교사가 자신의 자료를 읽을 수 있어야 함
- Google 로그인이 비활성화되거나 프로젝트가 다르면 오류가 나야 함
- 다른 Firebase UID의 `teachers/{uid}` 경로는 읽기와 쓰기가 모두 거부돼야 함
- 미인증 접근 및 학생 직접 접근은 모두 거부돼야 함
- 신규 발급 수량 1,2,9,20에 대해 결과가 정확히 일치해야 함
- 동일 requestId로 반복 요청해도 한 번만 생성돼야 함
- 잘못된 요청 수량이나 코드 중복 시 일부 데이터가 생기면 안 됨

## 미완료 작업
- 실제 교사 프로젝트의 Firestore 생성 및 규칙 배포(사용자 Google OAuth 승인이 필요한 단계)
- 학생용 최소 권한 API 및 학생 세션 검증
- 전체 기사/신문 발간 API의 Firestore 구현과 전면 전환
- 배포 환경에서 다중 교사·학생 E2E 보안 테스트

이 단계에서 추가된 코드는 교사 Firestore 인증·점검·원자적 생성 API를 **별도 기능으로 준비한 것**이며, 아직 운영 경로의 기존 저장 API를 교체하지 않는다.

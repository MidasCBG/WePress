# WePress 개인 Firestore · 2단계 개발 기록

## 교사 개인 프로젝트 하나
- WePress에 로그인한 Google 계정으로 한 개인 Firebase 프로젝트를 연결한다.
- 한 프로젝트의 `teachers/{ownerFirebaseUid}/classrooms/{year}-g{grade}-c{classNum}`에 학년도·학급 분류를 저장한다.
- `teachers/{ownerFirebaseUid}/newspapers/{id}`에는 신문사 메타데이터, `newspaperCodes/{code}`에 코드 예약, `creationRequests/{uuid}`에 중복 방지 영수증을 저장한다.
- 여기서 '폴더'는 Firestore의 분류 문서이며, Firebase 프로젝트를 추가 생성하지 않는다.
- 기존 신문·학생·원고의 테스트 데이터는 자동 이전하지 않으며, 기존 데이터의 삭제 작업도 자동 수행하지 않는다.

## WePress 안에서 개인 데이터베이스 초기화
1. Google 계정으로 로그인한다.
2. 개인 Firebase 프로젝트를 생성하거나 기존 프로젝트 연결/Drive 복원을 실행한다.
3. **내 데이터베이스·보안 자동 설정**을 누르고 Google Cloud 프로젝트 관리 권한을 승인한다.
4. 최초 데이터베이스 위치를 서울(기본) 또는 도쿄로 선택한다. 리전은 생성 후 변경하기 어려우며 기존 DB가 있으면 현재 리전을 사용한다.
5. WePress가 필요한 API 활성화, 기본 Firestore Native DB 확인/생성, Google 로그인 공급자 준비, Google 교사 인증, 소유 교사 UID가 고정된 Firestore 규칙 적용을 시도한다.
6. **내 Firestore 연결 점검**으로 실제 해당 계정에서 인증·쓰기·읽기·임시 데이터 삭제를 확인한다.
7. 학년도·학급 보관함을 생성·조회한다.

**주의:** 위 절차는 개발 브랜치에 구현됐고 실제 교사 Google 계정으로 엔드투엔드 검증하지 않았다.
API 접근 권한·Google OAuth 동의 설정·조직 관리 정책 또는 호출 API의 지원 여부에 따라 자동 설정이 실패할 수 있다.
실패 시 이전 단계가 부분적으로 완료됐을 수 있으며 무조건 새로운 프로젝트를 만들지 말고 **기존 프로젝트 연결**로 재시도한다.
Cloud 관리자 액세스 토큰은 브라우저 저장소에 보관하지 않는다.

## 소유권 검증
- `firestore.rules`는 누구도 접근할 수 없는 **기본 거부 규칙**이다. 안전한 기본값이며 운영자 데이터 읽기를 허용하지 않는다.
- WePress의 설정 절차가 Google Cloud 권한 승인을 받은 뒤 해당 프로젝트의 Firebase Auth 교사 UID를 인증하고,
  `ownerPinnedRules(uid)`를 생성하여 **그 UID의 Google 로그인만** 교사 경로에 접근할 수 있도록 적용한다.
- 모르는 기존 규칙을 자동 덮어쓰지 않는다. 이미 다른 소유자의 UID가 적용된 경우 설정을 거부한다.
- Firebase Auth UID는 Google `sub`와 동일하다고 가정하지 않는다.
- 교사 인증 및 Firestore 보안 규칙 외의 우회 통로(관리용 SDK·Cloud IAM)를 따로 관리해야 한다.
- 교사 권한을 학생에게 공유하거나 Web OAuth 관리자 토큰을 저장하지 않는다.

## 생성 수량·중복 방지
- `createPersonalNewspapers(ctx,draft,count,requestId)`는 요청 수량 1~20만 받아 트랜잭션 하나로 정확히 해당 개수의 문서·코드 예약·생성 영수증을 기록하도록 구현돼 있다.
- `requestId`는 클릭당 UUID 하나이고 동일 UUID 재전송은 이전 결과를 반환하므로 중복 생성하지 않는다.
- 4자리 코드는 학급 입장 인증수단으로서 충분한 보안 강도를 제공하지 않는다. 학생 참여 시 별도의 비공개 초대·확인 절차가 필요하다.
- **중요:** 이 신문 생성 API는 기존 UI의 D1 운영 경로와 아직 연결되지 않았다. 따라서 기존 운영 화면의 2개→9개 발생 문제가 새 Firestore에서 해결됐다고 단정할 수 없다.

## 자동화 검증
- `npm run build`: 프런트엔드 빌드
- `npx firebase emulators:exec --project demo-wepress-owner-security --only firestore "npm run test:firestore"`: 소유권 및 원자적 수량 테스트
- 현재 GitHub Actions `firestore-stage2-check.yml`에서 자동으로 실행하도록 구성했다.
- 실제 교사 개인 프로젝트와 다른 교사 계정 간 접근 검증은 OAuth 승인을 받은 프로젝트에서 별도로 실행해야 한다.

## 남은 2단계 통합 작업
- 신문사·기사·편집·발간을 개인 Firestore로 전환하고 신규 기사 저장 및 학생 세션을 보안 모델에 맞게 교체해야 한다.
- 학생은 Google 로그인이 없으므로 교사 Firebase 클라이언트에서 직접 Firestore 접근을 허용하지 않는다. 교사 승인 기반 참여/권한 게이트웨이가 필요하다.
- 각 교사 개인 프로젝트를 학생이 찾기 위한 안전한 초대 링크/라우팅도 필요하며 프로젝트 ID만으로 학생 접근 권한을 부여해서는 안 된다.
- 이 통합과 실제 프로젝트 E2E를 마치기 전까지 기존 운영 사이트/실제 학생 자료에 적용하지 않는다.

# WePress 교사별 Firebase 전환 설계 (v1.2.0, 안전한 단계적 전환)

**상태: 설계 및 프로젝트 생성 시범 기능. 실제 학생 기사 저장은 여전히 Cloudflare D1에서 운영됩니다.**
새 Firebase 프로젝트를 생성했다고 해서 기존 Cloudflare D1 자료가 이동하거나 학생 접속 방식이 전환되지는 않습니다.

## 역할 분담
1. **GitHub Pages**: 공개 React 웹앱.
2. **공통 Cloudflare Worker**: NEIS 비밀 인증키 및 학교 검색(24시간 이름별 캐시). 향후 4자리 코드만으로 교사 프로젝트를 찾을 때 필요한 **최소한의 학교·학년·반·코드 → Firebase 프로젝트 연결 레지스트리**도 중앙에서 관리해야 함. 코드만으로 프로젝트 탐색을 완전히 없앨 수는 없음. 이 레지스트리는 기사 본문과 학생 개인정보를 저장하지 않음.
3. **교사별 Firebase**: 교사 계정이 소유한 프로젝트에 학생 인증, 신문사·기사·지면 작업, 권한/퇴장 상태를 저장하는 목표 구조. **보안 규칙·익명 인증 및 데이터 이전을 검증한 뒤에만** 활성화.
4. **교사별 Google Drive**: 완성된 PDF, 이미지, 편집 가능한 원본 JSON 장기 보관.

## 1단계 실제 구현 보완 (2026-11-25)

- 교사 Google 계정과 추가 Cloud 프로젝트 관리 권한 승인을 **같은 Google 계정(sub)** 기준으로 검증합니다.
- WePress 안에서 새 프로젝트 ID를 자동 제안하고 바로 생성 또는 기존 프로젝트 연결을 선택할 수 있습니다.
- 새 프로젝트 생성·기존 프로젝트 연결은 Firebase Management API를 통해 교사의 실제 Cloud 접근 권한을 확인합니다.
- 최초 연결한 Firebase 웹앱 설정 중 `projectId`, `appId`, `apiKey`, `authDomain` 등 공개 웹앱 연결 정보만 로컬에 보관합니다.
- 원하는 경우 Google Drive `appDataFolder`에 연결 정보만 저장하고 다른 기기에서 같은 계정으로 승인 후 복원합니다.
- **중요:** 자동 연결은 현재 브라우저의 기존 로그인 계정에 보관된 연결 정보가 있을 때만 가능합니다. 다른 기기에서는 Google Drive의 설정 불러오기 버튼을 한 번 눌러야 하며, OAuth 범위 승인도 별도로 필요합니다.
- Google Drive 사용에는 Google Cloud 프로젝트에 Drive API 사용 설정 및 OAuth 앱의 사용자가 허용된 상태여야 할 수 있습니다.
- 프로젝트 생성/연결 및 Drive 설정 백업은 **Google 인증 API 실사용 검증 전의 시험 구현**이며, Firestore 실시간 동기화는 아직 구현하지 않았습니다.
- 관리 API 액세스 토큰은 브라우저 메모리의 개별 작업 동안에만 사용하고, Drive·로컬 스토리지에 저장하지 않습니다.
- 프로젝트 신규 생성이 중간 실패하면 만들어진 Google Cloud 프로젝트를 자동 삭제하지 않습니다. 기존 프로젝트 연결로 재시도할 수 있습니다.

## 교사 최초 설정
- 사용자가 기존 WePress Google 로그인 후 '내 Firebase 설정'을 열어 프로젝트 ID를 입력하고 프로젝트 생성 버튼을 직접 누름.
- Google Identity Services OAuth token client가 프로젝트 관리자 범위 `cloud-platform` 승인을 별도로 요청함. ID 토큰의 일반 로그인 권한과 다르며, 외부 사용자 이용을 위해 Google OAuth 동의 화면 및 범위 검증이 필요할 수 있음.
- 승인 시 Cloud Resource Manager의 `projects.create` → Service Usage `firebase.googleapis.com:enable` → Firebase Management `projects.addFirebase` → Firebase Web App 생성·구성 정보 조회를 차례로 요청.
- Cloud API 설정, 조직 정책, 프로젝트 생성 권한, 약관 동의, 호출 제한, 프로비저닝 지연으로 실패할 수 있음. 실패시 만들어진 부분 프로젝트가 남을 수 있으며 자동으로 파기하지 않음.
- 생성 결과 구성 정보는 **현재 브라우저의 localStorage에만** 보존하므로 **Google 로그인만으로 다른 기기에서 자동 복원하는 단계는 미구현**. 추후 사용자 Google Drive appDataFolder 등으로 안전한 교차기기 연결 정보 저장 필요.
- **중요:** 위 단계는 Firestore 인스턴스, Firebase Auth, Firestore Rules, 학생 초대 레지스트리의 완성을 의미하지 않음.

## 교실 범위와 신문사 코드 설계
- 학교는 화면 이름이 아니라 NEIS `시도교육청코드-학교코드`를 식별자로 사용.
- 담임교사는 `schoolId + grade + classNum + 4-digit code` 범위에서 신문사를 찾음.
- 같은 코드가 **다른 학교 또는 다른 학년·반**에 있어도 충돌하지 않도록 중앙 레지스트리의 스코프 키를 설계.
- 같은 학급에서 서로 다른 교사가 만든 신문사의 코드 충돌은 금지. 복수 학급 대상 교과교사 신문사는 해당 범위를 모두 예약하거나 학교·학년 단위 스코프 정책을 별도로 정의.
- 4자리 코드는 **위치 확인·입장 단서**일 뿐 본인 확인 수단이 아님. 악의적 추측 방지, 요청 속도 제한, 교사 승인 기능 등의 추가 통제 필요.

## 학생 참여·강제퇴장
- 학생은 학교·학년·반을 선택하고 코드를 입력.
- 학생 Firebase 익명 인증/멤버십을 사용할 계획이지만 Auth uid만으로 실제 학생 신원을 보증할 수는 없음.
- 교사는 자신의 스코프 학생만 목록에서 관리하고 퇴장시킬 수 있어야 함.
- D1 임시 구현은 `expelled_students` 테이블에 학생 ID를 기록하고 현재 세션 토큰·재접속 코드를 무효화. **기존 기사 원고는 삭제하지 않음.**
- **제약:** 이름만 바꾸거나 새 익명 계정으로 재가입하는 악의적 학생까지 막지는 못함. 실제 운영 전 교사 승인, 입장 실패 제한, 악성 재가입 통제 설계 필요.

## 필수 Firebase 보안
- 교사 프로젝트가 생성되기만 하면 학생에게 데이터 접근을 허용하지 않음. 기본 보안 규칙은 거부(deny-all).
- Firestore Rules는 익명 인증 학생의 범위/가입 기록을 확인한 뒤 해당 본인 원고만 읽고 편집할 수 있게 하고, 교사 및 편집장 권한은 검증된 인증 사용자에게만 부여.
- 학생 접근에 Google Cloud 관리자 OAuth 토큰이나 교사 Drive 토큰을 노출하지 말 것.
- 익명 Firebase Authentication을 활성화하고 App Check, 학교·학급 스코프, 코드 추측 방지, 다중 접속 및 저장 충돌 시나리오를 테스트할 것.
- Cloud Functions를 도입할 경우 Spark 무료 프로젝트에서 그대로 사용하기 어렵고 Blaze 요금제가 필요할 수 있음.
- NEIS 키는 Cloudflare Secrets에 그대로 유지. Firebase web config의 apiKey는 신문사 인증 비밀번호가 아니며 Rules가 보안을 담당.

## 전환 순서
1. [부분 구현] 교사별 Google API 프로젝트 생성·Firebase 웹앱 등록 실험 기능.
2. [구현 필요] 관리자 OAuth 설정·검증, 프로젝트 상태 검사, Firestore 생성, Auth/Rules 자동 프로비저닝, 프로젝트에 대한 실제 소유권 검증.
3. [구현 필요] 사용자 Google 로그인에 따른 교사별 프로젝트 연결 정보 교차기기 복원.
4. [구현 필요] 공통 스코프 코드 레지스트리 및 4자리 코드 충돌 제어, rate limit.
5. [구현 필요] D1 → 개인 Firestore 데이터 내보내기/전송/검증 (백업, 롤백).
6. [구현 필요] 기사·지면·학생 입장과 편집 실시간 동기화를 Firebase로 전환. 초반에는 기존 D1 폴백 유지.
7. [검증 필요] 교사 2명, 서로 다른 학교 및 같은 학교 다른 학급, 같은 코드, 학생 2명, 동시에 기사 작성, 퇴장/재접속, 이미지, 오프라인 복구 테스트.

## 운영 단계: D1 강제퇴장 및 NEIS 캐시
- 기존 운영 D1에서 `cloudflare/migration-student-recovery.sql` 적용 여부 확인.
- 새로 추가된 `cloudflare/migration-student-expel.sql` 실행.
- 최신 `cloudflare/worker.mjs` Worker Edit code에 반영·Deploy.
- `NEIS_API_KEY`, `DB`, `GOOGLE_CLIENT_ID`, `TEACHER_ALLOWED_EMAILS` 유지.
- Cloudflare Cache API는 지역 데이터센터 기준 캐시로, **캐시 적중은 나이스 상류 API 호출을 줄이지만 Worker 요청 자체를 완전히 없애지는 않음**.
- **교사별 Firebase 전환이 실제 완료되기 전에는 D1·Worker를 삭제하지 말 것.**

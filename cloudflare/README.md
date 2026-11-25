# WePress: Cloudflare D1 공유 서버 설치 안내

> **현재 이 폴더는 GitHub에 저장된 서버 코드입니다.** GitHub Pages는 Cloudflare Workers나 D1을 자동으로 설치하지 않습니다. D1 생성·Worker 바인딩·서버 배포를 완료해야만 교사와 학생 화면이 서로 연결됩니다.

## 1. D1 데이터베이스 생성

Cloudflare 대시보드 → Storage & Databases → D1 SQL Database → Create database:

- Database name: `wepress-db`
- Worker에서 사용할 Binding name: **`DB`**

D1 데이터베이스의 Console에서 [schema.sql](./schema.sql)을 실행하세요. Wrangler CLI 사용 시 다음 명령을 실행할 수 있습니다.

```bash
npx wrangler d1 execute wepress-db --remote --file=cloudflare/schema.sql
```

**주의:** 위 SQL은 새 D1 데이터베이스용입니다. 운영 중인 DB에는 무작정 재실행하거나 테이블 구조를 변경하지 말고 마이그레이션을 작성해야 합니다.

## 2. 기존 Worker에 D1 연결

기존 `wepress-neis-api` Worker를 계속 사용합니다.

1. Cloudflare → Workers & Pages → `wepress-neis-api` → Settings → Bindings
2. D1 Database 바인딩 추가: 이름 `DB`, 데이터베이스 `wepress-db`
3. Settings → Variables and Secrets에서 아래 환경변수 확인:
   - `NEIS_API_KEY` — **Secret** (기존 값 유지)
   - `GOOGLE_CLIENT_ID` — Google Cloud OAuth 웹 클라이언트 ID
   - `TEACHER_ALLOWED_EMAILS` — 로그인 허용할 교사 Google 이메일(쉼표로 여러 개 등록)
4. [worker.mjs](./worker.mjs)의 코드를 기존 Worker의 편집기에 적용하고 Deploy

**보안:** `TEACHER_ALLOWED_EMAILS`가 없으면 교사 API는 안전하게 실패하도록 설계되었습니다. 서비스 운영 전에 교사 명단과 계정 사용 정책을 설정하세요. Google Cloud의 Client Secret은 Worker나 GitHub에 넣지 않습니다.

## 3. API 확인

Worker 배포 완료 후 아래 주소를 열어서 응답을 확인합니다.

```text
https://wepress-neis-api.whiteplus20.workers.dev/api/v1/health
```

`{"ok":true,"version":"1.1.0","database":true}`가 보여야 합니다.

학교 검색 API도 계속 작동해야 합니다:

```text
https://wepress-neis-api.whiteplus20.workers.dev/api/schools?name=송신
```

## 4. GitHub Pages에서 공유 API 사용

GitHub → MidasCBG/WePress → Settings → Secrets and variables → Actions → **Variables → New repository variable**.

- Name: `WEPRESS_API_BASE_URL`
- Value: `https://wepress-neis-api.whiteplus20.workers.dev`

기존 `GOOGLE_CLIENT_ID` 변수도 반드시 확인하세요. 두 변수는 공개 URL/공개 OAuth Client ID이며 인증용 비밀번호가 아닙니다.

Variables 저장 후 Actions → Deploy WePress to GitHub Pages → Run workflow을 실행합니다.

이 변수를 설정하지 않으면 기존 WePress는 **시연 모드**로 실행되고, 타인에게 교사·학생 데이터가 공유되지 않습니다. 사용자는 시연 모드 안내 배너를 볼 수 있습니다.

## 5. Google Drive 저장 및 다시 불러오기

Google Cloud 프로젝트에서 **Google Drive API**를 활성화하세요. Google 인증 플랫폼에 필요한 동의 화면 및 테스트 계정을 설정한 뒤 다음 API 범위를 사용합니다:

```
https://www.googleapis.com/auth/drive.file
```

이 범위는 WePress가 만들었거나 사용자가 앱을 통해 연 파일의 접근 권한입니다. 실제 로그인(프로필)과 Drive 접근 권한 승인은 서로 별개로 나타날 수 있습니다.

교사는 신문사 검토 화면에서:
- **PNG 이미지 저장** 또는 **PDF 저장** — 실제 지면을 다운로드
- **편집본 저장 (.json)** — 제목, 본문, 레이아웃, 디자인을 담은 편집 가능한 프로젝트
- **편집본 불러오기** — 기존 코드, 교사, 명단은 유지한 채 편집 내용을 복원
- **Drive에 편집본 저장 / Drive 편집본 불러오기** — Google OAuth 접근 동의 후 개인 드라이브에 편집본 저장·목록 조회·복원
- **교사 최종 발간** — 학생의 발간 요청 후 승인하고 상태 변경. D1 서버 연결 시 학생 화면의 안내에도 반영

**학생 개인정보:** 편집본과 Drive 업로드 파일에 기사 내용, 학생의 글과 이름이 포함될 수 있습니다. 공유 폴더에 무단 공개하지 마세요. 개인정보 보존 기간·삭제 절차·교사 사용 승인을 마련한 뒤 운영하세요.

## 운영 전 필수 보안 점검

현재의 학급 접속은 학생이 입력한 이름·학급을 근거로 하며, 학교 등록이나 학생 신원을 별도로 검증하지 않습니다. 실제 학생 명단과 작업물을 운영 데이터로 수집하기 전에는 **교사가 발급한 학급 초대 코드, 등록 승인 및 권한 검증, 기록 삭제·보존 정책, 트래픽 제한**을 추가해야 합니다. 코드 저장 시 D1의 UNIQUE 제약 조건으로 동일 학교 내 중복 발급을 막지만 학생 신원 도용까지 막지는 못합니다.

로그인한 교사만 자신의 신문사·학급 자료에 접근할 수 있도록 서버의 Google ID 토큰을 검증하고 허용 이메일을 확인합니다. 학생은 세션 토큰으로 자신의 신문사 범위에 접근합니다. 학생의 전체 학교별 목록이 공개되지 않도록 배정되지 않은 신문사 입장 코드는 응답에서 숨깁니다.

### 기능 구현 범위와 추가 개발 항목

현재 D1 API는 학생 입장·신문사 선택·학생 명단·코드 검증·기사 저장·편집장 지면 저장·발간 요청·최종 발간·발간 이벤트를 지원하도록 작성했습니다. 기사 이미지 용량, 설문 조사의 모든 교차 기기 실시간 동기화, 학생 이름의 중복/사칭 방지, 온라인 동시 편집 충돌 해결, 대량 접속 부하 검증은 추가 구현과 실제 서비스 테스트가 필요합니다.

서버의 배포 완료와 실제 교사/학생 두 브라우저 간 시험을 모두 통과하기 전까지 운영 완료로 판단하지 마세요.


## v1.1.3 이어하기 코드 / 임시저장 서버 변경 적용

기존 데이터베이스에 처음부터 새 schema.sql 전체를 적용하지 말고, D1 Console에서 다음 파일의 단일 CREATE TABLE 명령만 실행합니다.

[student_recovery SQL](./migration-student-recovery.sql)

성공 확인: `SELECT name FROM sqlite_master WHERE type='table' AND name='student_recovery';`

이후 최신 [worker.mjs](./worker.mjs) 전체를 기존 `wepress-neis-api`의 코드 편집기에 붙여넣고 Deploy하세요. 새로 접속하는 학생에게만 개인별 24자리 이어하기 코드가 발급됩니다. 기존에 등록된 학생은 이전 세션 토큰으로 접속할 수 있으나 소급 발급 기능은 아직 없습니다.

학생 기사 임시저장 요청에는 `autosave:true`를 전달하며, 이때 신문사 지면 확정 버전을 증가시키지 않습니다. 수동 최종 기사 제출에서만 버전을 증가시킵니다.

공용 컴퓨터의 브라우저 임시본 및 이어하기 코드 관리에 주의해야 하며, 운영 전 학급 초대/권한 관리와 개인정보 삭제 정책 마련이 필요합니다.


## v1.2.0 NEIS 캐시 및 학생 강제퇴장

- 24시간 동일 검색어에 대한 Cloudflare Cache API 캐시를 적용했습니다. 나이스 호출을 줄이지만 Worker 호출 전체를 없애는 것은 아닙니다.
- 기존 D1 Console에서 [학생 퇴장 테이블 추가](./migration-student-expel.sql)의 CREATE TABLE SQL을 실행한 후 최신 [worker.mjs](./worker.mjs)를 배포해야 합니다.
- 교사는 자신이 관리하는 신문사 범위의 학생 접속을 무효화할 수 있습니다. 기존 기사 원고는 보존됩니다.
- 새 계정으로 재가입하는 악의적 학생까지 막는 것은 아니므로 실제 수업에서 교사의 참여 확인이 필요합니다.
- 교사 개인 Firebase 프로젝트 생성 화면은 프런트엔드 **시험 기능**으로, 현재 Cloudflare D1 기반 신문 운영과 별개입니다. 전체 계획은 [설계 문서](../docs/FIREBASE_TEACHER_PROJECT_PLAN.md) 참조.

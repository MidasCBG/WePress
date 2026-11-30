# WePress 공통 Firebase 학급 디렉터리 전환

## 확정된 운영 흐름

- **교사:** 학교·학년·반·이름 및 Google 인증 → 개인 Firebase에 학급방 자동 생성 → 공통 Firebase 디렉터리에 학교·학년·반별 개인 Firebase 연결 정보 등록
- **학생:** 학교 검색(Firebase Cloud Function에서 NEIS 조회) → 학년·반·이름 → **우리 반 입장하기** → 공통 Firebase에서 학급 연결 정보 조회 → 교사 개인 Firebase 대기실에 익명 UID로 등록
- **교사:** 대기실 학생 이름을 실시간 확인, 잘못 들어온 학생 퇴장. 퇴장 처리된 UID 재입장 차단. 다른 브라우저·새 익명 UID로 재가입할 수 있으므로 운영 교사의 확인이 필요함.
- **모둠:** 학생이 대기실에서 **신문사(모둠) 4자리 코드**를 입력할 때에만 해당 신문사로 입장

학급 검색·등록과 학교 검색 모두 Cloudflare Workers 및 D1을 사용하지 않습니다. 나이스(NEIS)는 원본 학교 정보 제공기관으로 유지하고, Firebase Cloud Function이 비밀 API 키를 사용하여 학교 검색을 수행합니다.

## 중앙 Firebase 프로젝트 설정 필수

여러 교사가 **서로 다른 Firebase 프로젝트**를 갖는 구조이므로, 학생이 선택한 학급의 프로젝트를 찾기 위한 작은 **공통 Firebase 프로젝트 한 개**가 필요합니다. 기존에 이미 운영 중인 공통 Firebase 프로젝트가 있으면 그것을 재사용합니다. 이 공통 프로젝트의 Firestore에는 학교·학년·반 → 교사 Firebase 연결 정보만 저장합니다. 학생 이름, 작성 원고 및 학급 명단은 저장하지 않습니다.

1. 공통 Firebase 프로젝트에서 **Cloud Firestore**를 활성화합니다.
2. Authentication에서 **Google** 제공업체를 활성화합니다. 해당 Firebase 프로젝트에서 사용 중인 Google OAuth 웹 클라이언트가 허용되도록 설정합니다.
3. 공통 프로젝트의 **Firestore Rules**에 [firebase-directory.rules](../firebase-directory.rules) 전체 내용을 배포합니다. 기존 교사 개인 프로젝트의 소유자 규칙과 혼동하지 마세요.
4. Firebase 웹앱을 만들거나 기존 웹앱의 설정에서 **projectId, appId, apiKey, authDomain**을 확인합니다. Firebase 웹 설정 값은 클라이언트 연결용 공개 값이며, Admin SDK 비밀키와 다릅니다.
5. GitHub 저장소 **Settings → Secrets and variables → Actions → Variables**에 다음 변수를 입력합니다.

| GitHub Actions 변수 | 값 |
|---|---|
| `WEPRESS_DIRECTORY_PROJECT_ID` | 공통 Firebase 프로젝트 ID |
| `WEPRESS_DIRECTORY_APP_ID` | 공통 Firebase 웹앱 ID |
| `WEPRESS_DIRECTORY_API_KEY` | 공통 Firebase 웹 API Key |
| `WEPRESS_DIRECTORY_AUTH_DOMAIN` | 공통 Firebase Auth 도메인 |

6. 학교 검색 Cloud Function을 배포하고 해당 HTTPS URL을 GitHub Actions 변수 `WEPRESS_SCHOOL_SEARCH_URL`로 지정합니다(아래 절차 참고).
7. WePress GitHub Pages 배포 워크플로를 실행하면 `/WePress/test/`에 해당 설정이 포함됩니다. 현재 배포 워크플로는 정식 사이트와 테스트 사이트를 분리합니다.

**주의:** 위 설정을 실제로 완료하기 전에는 코드를 바꿔도 교사·학생 간 학급 입장이 성공하지 않습니다. 앱은 설정이 없을 경우 오류를 숨기거나 다른 서버로 우회하지 않고, 공통 Firebase 디렉터리 설정이 필요하다고 안내합니다.

## 접근 보안과 운영상 주의

- 공통 디렉터리는 개별 학급의 연결 문서 조회(`get`)만 공개하고 전체 목록 조회(`list`)는 차단합니다. 학생 이름과 원고는 들어가지 않습니다.
- 학급 등록은 이메일 검증을 마친 Google Firebase 로그인 사용자만 가능하며, 이미 등록된 학급 연결은 원래 등록한 교사 Firebase 계정만 갱신할 수 있습니다.
- **첫 등록 선점 문제:** Google 로그인을 했다는 사실만으로 실제 학교 교사임을 증명할 수는 없습니다. 다수 학교로 공개하기 전에는 승인 교사 명단, 학교/학급 소유권 증명 또는 관리자 검토 절차를 적용해야 합니다.
- 실제 교사 Firebase 프로젝트에서는 학생 익명 로그인(Anonymous Authentication)과 기존 소유자 규칙이 설정되어 있어야 합니다.
- 학생 퇴장은 해당 익명 UID만 차단합니다. 새 브라우저에서 새 UID를 발급받는 재가입까지 막지는 못합니다.
- 교사 개인 Firebase 프로젝트의 연결 정보는 교사가 사용하는 브라우저에 보관되어 있습니다. 다른 기기에서 교사 작업실을 쓰려면 기존 프로젝트 연결을 복원해야 합니다.

## 확인해야 할 테스트

1. 공통 Firebase 설정 후 교사 로그인하여 학급방 개설 완료 표시 확인
2. 학생 2명, 서로 다른 브라우저에서 학교·학년·반·이름만 입력해 대기실 입장
3. 교사 대기실에 이름 2명이 실시간 표시되는지 확인
4. 교사가 학생 1명을 퇴장시키면 학생 화면에서 접근 종료를 인식하는지 확인
5. 같은 학생이 같은 브라우저에서 재입장하지 못하는지 확인
6. 신문사 코드를 입력했을 때에만 해당 모둠으로 이동하고, 다른 학급 코드는 거부되는지 확인

코드 수준의 Firestore 접근 규칙 테스트는 `npm run test:firestore`에 포함되어 있습니다.

## 나이스 학교 검색도 Firebase로 이전

Firebase Cloud Functions 2세대에 `searchSchools` HTTPS 함수를 추가했습니다.

- 소스: [functions/index.js](../functions/index.js)
- 요청: `GET /?name=학교명`
- 응답: 기존 WePress 학교 검색과 같은 `{schools:[{id,name,region,office,officeCode,schoolCode,type}]}` 형태
- 보안: NEIS API 키는 Firebase Secret Manager에만 저장하고 브라우저 코드나 GitHub 변수에 넣지 않습니다.
- 비용: **Cloud Functions를 배포하려면 Firebase Blaze 요금제가 필요**합니다. 함수 실행량과 네트워크 사용량에 따라 비용이 발생할 수 있으므로 청구 알림과 예산을 설정하세요.
- 서버 캐시: 같은 학교명 검색 결과를 가능한 한 24시간 프로세스 메모리에 재사용합니다. 재시작하면 캐시가 사라지고, 전역 캐시가 아니므로 과금 상한을 보장하지 않습니다.

### 배포

기존 공통 Firebase 프로젝트에서 다음 명령을 실행합니다. 프로젝트 ID는 공통 학급 디렉터리에 사용하는 실제 프로젝트로 교체합니다.

```bash
npm --prefix functions install
npx firebase functions:secrets:set NEIS_API_KEY --project <shared-firebase-project-id>
npx firebase deploy --only functions:wepress-school-search --project <shared-firebase-project-id>
```

`functions` 설정에서 `codebase`를 `wepress-school-search`로 분리했으므로 교사 개인 Firebase 프로젝트의 다른 함수를 덮어쓰지 않습니다. 실제 배포된 `searchSchools` HTTPS URL을 복사하여 GitHub Actions Repository Variable `WEPRESS_SCHOOL_SEARCH_URL`에 설정하세요.

- 학교 자동 완성 UI는 그대로 유지됩니다.
- Firebase 함수 URL이 없으면 **Cloudflare로 자동 우회하지 않습니다.** 설정이 안 된 사실을 명확히 보여줍니다.
- 학교 검색 함수와 공통 학급 디렉터리 모두 배포 완료 후 테스트 페이지에서 교사·학생 실접속 검증이 필요합니다.

> 공유 Firebase 프로젝트 설정, Cloud Functions 요금제, NEIS Secret, GitHub Actions 변수 설정 및 실제 배포는 GitHub 코드 업로드만으로 완료되지 않습니다.

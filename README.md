# WePress (위프레스)

교사와 학생이 기사 작성, 신문사 편집, 발간을 진행하는 웹앱입니다.

## 현재 저장 구조

- **학교 검색:** 별도로 운영되는 Cloudflare Workers의 NEIS 중계 API만 사용합니다. NEIS 키는 Workers Secret으로 보관하며 학생 기사·명단을 Cloudflare에 저장하지 않습니다.
- **공용 Firebase 학급 연결 디렉터리:** 학교·학년도·학급·담당 교사와 학생 대기실·승인 경로를 연결합니다. 이는 운영자가 관리하는 *공유 Firebase 프로젝트*입니다. 교사 개인 프로젝트의 사용량과 구별해야 합니다.
- **교사 개인 Firebase 프로젝트:** 해당 교사 신문사의 기사, 지면 편집 및 발간 자료를 Firestore에 저장합니다. 접근 제어는 Firebase Authentication 및 Firestore Rules로 검증합니다.
- **교사 Google Drive(선택):** 별도 권한 승인 후 편집본 또는 발간본을 백업합니다.
- **구형 Cloudflare D1:** 현재 Firebase 테스트 소스에서는 D1 서버·시연 UI·API 호출 코드를 제거했습니다. 운영 릴리스에는 비활성화된 호환 경로가 일부 남아 있습니다. 과거 `main` 소스는 긴급 복원용으로 남겨두되 실제 빌드 소스로 사용하지 않습니다.

## 교사 Firebase 사용량

교사 화면 우측 하단의 **[Firebase 사용량]** 버튼에서 개인 프로젝트 사용량을 조회할 수 있습니다.

- Google Cloud Monitoring 읽기 권한을 승인한 경우에만 **실제 관측값**을 조회합니다. 호출 후 OAuth 토큰과 사용량을 영구 저장하지 않습니다.
- 저장 용량(데이터·인덱스) 및 태평양 시간대 자정부터의 읽기·쓰기·삭제 측정항목을 표시합니다.
- 기본 Firestore Standard 무료 한도는 **1 GiB / 읽기 50,000회·쓰기 20,000회·삭제 20,000회(일별)** 입니다.
- Cloud Monitoring 수치는 집계 지연이 있고 실제 청구·할당량과 완전히 같지 않습니다. 조회 실패 또는 값이 없는 항목은 0으로 표시하지 않습니다.
- Cloud Monitoring API가 비활성화되었거나 권한을 받지 못하면 Firebase 콘솔에서 별도로 확인합니다.
- 팝업에는 **교사 개인 Firebase 프로젝트**만 표시됩니다. 운영자 공용 Firebase 디렉터리의 사용량은 포함되지 않습니다.
- 안전을 위해 WePress 사용량 팝업에서 데이터 삭제는 수행하지 않습니다. 백업을 확인한 뒤 연결된 Firebase 관리 콘솔에서 자료를 직접 정리합니다.

## 배포

GitHub Pages: `https://midascbg.github.io/WePress/`

현재 배포 워크플로우는 `main`의 GitHub Actions가 실행될 때
운영 파일을 `release/classroom-2026-11-27`에서, 테스트 파일을
`feature/firebase-classroom-lobby`에서 각각 빌드하도록 설정되어 있습니다.
두 소스 브랜치에 직접 커밋하는 것만으로 GitHub Pages가 자동 갱신되는 것은 아닙니다. `main`에 배포 워크플로가 실행되면 각각 고정된 운영·테스트 소스를 빌드해 게시합니다.

## 개발·검증

```bash
npm install
npm run build
node --import tsx --test tests/firestoreUsage.test.ts
npm run test:teacher-profiles
```

실제 Firebase 교사 프로젝트의 권한·데이터와 Google Drive 저장 기능은 별도의 수동 검증이 필요합니다.
무단 데이터 삭제나 D1 접속 복구를 위해 기존 변수를 다시 켜지 마세요.

## 관리 주의

- 학교·학생 정보를 GitHub나 배포 환경변수에 하드코딩하지 않습니다.
- 교사 프로젝트 Firebase 사용량과 공용 Firebase 디렉터리 사용량을 구분합니다.
- 폐기할 학년도/신문 자료는 PDF·JSON 등으로 백업한 뒤 삭제 범위와 하위 컬렉션을 확인합니다.
- 교사 계정 인증, 학생 승인 규칙, 동시 편집·재접속은 실제 여러 기기를 이용해 검증한 뒤 운영합니다.

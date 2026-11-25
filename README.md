# WePress (위프레스) v1.0.0

교실에서 함께 기사 작성과 신문 편집을 시연하는 React + Vite 프로젝트.

## 배포
GitHub Actions가 main 브랜치 변경마다 Vite 빌드를 실행하고 GitHub Pages로 배포하도록 설정했습니다.
- 사이트: https://midascbg.github.io/WePress/
- 설정 필요 시 GitHub 저장소 Settings → Pages → Source: GitHub Actions

## 학교 검색
Cloudflare Worker: https://wepress-neis-api.whiteplus20.workers.dev
학교 이름 2글자 이상 입력하면 검색 요청을 보냅니다.
NEIS_API_KEY는 Cloudflare Worker의 Secret에만 보관하며 이 저장소에는 포함하지 않습니다.
실제 조회를 위해 Worker에도 /api/schools 처리 코드를 배포해야 합니다.

## 현재 개발 수준
이 프로젝트는 프로토타입입니다. 교사 Google 로그인, 여러 학생 간 실시간 협업, 파일 출력, Drive 저장은 실제 서버 연동이 되지 않았습니다. 네 자리 코드 발급도 현재 프런트엔드의 모의 구현이며, 충돌 없는 운영 보장은 서버 트랜잭션이 필요합니다.

## 개발 실행
```bash
npm install
npm run dev
```

## 버전 관리
VERSION, package.json, 화면의 버전 뱃지, CHANGELOG.md를 같은 버전으로 관리합니다.


## Google 계정 로그인 구성 (v1.0.6)

이 앱은 Google Identity Services(GIS) 로그인 UI를 사용합니다. **설정 전에는 로그인을 완료 처리하지 않습니다.**

1. Google Cloud Console → Google Auth Platform → Clients에서 OAuth 2.0 클라이언트 ID를 웹 애플리케이션 유형으로 생성합니다.
2. 승인된 JavaScript 출처에 `https://midascbg.github.io`를 등록합니다. 경로 `/WePress/`를 출처에 넣지 않습니다.
3. 저장소 Settings → Secrets and variables → Actions → Variables에서 `GOOGLE_CLIENT_ID`라는 이름으로 **공개 OAuth Client ID**를 저장합니다(클라이언트 시크릿이 아님).
4. GitHub Actions → Deploy WePress to GitHub Pages → Run workflow를 수동 실행하면 설정된 ID가 빌드 시 반영됩니다.

로컬 개발 시 프로젝트 루트에 `.env.local` 파일을 만들어 `VITE_GOOGLE_CLIENT_ID=발급받은_클라이언트_ID`를 설정합니다.

**주의:** 클라이언트 측에서 Google ID 토큰의 내용을 표시하는 것만으로 서버의 신원 인증·권한 부여가 완성되는 것은 아닙니다. 실제 교사용 계정 검증과 데이터 접근 권한은 Worker 등 서버에서 Google 서명, audience, issuer, expiry, subject를 검증한 후 처리해야 합니다. Google Drive 저장에는 별도로 Drive OAuth 권한 승인이 필요합니다.


## 변경 시 사용법 도움말 동시 검토 원칙

기능·화면·권한·로그인·데이터 저장·배포 방식이 바뀌면 **같은 커밋/배포 흐름에서** 아래를 함께 점검합니다.

- `src/App.tsx`의 `UserGuideModal` PART1~4 안내 문구와 SVG 흐름 그림
- `UserGuideModal`의 HTML 설명서 다운로드 내용과 다운로드 파일명
- 사용자에게 실제 동작을 암시하는 문구와 아직 시연만 가능한 기능의 구분
- 화면의 기리공작소 버전, `VERSION`, `package.json`, `CHANGELOG.md` 버전 동기화
- GitHub Actions 빌드·Pages 배포 결과 확인 후 완료 보고

주의: 도움말 개정은 앱 기능 자체를 완성하는 작업이 아니며, 로그인에 대한 서버 검증·멀티유저 동기화·파일 출력·Drive API 연동은 별도 구현이 필요합니다.

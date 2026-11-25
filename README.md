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

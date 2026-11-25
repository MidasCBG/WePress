# WePress (위프레스) v1.1.0

신문사 운영·원고 작성·편집·교사 최종 발간을 위한 학교 신문 플랫폼.

**현재 배포 구분:** GitHub Pages는 정적 프런트엔드입니다. Cloudflare D1 공유 서버는 별도 배포가 필요합니다. 공유 서버 설정 전에는 화면에 **시연 모드** 안내가 표시되고, 교사와 학생의 작업이 다른 브라우저로 전송되지 않습니다.

[Cloudflare D1 공유 서버 설치 안내](cloudflare/README.md)

## 기능
- 나이스 실시간 학교 검색: 별도의 Cloudflare NEIS API Worker
- 교사 Google 계정 선택, 교사 학교·학급 설정 및 신문사 코드 발급
- D1 서버 코드: 학급 학생 명단, 학생 입장, 편집장 확정, 발간 요청, 최종 교사 발간, 발간 안내
- 교사 지면 미리보기·원고 수정·최종 발간
- 실제 PNG/PDF 이미지 파일 출력
- 편집 가능한 .json 프로젝트 저장/불러오기
- Google Drive API의 drive.file 권한으로 편집본 저장·재불러오기

## 주의
학생이 학교·학년·학급·이름을 입력하는 방식은 아직 신원 검증을 제공하지 않습니다. 학급 초대 코드, 개인정보 보존·삭제 정책, 동시 편집 충돌 대응 및 실서비스 부하 검증이 끝날 때까지 실제 학생 개인정보를 사용한 운영을 시작하지 마세요.

## 개발
```bash
npm install
npm run dev
npm run build
```

## 배포 및 설정
1. GitHub Pages: `main` 업데이트 시 GitHub Actions 자동 배포
2. GitHub Repository Variables:
   - `GOOGLE_CLIENT_ID`: Google 공식 로그인 웹 클라이언트 ID
   - `WEPRESS_API_BASE_URL`: **D1 연동 Worker 배포 후에만** `https://wepress-neis-api.whiteplus20.workers.dev`를 등록
3. Cloudflare Worker에는 D1 바인딩과 Google 교사 인증 설정 필요
4. Google Drive API 활성화 및 Google 계정에서 `drive.file` 권한 승인

## 버전 관리
기능 또는 화면 변경 시 `src/App.tsx`의 기리공작소 버전, `VERSION`, `package.json`, `CHANGELOG.md`, 웹 도움말 및 다운로드 설명서를 함께 갱신합니다.

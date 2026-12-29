# AGENTS.md

AI 코딩 도구(Claude Code, Cursor, Codex 등)와 사람이 이 저장소에서 작업할 때 따르는 안내서입니다. 사용자는 바이브 코딩으로 기능을 요청하므로, 요청을 받으면 아래 구조와 규칙에 맞춰 구현하고 검증까지 끝내세요.

## 제품

- 이름: **현자 (Sage)**. 화면 표시 이름은 i18n의 `appName`(ko: 현자, en: Sage), exe·설치 폴더·userData 폴더 이름은 `productName: Sage`. `appId`는 자동 업데이트가 이어지도록 절대 바꾸지 않는다. 예전 이름(Video Player)의 설정은 `store.ts`의 `migrateLegacyData`가 옮긴다.
- 성인 영상 시청용 Windows 설치형 동영상 플레이어. **사용자 한 명이 혼자 쓰는 개인용**이다. 다른 사람을 위한 배포·온보딩·코드 서명은 고려하지 않고, 기능은 사용자 본인이 쓰기 편한지를 기준으로 정한다.
- 저장소는 공개로 두고 GitHub Releases의 테스트 버전(pre-release)으로 자동 업데이트한다. 저장소를 비공개로 바꾸면 자동 업데이트가 끊기므로 바꾸지 않는다.
- 작업은 기능마다 브랜치를 만들어 직전 PR 위에 쌓는다(stacked PR).
- 미니멀 다크 UI, 한국어/영어

## 기술 스택

- Electron 45, electron-vite 5, Vite 7, React 19, TypeScript (strict)
- mpv: 재생 엔진. `scripts/fetch-mpv.mjs`가 Windows용 mpv를 받아 설치 파일에 넣는다
- `ffmpeg-static`, `ffprobe-static`: 미디어 분석, 썸네일, 자막 추출에 쓰는 FFmpeg 바이너리
- `electron-builder` (NSIS 설치 파일, 파일 연결), `electron-updater` (GitHub Releases)
- 테스트: Vitest(단위), Playwright `_electron`(E2E)
- 상태 관리 라이브러리, CSS 프레임워크, i18n 라이브러리는 쓰지 않는다. 필요해지기 전에는 의존성을 늘리지 않는다.

## 구조

```
src/main/index.ts        앱 시작, 단일 인스턴스, 창 생성, IPC 핸들러 등록, 실행 인자(파일 연결)
src/main/mpv.ts          mpv 프로세스 실행과 IPC 제어
src/main/media.ts        ffprobe 분석
src/main/ffmpeg.ts       ffmpeg/ffprobe 경로(asar.unpacked 보정)와 실행 도우미
src/main/subtitles.ts    외부 자막 찾기, 내장 자막 추출
src/main/thumbnails.ts   탐색 바 미리보기 썸네일 (FFmpeg로 키프레임 한 장을 JPEG로)
src/main/store.ts        settings.json, resume.json (userData 폴더)
src/main/updater.ts      자동 업데이트
src/preload/index.ts     window.api 정의 (renderer가 쓸 수 있는 유일한 통로)
src/shared/ipc.ts        IPC 채널 이름 상수
src/shared/types.ts      공용 타입 (MediaInfo, Settings …)
src/shared/formats.ts    확장자 목록
src/shared/mpv.ts        mpv 명령·상태 타입, 음량과 화면 배치 계산
src/renderer/src/App.tsx               화면 전체 상태: 재생목록, 이어보기, 단축키, 드래그앤드롭
src/renderer/src/hooks/usePlayer.ts    mpv 재생 제어, 탐색, 재생 위치
src/renderer/src/hooks/useSubtitles.ts 자막 소스 목록, 자동 선택, 싱크
src/renderer/src/hooks/useSeekPreview.ts 미리보기 요청(한 번에 하나, 시간 구간별 캐시)
src/renderer/src/lib/subtitles.ts      자막 디코딩(CP949)/파싱 (SMI, SRT, VTT, ASS)
src/renderer/src/lib/i18n.tsx          번역 사전(ko, en)
src/renderer/src/components/           Controls, SeekBar, Menu, PlaylistPanel, HelpDialog, SubtitleOverlay, Icons
```

## 재생 방식 (가장 중요한 설계)

모든 영상은 mpv가 직접 디코딩하고 그린다. 변환이나 스트리밍은 하지 않는다.

- `src/main/mpv.ts`가 앱이 켜져 있는 동안 mpv 프로세스 하나를 띄우고 JSON IPC로 조작한다. 상태는 `event:player-state`로 renderer에 보낸다.
- Windows에서는 `BrowserWindow`를 투명하게 만들고 mpv를 `--wid`로 그 창에 붙인다. 영상은 HTML 뒤에 그려지므로 영상 영역(`.stage`, `.video`)은 투명해야 하고, 옆 패널은 불투명해야 한다.
- 영상 위치와 확대는 `useMpvView`가 `.stage` 크기와 확대 상태를 mpv의 `video-margin-ratio-*`, `video-zoom`, `video-pan-*`로 바꿔 보낸다.
- 재생마다 `id`를 붙여 이전 파일의 늦은 알림을 거른다. 탐색도 번호를 붙여 탐색 직전 위치로 되돌아가지 않게 한다.
- 자막은 기존처럼 HTML로 그린다. mpv 자막은 꺼 둔다.
- `Settings.gpuTranscode`는 하드웨어 디코딩(`--hwdec`) 설정이다. 저장된 설정과 맞추려고 예전 이름을 쓴다.
- Linux 개발 환경에서는 mpv를 `--vo=null`로 돌려 재생 동작만 확인한다. 실제 화면 합성은 Windows CI의 `e2e/windows.mjs`가 확인한다.

## 작업 규칙

- **IPC 추가 순서**: `shared/ipc.ts`에 채널 이름 → `main/index.ts`의 `registerIpc`에 핸들러 → `preload/index.ts`의 `api`에 함수. renderer는 `window.api`만 쓴다 (Node/Electron 직접 접근 금지, `contextIsolation`과 `sandbox` 유지).
- **문구 추가**: `lib/i18n.tsx`의 `ko`와 `en`에 모두 넣는다. 타입 때문에 한쪽만 넣으면 컴파일이 실패한다. 화면 문자열을 코드에 직접 쓰지 않는다.
- **단축키 추가**: `App.tsx`의 `keyHandler`와 `HelpDialog.tsx`의 목록, README 단축키 표를 함께 고친다.
- **설정 추가**: `shared/types.ts`의 `Settings`와 `main/store.ts`의 `DEFAULT_SETTINGS`.
- **지원 확장자 추가**: `shared/formats.ts`와 `electron-builder.yml`의 `fileAssociations`.
- 순수 로직(파서, 판단 함수)은 `lib/`나 `shared/`에 두고 옆에 `*.test.ts`를 만든다.
- 코드 주석은 코드만 봐서는 알 수 없는 이유나 제약만 한국어로 짧게 적는다.

## 검증 (작업을 끝내기 전에 반드시)

```bash
npm run typecheck
npm test
npm run build && npm run test:e2e   # Linux에서는 화면이 없으면 xvfb-run -a 를 앞에 붙인다
```

Linux에서 E2E를 돌리려면 mpv가 설치되어 있어야 한다(`sudo apt-get install mpv`). E2E는 `window.__player`로 재생 상태를 읽고 조작한다.

`e2e/smoke.mjs`는 테스트용 미디어(MP4+CP949 SMI, MKV+AC3+내장자막+오디오 2개, AVI, HEVC, MP3)를 만들어 실제 앱으로 재생·자막·탐색·이어보기·단축키를 확인한다. 새 기능을 넣으면 여기에도 확인 단계를 추가한다. `SHOTS=1`이면 `e2e/output/`에 스크린샷을 남긴다.

`e2e/mouse.mjs`(`npm run test:e2e:mouse`)는 영상 화면 클릭·더블클릭·끌기(창 이동, 가장자리 스냅), 휠 음량, Ctrl+휠 확대, 확대 화면 이동을 실제 마우스로 확인한다. 창 이동은 main 프로세스(`src/main/windowDrag.ts`)가 실제 커서 위치를 따라가므로 Playwright 가상 마우스로는 확인할 수 없고, 창 관리자가 있는 X11 데스크톱과 `xdotool`이 필요하다. 클릭·끌기·휠 처리를 바꿨다면 이것도 돌린다.

`e2e/playlist.mjs`(`npm run test:e2e:playlist`)는 임시 폴더의 영상으로 랜덤 재생(안 본 것만/계속 랜덤, 본 기록 유지, 이전)과 휴지통 삭제(확인 창, 같은 이름 자막, 재생목록 오른쪽 클릭)를 확인한다. 실제로 휴지통(Linux: `~/.local/share/Trash`)에 파일을 보낸다.

`e2e/deck.mjs`(`npm run test:e2e:deck`)는 책갈피 전체 보기, 계속 랜덤의 한 바퀴 중복 없음, 밑장빼기(ESC 두 번, 마우스 좌+우, 추가 키, 재시작 후 유지와 이어보기)를 확인한다.

## 배포

- 정식: `npm version patch|minor|major` → `git push --follow-tags` → `release.yml`이 Windows 설치 파일을 GitHub Releases에 올린다.
- 테스트: 모든 브랜치 push마다 `beta.yml`이 `<다음 patch>-beta.<실행 번호>` 버전을 pre-release로 올린다(최근 10개 유지). 사용자는 이걸로 수정 사항을 확인하므로, 작업을 push하면 테스트 버전이 만들어진다는 점을 기억한다.
- 업데이트 채널(`Settings.updateChannel`): 정식은 최신 정식 Release만, 테스트는 pre-release 포함 가장 최근 것을 받는다. 설정하지 않았으면 설치된 버전이 테스트 버전일 때 테스트 채널(`effectiveUpdateChannel`).
- 앱은 시작 3초 후 업데이트를 확인하고, 그 뒤로도 2분마다 최신 버전을 다시 본다. 이미 받아 둔 버전보다 새 버전이 있으면 그걸 받는다. "지금 재시작하여 설치"를 누르면 설치 직전에 한 번 더 최신을 확인하고, 내려받은 업데이트는 종료할 때도 설치한다.
- 설치 파일 이름에 공백을 넣지 않는다 (GitHub가 업로드 시 바꿔서 업데이트 링크가 깨진다).
- 코드 서명은 하지 않는다(개인용). 서명하려면 `electron-builder.yml`의 `win`에 인증서 설정을 추가한다.

# 현자 (Sage)

<img src="build/icon.png" width="96" alt="" />

Windows용 설치형 동영상 플레이어입니다. Electron + React + TypeScript로 만들었고, 브라우저가 직접 재생하지 못하는 형식(MKV의 AC3 음성, AVI, HEVC 등)은 앱에 포함된 FFmpeg로 실시간 변환해 재생합니다.

## 주요 기능

- 거의 모든 동영상/음악 형식 재생 (MP4, MKV, AVI, MOV, WMV, FLV, TS, WebM, MP3, FLAC …)
- 파일/폴더 끌어다 놓기·폴더 추가(하위 폴더 포함), 재생목록(반복 없음 / 전체 반복 / 한 곡 반복). 껐다 켜도 목록과 보던 영상이 그대로 남음
- 레이아웃: 제목 / 왼쪽 필터 / 재생 화면 / 오른쪽 재생목록 / 아래 책갈피(자리는 마련, 기능은 예정)
- 필터·태그: 필터(국적, 나이…)마다 태그(일본, 한국…)를 표처럼 만들고, 재생 화면이나 재생목록에서 오른쪽 클릭 → 「태그 추가」 팝업에서 여러 개 체크. 태그 칩을 눌러 재생목록을 거름(필터별 / 하나라도 / 전부). 태그는 앱과 영상 옆 `.sage-tags.json`에 함께 저장
- 랜덤 재생: 안 본 것만(본 기록은 앱을 꺼도 남고, 다 보면 처음부터 다시) / 계속 랜덤
- 보다가 마음에 안 드는 영상은 바로 휴지통으로 (`Delete` 또는 재생목록 오른쪽 클릭)
- 자막: SMI, SRT, VTT, ASS/SSA + MKV 내장 텍스트 자막
  - 같은 이름의 자막 파일 자동 로드, CP949(EUC-KR) 자동 인식, 싱크·크기 조절
- 오디오 트랙 선택 (다국어/해설 트랙)
- 탐색 바에 마우스를 올리면 그 지점 장면 미리보기
- 재생 속도 0.25x ~ 3x
- 보던 위치부터 이어보기 (⚙ 설정에서 끄고 켜기)
- 키보드 단축키 (앱에서 `F1`)
- 한국어 / English
- 파일 연결: 설치 후 동영상을 더블클릭하면 이 플레이어로 열기 가능
- 자동 업데이트 (GitHub Releases)

## 설치 (사용자)

1. [Releases](https://github.com/leedongsun8/video_palyer/releases)에서 `Sage-Setup-x.y.z.exe`를 받아 실행합니다.
2. 코드 서명을 하지 않았기 때문에 Windows SmartScreen 경고가 뜰 수 있습니다. **추가 정보 → 실행**을 누르면 됩니다.
3. 동영상을 더블클릭으로 열려면 파일 우클릭 → **연결 프로그램 → 다른 앱 선택 → 현자 → 항상 사용**을 선택합니다.

새 버전이 Releases에 올라오면 앱이 자동으로 내려받고, 다음 실행 때 설치됩니다(설정 메뉴에서 바로 재시작해 설치할 수도 있습니다).

### 테스트 버전으로 수정 사항 바로 확인하기

코드를 수정해 GitHub에 올릴 때마다 테스트 버전(예: `0.1.1-beta.7`)이 Releases에 **Pre-release**로 자동으로 올라갑니다.

1. 처음 한 번만 [Releases](https://github.com/leedongsun8/video_palyer/releases)에서 가장 위의 테스트 버전 `Sage-Setup-….exe`를 받아 설치합니다.
2. 그다음부터는 앱을 켜 두면 새 테스트 버전을 알아서 내려받습니다. 화면에 뜨는 **지금 재시작하여 설치**를 누르거나, 앱을 껐다 켜면 적용됩니다.
3. 테스트 버전을 설치하면 업데이트 채널이 자동으로 **테스트**가 됩니다. 설정 → 업데이트에서 **정식**으로 바꾸면 다음 정식 버전부터 정식 버전만 받습니다.

테스트 버전은 최근 10개만 남기고 자동으로 지웁니다.

## 단축키

| 키 | 동작 |
| --- | --- |
| `Space` / `K` | 재생 / 일시정지 |
| `←` / `→` | 5초 뒤로 / 앞으로 (`Shift`: 30초, `Ctrl`: 1분, `Alt`: 1프레임) |
| `↑` / `↓` / `Ctrl`+마우스 휠 | 볼륨 |
| `M` | 음소거 |
| `F` / `Enter` | 전체화면 (`Esc`로 종료) |
| 영상 화면 더블클릭 | 재생 / 일시정지 (한 번 클릭은 아무 일도 없음) |
| 영상 화면 누르고 끌기 | 창 이동 (위쪽 끝: 최대화, 왼쪽·오른쪽 끝: 반 화면) |
| 마우스 휠 / `+` `-` | 화면 확대 / 축소 (최대 500%, 마우스가 있는 곳 기준) |
| 확대 중 누르고 끌기 | 확대한 화면 이동 (창은 맨 위 제목 줄을 끌어 이동) |
| 휠 버튼 클릭 / `0` | 원래 크기로 |
| `Delete` | 지금 보는 영상을 휴지통으로 (확인 후, 같은 이름 자막도 함께) |
| `[` / `]` / `Backspace` | 재생 속도 느리게 / 빠르게 / 원래대로 |
| `PageUp` / `PageDown` | 이전 / 다음 파일 |
| `,` / `.` | 자막 싱크 -0.5초 / +0.5초 |
| `S` | 자막 켜기 / 끄기 |
| `L` | 재생목록 열기 / 닫기 |
| `Ctrl+O` | 파일 열기 |

## 개발

필요한 것: Node.js 22 이상

```bash
npm install          # 의존성 설치 (FFmpeg 바이너리도 함께 받음)
npm run dev          # 개발 모드 실행 (화면 코드는 저장하면 바로 반영)
npm run typecheck    # 타입 검사
npm test             # 단위 테스트 (자막 파서, 재생 방식 판단)
npm run build        # 빌드
npm run test:e2e     # 실제 앱을 띄워 전체 기능 확인 (build 후 실행)
npm run dist:win     # Windows 설치 파일 생성 → release/<버전>/ (Windows에서 실행)
```

Windows가 아닌 환경에서는 `dist:win` 마지막 단계(NSIS)에 Wine이 필요합니다. GitHub Actions가 Windows에서 설치 파일을 만들어 주므로 보통은 신경 쓰지 않아도 됩니다.

### 새 버전 배포

```bash
npm version patch    # 0.1.0 → 0.1.1 (package.json 수정 + v0.1.1 태그 생성)
git push --follow-tags
```

태그가 올라가면 `.github/workflows/release.yml`이 Windows에서 설치 파일을 만들어 GitHub Releases에 올립니다. 설치된 앱은 이 Releases를 보고 자동 업데이트합니다.

그 밖에 어느 브랜치든 push하면 `.github/workflows/beta.yml`이 테스트 버전(pre-release)을 올리고, PR과 `main` 푸시마다 `ci.yml`이 타입 검사·단위 테스트·E2E를 돌립니다.

### 폴더 구조

```
src/
  main/        Electron 메인 프로세스 (창, 파일 접근, FFmpeg, 자동 업데이트)
  preload/     화면에 공개하는 API (window.api)
  renderer/    React 화면
  shared/      양쪽에서 같이 쓰는 타입, 형식 판단, IPC 채널 이름
e2e/           실제 앱을 띄우는 E2E 테스트와 테스트용 미디어 생성
build/         아이콘 (icon.svg를 고친 뒤 npm run icon)
```

구조와 작업 규칙은 [AGENTS.md](./AGENTS.md)에 자세히 적어 두었습니다. Claude Code, Cursor 같은 AI 도구도 이 파일을 읽고 작업합니다.

## 라이선스 참고

앱에 포함된 FFmpeg 바이너리(`ffmpeg-static`)는 GPL 빌드입니다. 개인 용도로는 문제없지만, 이 앱을 유료로 팔거나 소스 공개 없이 배포하려면 LGPL 빌드로 바꾸는 등 라이선스를 다시 검토해야 합니다.

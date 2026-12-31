/** 재생 상태 표시용. cpu는 PC 전체 CPU 사용률(0~100) */
export interface PlaybackStats {
  cpu: number
  /** mpv가 쓰는 하드웨어 디코더. 'no'면 CPU */
  decoder: string | null
  dropped: number
  fps: number
}

export interface AudioTrackInfo {
  /** 오디오 스트림 중 몇 번째인지 (ffmpeg `0:a:N` 의 N) */
  index: number
  codec: string
  language?: string
  title?: string
  channels?: number
}

export interface SubtitleTrackInfo {
  /** 자막 스트림 중 몇 번째인지 (ffmpeg `0:s:N` 의 N) */
  index: number
  codec: string
  language?: string
  title?: string
  /** 텍스트 자막이면 추출 가능, PGS 같은 이미지 자막은 불가 */
  extractable: boolean
}

export interface MediaInfo {
  path: string
  name: string
  duration: number
  container: string
  videoCodec?: string
  width?: number
  height?: number
  /** 초당 프레임 수. 1프레임 이동에 쓴다 */
  fps?: number
  audioTracks: AudioTrackInfo[]
  subtitleTracks: SubtitleTrackInfo[]
}

export interface SubtitleFile {
  /** 자막 원본 텍스트 (인코딩 변환 완료) */
  content: string
  /** srt, smi, vtt, ass, ssa */
  format: string
  label: string
}

/** 재생목록 탭 하나. current는 그 탭에서 마지막으로 연 위치(-1이면 없음) */
export interface PlaylistTab {
  id: string
  name: string
  paths: string[]
  current: number
}

/** 종료할 때의 재생목록. playingId는 마지막으로 재생한 탭 */
export interface SavedPlaylist {
  tabs: PlaylistTab[]
  activeId: string
  playingId: string | null
}

export interface ResumeEntry {
  position: number
  duration: number
  updatedAt: number
}

export type Language = 'ko' | 'en'
export type RepeatMode = 'none' | 'all' | 'one'
/** off: 순서대로, unseen: 안 본 것만 랜덤(다 보면 기록을 지우고 다시), random: 본 것과 상관없이 랜덤 */
export type ShuffleMode = 'off' | 'unseen' | 'random'
export type UpdateChannel = 'stable' | 'beta'
/**
 * 고른 태그로 거르는 방식
 * - grouped: 같은 필터 안에서는 하나라도, 서로 다른 필터끼리는 모두 맞아야 함
 * - any: 고른 태그 중 하나라도
 * - all: 고른 태그를 전부
 */
export type FilterMatchMode = 'grouped' | 'any' | 'all'

export interface TagDef {
  id: string
  name: string
}

/** 필터 = 분류(국적, 나이…). 안에 태그(일본, 한국…)가 줄지어 있다 */
export interface FilterDef {
  id: string
  name: string
  tags: TagDef[]
}

/** 태그 탭 하나. 탭마다 필터·태그·켜 둔 필터가 따로 있다 */
export interface FilterTab {
  id: string
  name: string
  filters: FilterDef[]
  /** 이 탭에서 켜 둔 태그 */
  activeTagIds: string[]
  matchMode: FilterMatchMode
  /** 켜면 이 탭의 태그가 하나도 없는 영상만 본다 */
  untaggedOnly: boolean
}

export interface FilterCatalog {
  version: 3
  tabs: FilterTab[]
  activeTabId: string
}

/** 영상 경로(키) → 붙인 태그 id */
export type VideoTagMap = Record<string, string[]>

/** 사용자가 고르지 않았으면, 테스트 버전(0.1.1-beta.3 등)을 설치한 사람은 테스트 채널로 본다 */
export function effectiveUpdateChannel(setting: UpdateChannel | null, version: string): UpdateChannel {
  return setting ?? (version.includes('-') ? 'beta' : 'stable')
}

export type BookmarkSort = 'name' | 'time' | 'random'

export type SeekUnit = 'seconds' | 'frames'

/** 화살표 한 번에 건너뛸 양 */
export interface SeekStep {
  amount: number
  unit: SeekUnit
}

export interface Settings {
  volume: number
  muted: boolean
  language: Language | null
  playlistOpen: boolean
  /** 왼쪽 필터 패널 내용 보이기. 닫아도 자리(너비)는 유지 */
  filterOpen: boolean
  /** 아래 책갈피 패널 내용 보이기. 닫아도 자리(높이)는 유지 */
  bookmarksOpen: boolean
  /** 패널 크기(px). 끌어서 조절 */
  filterWidth: number
  playlistWidth: number
  bookmarksHeight: number
  repeat: RepeatMode
  shuffle: ShuffleMode
  /** 다시 열 때 보던 위치부터 이어서 재생 */
  resumePlayback: boolean
  /** 그래픽카드로 영상을 디코딩한다. 끄면 CPU로 디코딩. 저장된 설정과 맞추려고 예전 이름을 그대로 쓴다 */
  gpuTranscode: boolean
  subtitleFontSize: number
  /** null이면 effectiveUpdateChannel 규칙을 따른다 */
  updateChannel: UpdateChannel | null
  /** 책갈피 창: 지금 영상만 / 필터에 걸린 재생목록 영상의 책갈피 모두 */
  bookmarkScope: 'current' | 'filter'
  /** 책갈피 정렬: 파일명, 영상 안 시간, 랜덤 */
  bookmarkSort: BookmarkSort
  /** 랜덤 정렬 때의 책갈피 id 순서 */
  bookmarkRandomIds: string[]
  /** 책갈피 썸네일 너비(px) */
  bookmarkCardWidth: number
  /** 밑장빼기 동영상 경로. 없으면 null */
  deckVideo: string | null
  /** 밑장빼기 추가 지정 키 (KeyboardEvent.code). 기본 키(ESC 연타, 좌+우 클릭)는 항상 동작 */
  deckKey: string | null
  /** ←/→ */
  seekArrow: SeekStep
  /** Shift+←/→ */
  seekShift: SeekStep
  /** Ctrl+←/→ */
  seekCtrl: SeekStep
  /** Alt+←/→ */
  seekAlt: SeekStep
}

/** 밑장빼기 모드 상태. 종료 후 다시 켜도 이어서 재생한다 */
export interface DeckState {
  active: boolean
  /** 밑장빼기 전 패널 상태. 돌아갈 때 복원 */
  panels: { filterOpen: boolean; playlistOpen: boolean; bookmarksOpen: boolean } | null
  /** 밑장빼기 전에 보던 재생목록 위치. 돌아가기는 이번 실행에서만 */
  returnIndex: number
  /** 밑장빼기 전에 보던 재생목록 탭 */
  returnTabId?: string | null
}

export type TrashResult = { ok: true; trashed: string[] } | { ok: false; message: string }

export type RenameResult =
  | { ok: true; path: string; name: string }
  | { ok: false; reason: 'invalid' | 'exists' | 'missing' | 'failed'; message?: string }

export type UpdateStatus =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'available'; version: string }
  | { state: 'not-available' }
  | { state: 'downloading'; percent: number }
  | { state: 'downloaded'; version: string }
  | { state: 'error'; message: string }
  | { state: 'disabled' }

export interface LockStatus {
  /** 비밀번호를 설정해 두었는지 */
  enabled: boolean
  /** 지금 잠겨 있는지 */
  locked: boolean
}

export type PasswordResult = { ok: true } | { ok: false; reason: 'wrong' | 'short' }

export type BackupResult =
  | { ok: true; path?: string; filters?: number; videos?: number }
  | { ok: false; message?: string; canceled?: boolean }

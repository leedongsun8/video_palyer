import { createContext, useContext, type ReactNode } from 'react'
import type { Language } from '@shared/types'

const ko = {
  appName: '비디오 플레이어',
  openFiles: '파일 열기',
  dropHint: '동영상 파일이나 폴더를 여기에 끌어다 놓으세요',
  shortcutsHint: '단축키 보기: F1',
  play: '재생',
  pause: '일시정지',
  previous: '이전',
  next: '다음',
  mute: '음소거',
  unmute: '음소거 해제',
  volume: '볼륨',
  speed: '재생 속도',
  subtitles: '자막',
  subtitlesOff: '끄기',
  subtitleFromFile: '파일에서 불러오기…',
  subtitleEmbedded: '내장',
  subtitleUnsupported: '이미지 자막(미지원)',
  subtitleDelay: '자막 싱크',
  audioTrack: '오디오 트랙',
  playlist: '재생목록',
  playlistEmpty: '재생목록이 비어 있습니다',
  addFiles: '추가',
  clear: '비우기',
  remove: '삭제',
  fullscreen: '전체화면',
  exitFullscreen: '전체화면 종료',
  settings: '설정',
  language: '언어',
  repeat: '반복',
  repeatNone: '반복 안 함',
  repeatAll: '전체 반복',
  repeatOne: '한 곡 반복',
  subtitleSize: '자막 크기',
  shortcuts: '단축키',
  close: '닫기',
  version: '버전',
  checkUpdates: '업데이트 확인',
  updateChannel: '업데이트',
  channelStable: '정식',
  channelBeta: '테스트',
  channelBetaHint: '수정할 때마다 올라오는 테스트 버전을 받습니다',
  updateChecking: '업데이트 확인 중…',
  updateAvailable: '새 버전 {version} 다운로드 중',
  updateNone: '최신 버전입니다',
  updateDownloading: '업데이트 다운로드 중 {percent}%',
  updateReady: '새 버전 {version} 준비 완료',
  updateInstall: '지금 재시작하여 설치',
  updateError: '업데이트 확인 실패',
  updateDisabled: '개발 모드에서는 업데이트를 확인하지 않습니다',
  resumed: '{time}부터 이어서 재생합니다',
  fromStart: '처음부터',
  loading: '불러오는 중…',
  converting: '변환 재생 중',
  convertingHint: '이 형식은 FFmpeg로 실시간 변환해 재생합니다',
  switchedMode: '재생 방식을 바꿔 다시 시도합니다',
  playError: '이 파일을 재생할 수 없습니다',
  subtitleLoaded: '자막: {name}',
  subtitleError: '자막을 불러오지 못했습니다',
  seekTo: '{time}',
  speedValue: '속도 {value}x',
  volumeValue: '볼륨 {value}%',
  delayValue: '자막 싱크 {value}초',
  subtitleOn: '자막 켜짐',
  subtitleOff: '자막 꺼짐',
  // 단축키 설명
  kPlayPause: '재생 / 일시정지',
  kSeek: '5초 뒤로 / 앞으로',
  kSeekLong: '30초 뒤로 / 앞으로',
  kVolume: '볼륨 조절',
  kMute: '음소거',
  kFullscreen: '전체화면',
  kExitFullscreen: '전체화면 종료',
  kSpeed: '재생 속도 느리게 / 빠르게',
  kSpeedReset: '재생 속도 원래대로',
  kPrevNext: '이전 / 다음 파일',
  kSubSync: '자막 싱크 -0.5초 / +0.5초',
  kSubToggle: '자막 켜기 / 끄기',
  kPlaylist: '재생목록 열기 / 닫기',
  kOpen: '파일 열기',
  kHelp: '단축키 도움말'
}

type Dict = typeof ko
export type TKey = keyof Dict

const en: Dict = {
  appName: 'Video Player',
  openFiles: 'Open files',
  dropHint: 'Drop video files or folders here',
  shortcutsHint: 'Shortcuts: F1',
  play: 'Play',
  pause: 'Pause',
  previous: 'Previous',
  next: 'Next',
  mute: 'Mute',
  unmute: 'Unmute',
  volume: 'Volume',
  speed: 'Speed',
  subtitles: 'Subtitles',
  subtitlesOff: 'Off',
  subtitleFromFile: 'Load from file…',
  subtitleEmbedded: 'Embedded',
  subtitleUnsupported: 'Image subtitle (unsupported)',
  subtitleDelay: 'Subtitle delay',
  audioTrack: 'Audio track',
  playlist: 'Playlist',
  playlistEmpty: 'Playlist is empty',
  addFiles: 'Add',
  clear: 'Clear',
  remove: 'Remove',
  fullscreen: 'Fullscreen',
  exitFullscreen: 'Exit fullscreen',
  settings: 'Settings',
  language: 'Language',
  repeat: 'Repeat',
  repeatNone: 'No repeat',
  repeatAll: 'Repeat all',
  repeatOne: 'Repeat one',
  subtitleSize: 'Subtitle size',
  shortcuts: 'Keyboard shortcuts',
  close: 'Close',
  version: 'Version',
  checkUpdates: 'Check for updates',
  updateChannel: 'Updates',
  channelStable: 'Stable',
  channelBeta: 'Test',
  channelBetaHint: 'Receive test builds published on every change',
  updateChecking: 'Checking for updates…',
  updateAvailable: 'Downloading version {version}',
  updateNone: 'You are up to date',
  updateDownloading: 'Downloading update {percent}%',
  updateReady: 'Version {version} is ready',
  updateInstall: 'Restart and install',
  updateError: 'Update check failed',
  updateDisabled: 'Updates are disabled in development mode',
  resumed: 'Resuming from {time}',
  fromStart: 'Start over',
  loading: 'Loading…',
  converting: 'Converting',
  convertingHint: 'This format is converted in real time with FFmpeg',
  switchedMode: 'Retrying with a different playback method',
  playError: 'This file cannot be played',
  subtitleLoaded: 'Subtitle: {name}',
  subtitleError: 'Could not load subtitle',
  seekTo: '{time}',
  speedValue: 'Speed {value}x',
  volumeValue: 'Volume {value}%',
  delayValue: 'Subtitle delay {value}s',
  subtitleOn: 'Subtitles on',
  subtitleOff: 'Subtitles off',
  kPlayPause: 'Play / Pause',
  kSeek: 'Back / Forward 5s',
  kSeekLong: 'Back / Forward 30s',
  kVolume: 'Volume',
  kMute: 'Mute',
  kFullscreen: 'Fullscreen',
  kExitFullscreen: 'Exit fullscreen',
  kSpeed: 'Slower / Faster',
  kSpeedReset: 'Normal speed',
  kPrevNext: 'Previous / Next file',
  kSubSync: 'Subtitle delay -0.5s / +0.5s',
  kSubToggle: 'Toggle subtitles',
  kPlaylist: 'Toggle playlist',
  kOpen: 'Open files',
  kHelp: 'Shortcut help'
}

const dictionaries: Record<Language, Dict> = { ko, en }

export type TFunction = (key: TKey, params?: Record<string, string | number>) => string

export function makeT(lang: Language): TFunction {
  const dict = dictionaries[lang]
  return (key, params) =>
    dict[key].replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? ''))
}

export function systemLanguage(): Language {
  return navigator.language.toLowerCase().startsWith('ko') ? 'ko' : 'en'
}

const I18nContext = createContext<TFunction>(makeT('ko'))

export function I18nProvider({ lang, children }: { lang: Language; children: ReactNode }) {
  return <I18nContext.Provider value={makeT(lang)}>{children}</I18nContext.Provider>
}

export function useT(): TFunction {
  return useContext(I18nContext)
}

import { useCallback, useEffect, useState } from 'react'
import { extOf } from '@shared/formats'
import type { MediaInfo } from '@shared/types'
import { fileName } from '../lib/format'
import { decodeSubtitle, parseSubtitle, type Cue } from '../lib/subtitles'

export type SubtitleSource =
  | { kind: 'external'; path: string; label: string }
  | { kind: 'embedded'; index: number; label: string; extractable: boolean }

export interface ActiveSubtitle {
  id: string
  label: string
  cues: Cue[]
}

export function sourceId(s: SubtitleSource): string {
  return s.kind === 'external' ? `ext:${s.path}` : `emb:${s.index}`
}

const KOREAN = ['ko', 'kor', 'kr']

export function useSubtitles(info: MediaInfo | null, notify: (label: string | null) => void) {
  const [sources, setSources] = useState<SubtitleSource[]>([])
  const [active, setActive] = useState<ActiveSubtitle | null>(null)
  const [delay, setDelay] = useState(0)
  const [visible, setVisible] = useState(true)

  const loadSource = useCallback(
    async (source: SubtitleSource, videoPath: string, silent = false): Promise<void> => {
      try {
        let content: string
        let format: string
        if (source.kind === 'external') {
          content = decodeSubtitle(await window.api.readSubtitle(source.path))
          format = extOf(source.path)
        } else {
          content = await window.api.extractSubtitle(videoPath, source.index)
          format = 'srt'
        }
        const cues = parseSubtitle(content, format)
        setActive({ id: sourceId(source), label: source.label, cues })
        setVisible(true)
        if (!silent) notify(source.label)
      } catch {
        notify(null)
      }
    },
    [notify]
  )

  useEffect(() => {
    setActive(null)
    setDelay(0)
    setSources([])
    if (!info) return
    let cancelled = false
    void (async () => {
      const external = await window.api.findSubtitles(info.path)
      if (cancelled) return
      const list: SubtitleSource[] = [
        ...external.map((path) => ({ kind: 'external' as const, path, label: fileName(path) })),
        ...info.subtitleTracks.map((s) => ({
          kind: 'embedded' as const,
          index: s.index,
          extractable: s.extractable,
          label: [`#${s.index + 1}`, s.title, s.language?.toUpperCase()].filter(Boolean).join(' · ')
        }))
      ]
      setSources(list)
      // 같은 이름의 외부 자막 → 한국어 내장 자막 순으로 자동 선택
      const auto =
        list.find((s) => s.kind === 'external') ??
        list.find(
          (s) =>
            s.kind === 'embedded' &&
            s.extractable &&
            KOREAN.includes(info.subtitleTracks[s.index]?.language?.toLowerCase() ?? '')
        )
      if (auto) await loadSource(auto, info.path, true)
    })()
    return () => {
      cancelled = true
    }
  }, [info, loadSource])

  const select = useCallback(
    (source: SubtitleSource | null) => {
      if (!source) {
        setActive(null)
        return
      }
      if (info) void loadSource(source, info.path)
    },
    [info, loadSource]
  )

  /** 사용자가 직접 고른(또는 끌어다 놓은) 자막 파일 */
  const addFile = useCallback(
    (path: string) => {
      if (!info) return
      const source: SubtitleSource = { kind: 'external', path, label: fileName(path) }
      setSources((prev) =>
        prev.some((s) => sourceId(s) === sourceId(source)) ? prev : [source, ...prev]
      )
      void loadSource(source, info.path)
    },
    [info, loadSource]
  )

  return { sources, active, delay, setDelay, visible, setVisible, select, addFile }
}

export type Subtitles = ReturnType<typeof useSubtitles>

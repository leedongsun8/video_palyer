import { useEffect, useRef, useState, type ReactNode } from 'react'
import { shiftBookmarkTime, type Bookmark } from '@shared/bookmarks'
import type { BookmarkSort } from '@shared/types'
import { formatTime } from '../lib/format'
import { shuffled } from '../lib/shuffle'
import { useThumbnails } from '../hooks/useThumbnails'
import { useT } from '../lib/i18n'
import { CloseIcon } from './Icons'

export type BookmarkScope = 'current' | 'filter'

interface Props {
  open: boolean
  onToggleOpen: () => void
  /** 지금 재생 중인 영상 */
  path: string | null
  bookmarks: Bookmark[]
  scope: BookmarkScope
  onScope: (scope: BookmarkScope) => void
  sort: BookmarkSort
  randomIds: string[]
  cardWidth: number
  onSort: (sort: BookmarkSort, randomIds?: string[]) => void
  onCardWidth: (width: number) => void
  /** 모아보기 대상 영상(필터에 걸린 재생목록). scope가 filter일 때만 쓴다 */
  paths: string[]
  onJump: (time: number) => void
  /** 다른 영상의 책갈피: 그 영상을 열고 그 위치부터 */
  onJumpOther: (path: string, time: number) => void
  /** 책갈피 시간을 프레임 단위로 고친 뒤 저장 */
  onRetime: (path: string, id: string, time: number) => void
  /** 지금 보는 영상의 책갈피를 끄는 동안 재생 화면을 그 시각으로 맞춘다 */
  onScrub: (time: number) => void
  fps: number
  duration: number
  onRemove: (id: string) => void
  onRemoveOther: (path: string, id: string) => void
  /** 값이 바뀌면 모아보기를 다시 읽는다 */
  reload?: number
  resizer?: ReactNode
  onMouseLeave?: () => void
}

const fileName = (p: string): string => p.split(/[\\/]/).pop() ?? p

interface CardItem {
  path: string
  bookmark: Bookmark
}

const CARD_MIN = 64
const CARD_MAX = 240
/** 이만큼(px) 움직이기 전에 떼면 클릭, 넘으면 시간 수정 */
const DRAG_PX = 4
/** 가로로 이만큼 끌 때마다 한 프레임 */
const FRAME_PX = 6

function clampWidth(width: number): number {
  if (!Number.isFinite(width)) return 112
  return Math.min(CARD_MAX, Math.max(CARD_MIN, Math.round(width)))
}

function sortCards(items: CardItem[], sort: BookmarkSort, randomIds: readonly string[]): CardItem[] {
  const byName = (a: CardItem, b: CardItem): number => fileName(a.path).localeCompare(fileName(b.path), 'ko') || a.bookmark.time - b.bookmark.time
  if (sort === 'name') return [...items].sort(byName)
  if (sort === 'random') {
    const ids = Array.isArray(randomIds) ? randomIds : []
    const rank = new Map(ids.map((id, i) => [id, i]))
    return [...items].sort((a, b) => (rank.get(a.bookmark.id) ?? ids.length) - (rank.get(b.bookmark.id) ?? ids.length) || byName(a, b))
  }
  return [...items].sort((a, b) => a.bookmark.time - b.bookmark.time || byName(a, b))
}

function BookmarkCard({
  path,
  bookmark,
  live,
  fps,
  duration,
  onJump,
  onRemove,
  onRetime,
  onScrub
}: {
  path: string
  bookmark: Bookmark
  live: boolean
  fps: number
  duration: number
  onJump: () => void
  onRemove: () => void
  onRetime: (time: number) => void
  onScrub: (time: number) => void
}) {
  const t = useT()
  const [preview, setPreview] = useState<number | null>(null)
  const time = preview ?? bookmark.time
  const thumbs = useThumbnails(path, [time], true)
  const lastThumb = useRef<string | undefined>(undefined)
  if (thumbs[time]) lastThumb.current = thumbs[time]
  const thumb = thumbs[time] ?? lastThumb.current
  const label = `${fileName(path)} ${formatTime(time)}`
  const drag = useRef<{ x: number; start: number; moved: boolean; fps: number; duration: number } | null>(null)
  const previewRef = useRef(preview)
  previewRef.current = preview

  const applyDrag = (clientX: number): void => {
    const state = drag.current
    if (!state) return
    const frames = Math.round((clientX - state.x) / FRAME_PX)
    const next = shiftBookmarkTime(state.start, frames, state.fps, state.duration)
    if (previewRef.current === next) return
    previewRef.current = next
    setPreview(next)
    if (live) onScrub(next)
  }

  return (
    <div
      className={`bookmark-card${preview !== null ? ' dragging' : ''}`}
      data-time={time.toFixed(3)}
      data-path={path}
      data-id={bookmark.id}
      title={label}
    >
      <button
        className="bookmark-jump"
        title={label}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, start: bookmark.time, moved: false, fps: fps || 30, duration }
          if (!fps || !duration) {
            void window.api.probe(path).then((info) => {
              if (!drag.current) return
              if (info.fps && info.fps > 0) drag.current.fps = info.fps
              if (info.duration > 0) drag.current.duration = info.duration
            })
          }
        }}
        onPointerMove={(e) => {
          const state = drag.current
          if (!state) return
          if (!state.moved && Math.abs(e.clientX - state.x) < DRAG_PX) return
          state.moved = true
          applyDrag(e.clientX)
        }}
        onPointerUp={(e) => {
          const state = drag.current
          drag.current = null
          if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
          if (!state) return
          if (!state.moved) {
            setPreview(null)
            onJump()
            return
          }
          const next = previewRef.current ?? state.start
          setPreview(null)
          if (Math.abs(next - state.start) > 0.0005) onRetime(next)
        }}
        onPointerCancel={() => {
          drag.current = null
          setPreview(null)
        }}
      >
        <span className="bookmark-thumb">
          {thumb && <img src={thumb} alt="" draggable={false} />}
        </span>
        {preview !== null && <span className="bookmark-drag-time">{formatTime(preview)}</span>}
      </button>
      <button className="bookmark-remove" title={t('bookmarkRemove')} onClick={onRemove}>
        <CloseIcon size={11} />
      </button>
    </div>
  )
}

/** 아래 책갈피 영역. 썸네일만 보여 주고, 파일명과 시간은 마우스를 올리면 나온다 */
export function BookmarksPanel(props: Props) {
  const { open, onToggleOpen, path, bookmarks, scope, onScope, sort, randomIds, cardWidth, onSort, onCardWidth, paths, onJump, onJumpOther, onRetime, onScrub, fps, duration, onRemove, onRemoveOther, reload, resizer, onMouseLeave } = props
  const t = useT()
  const [all, setAll] = useState<Record<string, Bookmark[]>>({})
  const pathsKey = paths.join('\n')
  const slotRef = useRef<HTMLElement>(null)
  const widthRef = useRef(cardWidth)
  widthRef.current = cardWidth
  const onCardWidthRef = useRef(onCardWidth)
  onCardWidthRef.current = onCardWidth

  useEffect(() => {
    if (!open || scope !== 'filter') return
    let alive = true
    void window.api.getBookmarksMany(pathsKey ? pathsKey.split('\n') : []).then((m) => alive && setAll(m))
    return () => {
      alive = false
    }
  }, [open, scope, pathsKey, bookmarks, reload])

  // Ctrl+휠은 썸네일 크기. React의 onWheel은 passive라 페이지 확대를 막지 못한다
  useEffect(() => {
    const slot = slotRef.current
    if (!slot || !open) return
    const onWheel = (e: WheelEvent): void => {
      if (!e.ctrlKey) return
      e.preventDefault()
      const next = clampWidth(widthRef.current + (e.deltaY < 0 ? 12 : -12))
      if (next !== widthRef.current) onCardWidthRef.current(next)
    }
    slot.addEventListener('wheel', onWheel, { passive: false })
    return () => slot.removeEventListener('wheel', onWheel)
  }, [open])

  const items: CardItem[] =
    scope === 'filter'
      ? paths.flatMap((p) => (all[p] ?? []).map((bookmark) => ({ path: p, bookmark })))
      : path
        ? bookmarks.map((bookmark) => ({ path, bookmark }))
        : []
  const shown = sortCards(items, sort, randomIds)
  const width = clampWidth(cardWidth)

  const pickSort = (next: BookmarkSort): void => {
    if (next !== 'random') {
      onSort(next)
      return
    }
    onSort('random', shuffled(items.map((item) => item.bookmark.id)))
  }

  return (
    <section
      ref={slotRef}
      className={`bookmarks-slot${open ? '' : ' collapsed'}`}
      style={{ ['--bookmark-card-w' as string]: `${width}px` }}
      onMouseLeave={onMouseLeave}
    >
      {open ? (
        <>
          <header className="panel-header" onDoubleClick={(e) => !(e.target as Element).closest('button, input') && onToggleOpen()} title={t('panelToggleHint')}>
            <span className="panel-title">
              {t('bookmarks')}
              {shown.length > 0 && <span className="bookmark-count">{shown.length}</span>}
            </span>
            <span className="panel-header-actions">
              <span className="segmented bookmark-scope">
                <button className={scope === 'current' ? 'active' : ''} onClick={() => onScope('current')}>
                  {t('bookmarkScopeCurrent')}
                </button>
                <button className={scope === 'filter' ? 'active' : ''} onClick={() => onScope('filter')}>
                  {t('bookmarkScopeFilter')}
                </button>
              </span>
              <span className="segmented bookmark-sort">
                {(
                  [
                    ['name', 'bookmarkSortName'],
                    ['time', 'bookmarkSortTime'],
                    ['random', 'bookmarkSortRandom']
                  ] as const
                ).map(([id, key]) => (
                  <button key={id} className={sort === id ? 'active' : ''} onClick={() => pickSort(id)}>
                    {t(key)}
                  </button>
                ))}
              </span>
              <button className="text-btn" onClick={onToggleOpen} title={t('panelHide')}>
                {t('panelHide')}
              </button>
            </span>
          </header>
          {scope === 'current' && (!path || bookmarks.length === 0) ? (
            <div className="bookmarks-placeholder">{path ? t('bookmarksEmpty') : t('bookmarksNoVideo')}</div>
          ) : shown.length === 0 ? (
            <div className="bookmarks-placeholder">{scope === 'filter' ? t('bookmarksNoneInFilter') : t('bookmarksEmpty')}</div>
          ) : (
            <div className="bookmarks-list">
              {shown.map((item) => (
                <BookmarkCard
                  key={item.bookmark.id}
                  path={item.path}
                  bookmark={item.bookmark}
                  live={item.path === path}
                  fps={item.path === path ? fps : 0}
                  duration={item.path === path ? duration : 0}
                  onJump={() => (item.path === path ? onJump(item.bookmark.time) : onJumpOther(item.path, item.bookmark.time))}
                  onRetime={(time) => onRetime(item.path, item.bookmark.id, time)}
                  onScrub={onScrub}
                  onRemove={() => (item.path === path ? onRemove(item.bookmark.id) : onRemoveOther(item.path, item.bookmark.id))}
                />
              ))}
            </div>
          )}
          {resizer}
        </>
      ) : (
        <button className="slot-reopen horizontal" onClick={onToggleOpen} title={t('panelToggleHint')}>
          {t('bookmarks')}
        </button>
      )}
    </section>
  )
}

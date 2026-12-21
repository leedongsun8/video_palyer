import type { ReactNode } from 'react'
import type { Bookmark } from '@shared/bookmarks'
import { formatTime } from '../lib/format'
import { useThumbnails } from '../hooks/useThumbnails'
import { useT } from '../lib/i18n'
import { CloseIcon } from './Icons'

interface Props {
  open: boolean
  onToggleOpen: () => void
  /** 지금 재생 중인 영상 */
  path: string | null
  bookmarks: Bookmark[]
  onJump: (time: number) => void
  onRemove: (id: string) => void
  resizer?: ReactNode
}

/** 아래 책갈피 영역. 지금 재생 중인 영상의 책갈피를 미리보기와 시간으로 보여 준다 */
export function BookmarksPanel({ open, onToggleOpen, path, bookmarks, onJump, onRemove, resizer }: Props) {
  const t = useT()
  const thumbs = useThumbnails(path, bookmarks.map((b) => b.time))
  return (
    <section className={`bookmarks-slot${open ? '' : ' collapsed'}`}>
      {open ? (
        <>
          <header className="panel-header" onDoubleClick={(e) => !(e.target as Element).closest('button, input') && onToggleOpen()} title={t('panelToggleHint')}>
            <span className="panel-title">
              {t('bookmarks')}
              {bookmarks.length > 0 && <span className="bookmark-count">{bookmarks.length}</span>}
            </span>
            <button className="text-btn" onClick={onToggleOpen} title={t('panelHide')}>
              {t('panelHide')}
            </button>
          </header>
          {!path || bookmarks.length === 0 ? (
            <div className="bookmarks-placeholder">{path ? t('bookmarksEmpty') : t('bookmarksNoVideo')}</div>
          ) : (
            <div className="bookmarks-list">
              {bookmarks.map((b) => (
                <div key={b.id} className="bookmark-card" data-time={b.time.toFixed(1)}>
                  <button className="bookmark-jump" onClick={() => onJump(b.time)} title={t('bookmarkJump')}>
                    <span className="bookmark-thumb">
                      {thumbs[b.time] && <img src={thumbs[b.time]} alt="" draggable={false} />}
                    </span>
                    <span className="bookmark-time">{formatTime(b.time)}</span>
                  </button>
                  <button
                    className="bookmark-remove"
                    title={t('bookmarkRemove')}
                    onClick={() => onRemove(b.id)}
                  >
                    <CloseIcon size={11} />
                  </button>
                </div>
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

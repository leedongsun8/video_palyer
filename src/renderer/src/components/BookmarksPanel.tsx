import { useEffect, useState, type ReactNode } from 'react'
import type { Bookmark } from '@shared/bookmarks'
import { formatTime } from '../lib/format'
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
  /** 모아보기 대상 영상(필터에 걸린 재생목록). scope가 filter일 때만 쓴다 */
  paths: string[]
  onJump: (time: number) => void
  /** 다른 영상의 책갈피: 그 영상을 열고 그 위치부터 */
  onJumpOther: (path: string, time: number) => void
  onRemove: (id: string) => void
  onRemoveOther: (path: string, id: string) => void
  /** 값이 바뀌면 모아보기를 다시 읽는다 */
  reload?: number
  resizer?: ReactNode
}

const fileName = (p: string): string => p.split(/[\\/]/).pop() ?? p

function Cards({
  path,
  bookmarks,
  onJump,
  onRemove
}: {
  path: string
  bookmarks: Bookmark[]
  onJump: (time: number) => void
  onRemove: (id: string) => void
}) {
  const t = useT()
  const thumbs = useThumbnails(path, bookmarks.map((b) => b.time))
  return (
    <>
      {bookmarks.map((b) => (
        <div key={b.id} className="bookmark-card" data-time={b.time.toFixed(1)} data-path={path}>
          <button className="bookmark-jump" onClick={() => onJump(b.time)} title={t('bookmarkJump')}>
            <span className="bookmark-thumb">
              {thumbs[b.time] && <img src={thumbs[b.time]} alt="" draggable={false} />}
            </span>
            <span className="bookmark-time">{formatTime(b.time)}</span>
          </button>
          <button className="bookmark-remove" title={t('bookmarkRemove')} onClick={() => onRemove(b.id)}>
            <CloseIcon size={11} />
          </button>
        </div>
      ))}
    </>
  )
}

/** 아래 책갈피 영역. 지금 영상의 책갈피, 또는 필터에 걸린 영상들의 책갈피를 영상별로 모아 보여 준다 */
export function BookmarksPanel(props: Props) {
  const { open, onToggleOpen, path, bookmarks, scope, onScope, paths, onJump, onJumpOther, onRemove, onRemoveOther, reload, resizer } = props
  const t = useT()
  const [all, setAll] = useState<Record<string, Bookmark[]>>({})
  const pathsKey = paths.join('\n')

  // 모아보기: 대상 영상이나 지금 영상 책갈피가 바뀌면 다시 읽는다
  useEffect(() => {
    if (!open || scope !== 'filter') return
    let alive = true
    void window.api.getBookmarksMany(pathsKey ? pathsKey.split('\n') : []).then((m) => alive && setAll(m))
    return () => {
      alive = false
    }
  }, [open, scope, pathsKey, bookmarks, reload])

  const groups = scope === 'filter' ? paths.filter((p) => all[p]?.length) : []
  const total = scope === 'filter' ? groups.reduce((n, p) => n + all[p].length, 0) : bookmarks.length

  return (
    <section className={`bookmarks-slot${open ? '' : ' collapsed'}`}>
      {open ? (
        <>
          <header className="panel-header" onDoubleClick={(e) => !(e.target as Element).closest('button, input') && onToggleOpen()} title={t('panelToggleHint')}>
            <span className="panel-title">
              {t('bookmarks')}
              {total > 0 && <span className="bookmark-count">{total}</span>}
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
              <button className="text-btn" onClick={onToggleOpen} title={t('panelHide')}>
                {t('panelHide')}
              </button>
            </span>
          </header>
          {scope === 'current' ? (
            !path || bookmarks.length === 0 ? (
              <div className="bookmarks-placeholder">{path ? t('bookmarksEmpty') : t('bookmarksNoVideo')}</div>
            ) : (
              <div className="bookmarks-list">
                <Cards path={path} bookmarks={bookmarks} onJump={onJump} onRemove={onRemove} />
              </div>
            )
          ) : groups.length === 0 ? (
            <div className="bookmarks-placeholder">{t('bookmarksNoneInFilter')}</div>
          ) : (
            <div className="bookmarks-list grouped">
              {groups.map((p) => (
                <div key={p} className="bookmark-group" data-name={fileName(p)}>
                  <div className="bookmark-group-name" title={p}>
                    {fileName(p)}
                  </div>
                  <div className="bookmark-group-cards">
                    <Cards
                      path={p}
                      bookmarks={all[p]}
                      onJump={(time) => (p === path ? onJump(time) : onJumpOther(p, time))}
                      onRemove={(id) => (p === path ? onRemove(id) : onRemoveOther(p, id))}
                    />
                  </div>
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

import type { ReactNode } from 'react'
import { useT } from '../lib/i18n'

interface Props {
  open: boolean
  onToggleOpen: () => void
  resizer?: ReactNode
}

/** 책갈피 자리는 이번 작업에서 영역만. 기능은 다음에. */
export function BookmarksPanel({ open, onToggleOpen, resizer }: Props) {
  const t = useT()
  return (
    <section className={`bookmarks-slot${open ? '' : ' collapsed'}`}>
      {open ? (
        <>
          <header className="panel-header">
            <span className="panel-title">{t('bookmarks')}</span>
            <button className="text-btn" onClick={onToggleOpen} title={t('panelHide')}>
              {t('panelHide')}
            </button>
          </header>
          <div className="bookmarks-placeholder">{t('bookmarksSoon')}</div>
          {resizer}
        </>
      ) : (
        <button className="slot-reopen horizontal" onClick={onToggleOpen} title={t('bookmarks')}>
          {t('bookmarks')}
        </button>
      )}
    </section>
  )
}

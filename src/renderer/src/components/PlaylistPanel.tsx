import { useEffect, useRef } from 'react'
import type { RepeatMode } from '@shared/types'
import { useT } from '../lib/i18n'
import { CloseIcon, PlusIcon, RepeatIcon } from './Icons'

export interface PlaylistItem {
  id: string
  path: string
  name: string
}

interface Props {
  items: PlaylistItem[]
  currentIndex: number
  repeat: RepeatMode
  onPlay: (index: number) => void
  onRemove: (index: number) => void
  onAdd: () => void
  onClear: () => void
  onCycleRepeat: () => void
}

export function PlaylistPanel({
  items,
  currentIndex,
  repeat,
  onPlay,
  onRemove,
  onAdd,
  onClear,
  onCycleRepeat
}: Props) {
  const t = useT()
  const activeRef = useRef<HTMLLIElement>(null)

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' })
  }, [currentIndex])

  const repeatLabel =
    repeat === 'all' ? t('repeatAll') : repeat === 'one' ? t('repeatOne') : t('repeatNone')

  return (
    <aside className="playlist">
      <header className="playlist-header">
        <span className="playlist-title">
          {t('playlist')} <span className="playlist-count">{items.length}</span>
        </span>
        <div className="playlist-actions">
          <button
            className={`icon-btn small${repeat !== 'none' ? ' on' : ''}`}
            title={repeatLabel}
            onClick={onCycleRepeat}
          >
            <RepeatIcon mode={repeat} />
          </button>
          <button className="icon-btn small" title={t('addFiles')} onClick={onAdd}>
            <PlusIcon />
          </button>
          <button className="text-btn" onClick={onClear} disabled={items.length === 0}>
            {t('clear')}
          </button>
        </div>
      </header>
      {items.length === 0 ? (
        <div className="playlist-empty">{t('playlistEmpty')}</div>
      ) : (
        <ol className="playlist-list">
          {items.map((item, i) => (
            <li
              key={item.id}
              ref={i === currentIndex ? activeRef : undefined}
              className={`playlist-item${i === currentIndex ? ' active' : ''}`}
              onDoubleClick={() => onPlay(i)}
              title={item.path}
            >
              <span className="playlist-index">{i + 1}</span>
              <span className="playlist-name">{item.name}</span>
              <button
                className="playlist-remove"
                title={t('remove')}
                onClick={(e) => {
                  e.stopPropagation()
                  onRemove(i)
                }}
              >
                <CloseIcon size={14} />
              </button>
            </li>
          ))}
        </ol>
      )}
    </aside>
  )
}

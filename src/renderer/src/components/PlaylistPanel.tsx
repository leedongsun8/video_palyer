import { useEffect, useRef, useState } from 'react'
import type { RepeatMode, ShuffleMode } from '@shared/types'
import { useT } from '../lib/i18n'
import { CloseIcon, PlusIcon, RepeatIcon, ShuffleIcon } from './Icons'
import { Menu, MenuDivider, MenuItem } from './Menu'

export interface PlaylistItem {
  id: string
  path: string
  name: string
  /** 랜덤(안 본 것만)에서 이미 본 것으로 치는지 */
  seen: boolean
}

interface Props {
  items: PlaylistItem[]
  currentIndex: number
  repeat: RepeatMode
  shuffle: ShuffleMode
  onPlay: (index: number) => void
  onRemove: (index: number) => void
  onDelete: (index: number) => void
  onShowInFolder: (index: number) => void
  onAdd: () => void
  onClear: () => void
  onCycleRepeat: () => void
  onCycleShuffle: () => void
}

const CONTEXT_MENU_HEIGHT = 190

export function PlaylistPanel({
  items,
  currentIndex,
  repeat,
  shuffle,
  onPlay,
  onRemove,
  onDelete,
  onShowInFolder,
  onAdd,
  onClear,
  onCycleRepeat,
  onCycleShuffle
}: Props) {
  const t = useT()
  const activeRef = useRef<HTMLLIElement>(null)
  const [context, setContext] = useState<{ id: string; x: number; y: number } | null>(null)

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' })
  }, [currentIndex])

  const repeatLabel =
    repeat === 'all' ? t('repeatAll') : repeat === 'one' ? t('repeatOne') : t('repeatNone')
  const shuffleLabel =
    shuffle === 'unseen' ? t('shuffleUnseen') : shuffle === 'random' ? t('shuffleRandom') : t('shuffleOff')

  const contextIndex = context ? items.findIndex((it) => it.id === context.id) : -1
  const runContext = (fn: (index: number) => void) => () => {
    const i = contextIndex
    setContext(null)
    if (i >= 0) fn(i)
  }

  return (
    <aside className="playlist">
      <header className="playlist-header">
        <span className="playlist-title">
          {t('playlist')} <span className="playlist-count">{items.length}</span>
        </span>
        <div className="playlist-actions">
          <button
            className={`icon-btn small${shuffle !== 'off' ? ' on' : ''}`}
            title={shuffleLabel}
            aria-label={shuffleLabel}
            onClick={onCycleShuffle}
          >
            <ShuffleIcon mode={shuffle} />
          </button>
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
              className={`playlist-item${i === currentIndex ? ' active' : ''}${
                shuffle === 'unseen' && item.seen && i !== currentIndex ? ' seen' : ''
              }`}
              onDoubleClick={() => onPlay(i)}
              onContextMenu={(e) => {
                e.preventDefault()
                setContext({ id: item.id, x: e.clientX, y: e.clientY })
              }}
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
      {context && contextIndex >= 0 && (
        <Menu
          onClose={() => setContext(null)}
          style={{
            position: 'fixed',
            left: Math.min(context.x, window.innerWidth - 270),
            right: 'auto',
            ...(context.y > window.innerHeight - CONTEXT_MENU_HEIGHT
              ? { bottom: window.innerHeight - context.y, top: 'auto' }
              : { top: context.y, bottom: 'auto' })
          }}
        >
          <MenuItem onClick={runContext(onPlay)}>{t('play')}</MenuItem>
          <MenuItem onClick={runContext(onShowInFolder)}>{t('showInFolder')}</MenuItem>
          <MenuItem onClick={runContext(onRemove)}>{t('remove')}</MenuItem>
          <MenuDivider />
          <MenuItem onClick={runContext(onDelete)} hint="Del">
            <span className="danger-text">{t('deleteFile')}</span>
          </MenuItem>
        </Menu>
      )}
    </aside>
  )
}

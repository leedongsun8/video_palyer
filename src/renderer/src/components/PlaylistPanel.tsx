import { useEffect, useRef, useState } from 'react'
import type { RepeatMode, ShuffleMode, TagDef } from '@shared/types'
import { useT } from '../lib/i18n'
import { CloseIcon, FolderOpenIcon, PlusIcon, RepeatIcon, ShuffleIcon } from './Icons'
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
  /** 고른 필터에 맞는 영상이 없을 때 안내 */
  emptyMessage?: string
  open?: boolean
  onToggleOpen?: () => void
  allTags?: TagDef[]
  tagsById?: Record<string, string[]>
  onToggleTag?: (itemId: string, tagId: string) => void
  onPlay: (index: number) => void
  onRemove: (index: number) => void
  onDelete: (index: number) => void
  onShowInFolder: (index: number) => void
  onAdd: () => void
  onAddFolder: () => void
  onClear: () => void
  onCycleRepeat: () => void
  onCycleShuffle: () => void
}

const CONTEXT_MENU_HEIGHT = 280

export function PlaylistPanel({
  items,
  currentIndex,
  repeat,
  shuffle,
  emptyMessage,
  open = true,
  onToggleOpen,
  allTags = [],
  tagsById = {},
  onToggleTag,
  onPlay,
  onRemove,
  onDelete,
  onShowInFolder,
  onAdd,
  onAddFolder,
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

  if (!open) {
    return (
      <aside className="side-slot playlist-slot collapsed">
        <button className="slot-reopen vertical" onClick={onToggleOpen} title={t('playlist')}>
          <span>{t('playlist')}</span>
        </button>
      </aside>
    )
  }

  return (
    <aside className="side-slot playlist-slot playlist">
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
          <button className="icon-btn small" title={t('addFolder')} onClick={onAddFolder}>
            <FolderOpenIcon size={16} />
          </button>
          <button className="text-btn" onClick={onClear} disabled={items.length === 0}>
            {t('clear')}
          </button>
          {onToggleOpen && (
            <button className="text-btn" onClick={onToggleOpen} title={t('panelHide')}>
              {t('panelHide')}
            </button>
          )}
        </div>
      </header>
      {items.length === 0 ? (
        <div className="playlist-empty">{emptyMessage ?? t('playlistEmpty')}</div>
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
          {allTags.length > 0 && onToggleTag && contextIndex >= 0 && (
            <>
              <MenuDivider />
              <div className="menu-section-label">{t('tags')}</div>
              {allTags.map((tag) => {
                const item = items[contextIndex]
                const on = !!item && (tagsById[item.id] ?? []).includes(tag.id)
                return (
                  <MenuItem
                    key={tag.id}
                    selected={on}
                    onClick={() => {
                      const i = contextIndex
                      setContext(null)
                      if (i >= 0) onToggleTag(items[i].id, tag.id)
                    }}
                  >
                    {tag.name}
                  </MenuItem>
                )
              })}
            </>
          )}
          <MenuDivider />
          <MenuItem onClick={runContext(onDelete)} hint="Del">
            <span className="danger-text">{t('deleteFile')}</span>
          </MenuItem>
        </Menu>
      )}
    </aside>
  )
}

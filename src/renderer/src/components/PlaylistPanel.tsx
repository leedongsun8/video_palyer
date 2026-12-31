import { useEffect, useRef, useState, type ReactNode } from 'react'
import { fileExt, fileStem } from '@shared/rename'
import type { RenameResult, RepeatMode, ShuffleMode } from '@shared/types'
import { formatFileSize } from '../lib/fileSize'
import { formatTime } from '../lib/format'
import { useT } from '../lib/i18n'
import { playlistCenterScrollTop } from '../lib/playlistScroll'
import { CloseIcon, FolderOpenIcon, PlayIcon, PlusIcon, RepeatIcon, ShuffleIcon } from './Icons'
import { NameSearch } from './NameSearch'
import { Menu, MenuDivider, MenuItem } from './Menu'

/** 경로별 재생 시간(초). 한 번 읽으면 목록을 다시 열어도 다시 재지 않는다 */
const durationCache = new Map<string, number>()

/** 재생목록에 보이는 파일의 길이를 뒤에서 읽는다. 동시에 두 개만 잰다 */
function useDurations(paths: string[]): Record<string, number> {
  const [durations, setDurations] = useState<Record<string, number>>({})
  const key = paths.join('\n')

  useEffect(() => {
    let alive = true
    const list = key ? key.split('\n') : []
    const known: Record<string, number> = {}
    for (const path of list) {
      const cached = durationCache.get(path)
      if (cached !== undefined) known[path] = cached
    }
    setDurations(known)
    const queue = list.filter((path) => !durationCache.has(path))
    const worker = async (): Promise<void> => {
      while (alive && queue.length) {
        const path = queue.shift()
        if (!path || durationCache.has(path)) continue
        let duration = 0
        try {
          duration = (await window.api.probe(path)).duration
        } catch {
          duration = 0
        }
        durationCache.set(path, duration)
        if (alive) setDurations((prev) => ({ ...prev, [path]: duration }))
      }
    }
    void Promise.all([worker(), worker()])
    return () => {
      alive = false
    }
  }, [key])

  return durations
}

const sizeCache = new Map<string, number>()

/** 재생목록에 보이는 파일의 용량 */
function useFileSizes(paths: string[]): Record<string, number> {
  const [sizes, setSizes] = useState<Record<string, number>>({})
  const key = paths.join('\n')

  useEffect(() => {
    let alive = true
    const list = key ? key.split('\n') : []
    const known: Record<string, number> = {}
    for (const path of list) {
      const cached = sizeCache.get(path)
      if (cached !== undefined) known[path] = cached
    }
    setSizes(known)
    const missing = list.filter((path) => !sizeCache.has(path))
    if (missing.length === 0) return
    void window.api.fileSizes(missing).then((found) => {
      for (const path of missing) sizeCache.set(path, found[path] ?? 0)
      if (!alive) return
      setSizes((prev) => {
        const next = { ...prev }
        for (const path of missing) next[path] = sizeCache.get(path) ?? 0
        return next
      })
    })
    return () => {
      alive = false
    }
  }, [key])

  return sizes
}

export interface PlaylistItem {
  id: string
  path: string
  name: string
  /** 랜덤(안 본 것만)에서 이미 본 것으로 치는지 */
  seen: boolean
}

export interface PlaylistTabView {
  id: string
  name: string
}

interface Props {
  tabs: PlaylistTabView[]
  activeTabId: string
  items: PlaylistItem[]
  currentIndex: number
  /** 필터 때문에 목록에서 빠진, 지금 재생 중인 파일명 */
  hiddenNowPlaying?: string | null
  repeat: RepeatMode
  shuffle: ShuffleMode
  /** 고른 필터에 맞는 영상이 없을 때 안내 */
  emptyMessage?: string
  open?: boolean
  onToggleOpen?: () => void
  onAddTag?: (index: number) => void
  resizer?: ReactNode
  onMouseLeave?: () => void
  onPlay: (index: number) => void
  onRemove: (index: number) => void
  onDelete: (index: number) => void
  onShowInFolder: (index: number) => void
  onRenameFile: (index: number, stem: string) => Promise<RenameResult>
  onAdd: () => void
  onAddFolder: () => void
  onClear: () => void
  onCycleRepeat: () => void
  onCycleShuffle: () => void
  onSelectTab: (id: string) => void
  onAddTab: () => void
  onRenameTab: (id: string, name: string) => void
  onDeleteTab: (id: string) => void
  searchActive: boolean
  onSearch: (query: string) => void
}

const CONTEXT_MENU_HEIGHT = 320

export function PlaylistPanel({
  tabs,
  activeTabId,
  items,
  currentIndex,
  hiddenNowPlaying,
  repeat,
  shuffle,
  emptyMessage,
  open = true,
  onToggleOpen,
  onAddTag,
  resizer,
  onMouseLeave,
  onPlay,
  onRemove,
  onDelete,
  onShowInFolder,
  onRenameFile,
  onAdd,
  onAddFolder,
  onClear,
  onCycleRepeat,
  onCycleShuffle,
  onSelectTab,
  onAddTab,
  onRenameTab,
  onDeleteTab,
  searchActive,
  onSearch
}: Props) {
  const t = useT()
  const listRef = useRef<HTMLOListElement>(null)
  const activeRef = useRef<HTMLLIElement>(null)
  const followRef = useRef(true)
  const programmaticRef = useRef(false)
  const [context, setContext] = useState<{ id: string; x: number; y: number } | null>(null)
  const [tabMenu, setTabMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  const [fileRename, setFileRename] = useState<{ id: string; stem: string } | null>(null)
  const renameRef = useRef<HTMLInputElement>(null)
  const fileRenameRef = useRef<HTMLInputElement>(null)
  const fileRenameBusy = useRef(false)

  const renamingId = renaming?.id ?? null
  useEffect(() => {
    if (!renamingId) return
    renameRef.current?.focus()
    renameRef.current?.select()
  }, [renamingId])

  const finishRename = (): void => {
    if (!renaming) return
    onRenameTab(renaming.id, renaming.name)
    setRenaming(null)
  }
  const fileRenameId = fileRename?.id ?? null
  useEffect(() => {
    // 글자를 칠 때마다 다시 고르면 다음 글자가 앞 글자를 덮어쓴다
    if (!fileRenameId) return
    fileRenameRef.current?.focus()
    fileRenameRef.current?.select()
  }, [fileRenameId])

  const finishFileRename = async (): Promise<void> => {
    if (!fileRename || fileRenameBusy.current) return
    const index = items.findIndex((it) => it.id === fileRename.id)
    const stem = fileRename.stem
    if (index < 0) {
      setFileRename(null)
      return
    }
    fileRenameBusy.current = true
    const result = await onRenameFile(index, stem)
    fileRenameBusy.current = false
    if (!result.ok && result.reason === 'invalid') return
    setFileRename(null)
  }
  const durations = useDurations(items.map((it) => it.path))
  const sizes = useFileSizes(items.map((it) => it.path))
  const itemKey = items.map((it) => it.id).join('\n')

  const centerActive = (): void => {
    const list = listRef.current
    const item = activeRef.current
    if (!list || !item) return
    const listRect = list.getBoundingClientRect()
    const itemRect = item.getBoundingClientRect()
    const itemOffsetTop = itemRect.top - listRect.top + list.scrollTop
    const next = playlistCenterScrollTop(list.clientHeight, itemOffsetTop, itemRect.height, list.scrollHeight)
    if (Math.abs(list.scrollTop - next) < 1) return
    programmaticRef.current = true
    list.scrollTop = next
    requestAnimationFrame(() => {
      programmaticRef.current = false
    })
  }

  useEffect(() => {
    followRef.current = true
    centerActive()
  }, [currentIndex, open])

  useEffect(() => {
    if (followRef.current) centerActive()
  }, [itemKey, open])

  useEffect(() => {
    const list = listRef.current
    if (!open || !list) return
    const onScroll = (): void => {
      if (!programmaticRef.current) followRef.current = false
    }
    const onResize = (): void => {
      if (followRef.current) centerActive()
    }
    list.addEventListener('scroll', onScroll)
    const observer = new ResizeObserver(onResize)
    observer.observe(list)
    return () => {
      list.removeEventListener('scroll', onScroll)
      observer.disconnect()
    }
  }, [open, itemKey])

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
      <aside className="side-slot playlist-slot collapsed" onMouseLeave={onMouseLeave}>
        <button className="slot-reopen vertical" onClick={onToggleOpen} title={t('panelToggleHint')}>
          <span>{t('playlist')}</span>
        </button>
      </aside>
    )
  }

  return (
    <aside className="side-slot playlist-slot playlist" onMouseLeave={onMouseLeave}>
      <header className="playlist-header" onDoubleClick={(e) => !(e.target as Element).closest('button, input') && onToggleOpen?.()} title={t('panelToggleHint')}>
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
      <div className="playlist-tabs">
        {tabs.map((tab) =>
          renaming?.id === tab.id ? (
            <input
              key={tab.id}
              ref={renameRef}
              className="playlist-tab-name"
              value={renaming.name}
              maxLength={40}
              onChange={(e) => setRenaming({ id: tab.id, name: e.target.value })}
              onBlur={finishRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') finishRename()
                if (e.key === 'Escape') setRenaming(null)
              }}
            />
          ) : (
            <button
              key={tab.id}
              className={`playlist-tab${tab.id === activeTabId ? ' active' : ''}`}
              title={tab.name}
              onClick={() => onSelectTab(tab.id)}
              onDoubleClick={() => setRenaming({ id: tab.id, name: tab.name })}
              onContextMenu={(e) => {
                e.preventDefault()
                setTabMenu({ id: tab.id, x: e.clientX, y: e.clientY })
              }}
            >
              {tab.name}
            </button>
          )
        )}
        <button className="playlist-tab-add" title={t('playlistTabAdd')} aria-label={t('playlistTabAdd')} onClick={onAddTab}>
          +
        </button>
      </div>
      <NameSearch active={searchActive} onSearch={onSearch} />
      {hiddenNowPlaying && (
        <div className="playlist-now" title={hiddenNowPlaying}>
          <span className="playlist-now-icon">
            <PlayIcon />
          </span>
          <span className="playlist-now-label">{t('playlistNowPlaying')}</span>
          <span className="playlist-now-name">{hiddenNowPlaying}</span>
        </div>
      )}
      {items.length === 0 ? (
        <div className="playlist-empty">{emptyMessage ?? t('playlistEmpty')}</div>
      ) : (
        <ol className="playlist-list" ref={listRef}>
          {items.map((item, i) => (
            <li
              key={item.id}
              ref={i === currentIndex ? activeRef : undefined}
              className={`playlist-item${i === currentIndex ? ' active' : ''}${
                shuffle === 'unseen' && item.seen && i !== currentIndex ? ' seen' : ''
              }`}
              onDoubleClick={() => {
                if (fileRename?.id !== item.id) onPlay(i)
              }}
              onContextMenu={(e) => {
                e.preventDefault()
                setContext({ id: item.id, x: e.clientX, y: e.clientY })
              }}
              title={item.path}
            >
              <span className="playlist-index">
                {i === currentIndex ? (
                  <span className="playlist-now-icon" title={t('playlistNowPlaying')}>
                    <PlayIcon />
                  </span>
                ) : (
                  i + 1
                )}
              </span>
              {fileRename?.id === item.id ? (
                <>
                  <input
                    ref={fileRenameRef}
                    className="playlist-file-name"
                    value={fileRename.stem}
                    onChange={(e) => setFileRename({ ...fileRename, stem: e.target.value })}
                    onClick={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => e.stopPropagation()}
                    onBlur={() => void finishFileRename()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void finishFileRename()
                      if (e.key === 'Escape') setFileRename(null)
                    }}
                  />
                  {fileExt(item.name) && <span className="playlist-file-ext">{fileExt(item.name)}</span>}
                </>
              ) : (
                <span className="playlist-name">{item.name}</span>
              )}
              {(sizes[item.path] ?? 0) > 0 && (
                <span className="playlist-size">{formatFileSize(sizes[item.path])}</span>
              )}
              {(durations[item.path] ?? 0) > 0 && (
                <span className="playlist-duration">{formatTime(durations[item.path])}</span>
              )}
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
          <MenuItem
            onClick={runContext((index) => {
              const item = items[index]
              if (item) setFileRename({ id: item.id, stem: fileStem(item.name) })
            })}
          >
            {t('renameFile')}
          </MenuItem>
          <MenuItem onClick={runContext(onRemove)}>{t('remove')}</MenuItem>
          {onAddTag && <MenuItem onClick={runContext(onAddTag)}>{t('addTag')}</MenuItem>}
          <MenuDivider />
          <MenuItem onClick={runContext(onDelete)} hint="Del">
            <span className="danger-text">{t('deleteFile')}</span>
          </MenuItem>
        </Menu>
      )}
      {tabMenu && (
        <Menu
          onClose={() => setTabMenu(null)}
          style={{
            position: 'fixed',
            left: Math.min(tabMenu.x, window.innerWidth - 200),
            right: 'auto',
            top: Math.min(tabMenu.y, window.innerHeight - 90),
            bottom: 'auto'
          }}
        >
          <MenuItem
            onClick={() => {
              const tab = tabs.find((item) => item.id === tabMenu.id)
              setTabMenu(null)
              if (tab) setRenaming({ id: tab.id, name: tab.name })
            }}
          >
            {t('playlistTabRename')}
          </MenuItem>
          <MenuItem
            disabled={tabs.length < 2}
            onClick={() => {
              const id = tabMenu.id
              setTabMenu(null)
              if (tabs.length > 1) onDeleteTab(id)
            }}
          >
            <span className="danger-text">{t('playlistTabDelete')}</span>
          </MenuItem>
        </Menu>
      )}
      {resizer}
    </aside>
  )
}

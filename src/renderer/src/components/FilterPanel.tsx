import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import type { FilterCatalog, FilterDef, FilterMatchMode, TagDef } from '@shared/types'
import {
  activeFilterTab,
  addTagToFilter,
  filterTabName,
  findFilterByName,
  findTagByName,
  moveTag,
  newId,
  updateActiveTab
} from '@shared/filters'
import { useT } from '../lib/i18n'
import { CloseIcon } from './Icons'
import { Menu, MenuItem } from './Menu'

interface Props {
  open: boolean
  catalog: FilterCatalog
  onChange: (next: FilterCatalog) => void
  onToggleOpen: () => void
  resizer?: ReactNode
  onMouseLeave?: () => void
}

const MODES: { mode: FilterMatchMode; label: 'filterModeGrouped' | 'filterMatchAny' | 'filterMatchAll'; hint: 'filterModeGroupedHint' | 'filterMatchAnyHint' | 'filterMatchAllHint' }[] = [
  { mode: 'grouped', label: 'filterModeGrouped', hint: 'filterModeGroupedHint' },
  { mode: 'any', label: 'filterMatchAny', hint: 'filterMatchAnyHint' },
  { mode: 'all', label: 'filterMatchAll', hint: 'filterMatchAllHint' }
]

/** 왼쪽 필터 패널. 줄 하나가 필터(분류)이고, 그 줄의 칩이 태그. 태그 칩을 눌러 재생목록을 거른다 */
export function FilterPanel({ open, catalog, onChange, onToggleOpen, resizer, onMouseLeave }: Props) {
  const t = useT()
  const [editing, setEditing] = useState(false)
  const [filterDraft, setFilterDraft] = useState('')
  const [tagDrafts, setTagDrafts] = useState<Record<string, string>>({})
  /** 편집 모드가 아닐 때 + 를 누른 필터. 그 줄에만 태그 입력칸을 연다 */
  const [addingFilterId, setAddingFilterId] = useState<string | null>(null)
  const [dragTagId, setDragTagId] = useState<string | null>(null)
  const [drop, setDrop] = useState<{ filterId: string; beforeId: string | null; targetId: string | null; after: boolean } | null>(null)
  const [tabMenu, setTabMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  const renameRef = useRef<HTMLInputElement>(null)

  const tab = activeFilterTab(catalog)
  const { filters, activeTagIds, matchMode, untaggedOnly } = tab
  const patchTab = (fn: (current: typeof tab) => typeof tab): void => onChange(updateActiveTab(catalog, fn))
  const patchFilter = (id: string, fn: (f: FilterDef) => FilterDef): void =>
    patchTab((current) => ({ ...current, filters: current.filters.map((f) => (f.id === id ? fn(f) : f)) }))

  useEffect(() => {
    if (renaming) renameRef.current?.select()
  }, [renaming])

  const finishRename = (): void => {
    if (!renaming) return
    const name = renaming.name.trim().slice(0, 40)
    setRenaming(null)
    if (!name) return
    onChange({ ...catalog, tabs: catalog.tabs.map((item) => (item.id === renaming.id ? { ...item, name } : item)) })
  }

  const selectTab = (id: string): void => {
    if (id === catalog.activeTabId) return
    setAddingFilterId(null)
    setTagDrafts({})
    setFilterDraft('')
    onChange({ ...catalog, activeTabId: id })
  }

  const addTab = (): void => {
    const next = { id: newId('ftab'), name: t('filterTabNew'), filters: [], activeTagIds: [], matchMode: 'grouped' as const, untaggedOnly: false }
    setAddingFilterId(null)
    setTagDrafts({})
    onChange({ ...catalog, tabs: [...catalog.tabs, next], activeTabId: next.id })
  }

  const deleteTab = (id: string): void => {
    if (catalog.tabs.length < 2) return
    if (!window.confirm(t('filterTabDeleteConfirm'))) return
    const tabs = catalog.tabs.filter((item) => item.id !== id)
    onChange({ ...catalog, tabs, activeTabId: catalog.activeTabId === id ? tabs[0].id : catalog.activeTabId })
  }

  const toggleTag = (id: string): void =>
    patchTab((current) => ({
      ...current,
      untaggedOnly: false,
      activeTagIds: current.activeTagIds.includes(id) ? current.activeTagIds.filter((x) => x !== id) : [...current.activeTagIds, id]
    }))

  const addFilter = (): void => {
    const name = filterDraft.trim()
    setFilterDraft('')
    if (!name || findFilterByName(filters, name)) return
    patchTab((current) => ({ ...current, filters: [...current.filters, { id: newId('flt'), name, tags: [] }] }))
  }

  const renameFilter = (f: FilterDef, raw: string): void => {
    const name = raw.trim()
    const other = findFilterByName(filters, name)
    if (!name || name === f.name || (other && other.id !== f.id)) return
    patchFilter(f.id, (x) => ({ ...x, name }))
  }

  const removeFilter = (f: FilterDef): void => {
    const gone = new Set(f.tags.map((x) => x.id))
    patchTab((current) => ({
      ...current,
      filters: current.filters.filter((x) => x.id !== f.id),
      activeTagIds: current.activeTagIds.filter((id) => !gone.has(id))
    }))
  }

  const moveFilter = (index: number, dir: -1 | 1): void => {
    const to = index + dir
    if (to < 0 || to >= filters.length) return
    const next = [...filters]
    ;[next[index], next[to]] = [next[to], next[index]]
    patchTab((current) => ({ ...current, filters: next }))
  }

  const addTag = (f: FilterDef): void => {
    const added = addTagToFilter(catalog, f.id, tagDrafts[f.id] ?? '')
    setTagDrafts((d) => ({ ...d, [f.id]: '' }))
    if (added) onChange(added.catalog)
  }

  const renameTag = (f: FilterDef, tag: TagDef, raw: string): void => {
    const name = raw.trim()
    const other = findTagByName(f.tags, name)
    if (!name || name === tag.name || (other && other.id !== tag.id)) return
    patchFilter(f.id, (x) => ({ ...x, tags: x.tags.map((y) => (y.id === tag.id ? { ...y, name } : y)) }))
  }

  const removeTag = (f: FilterDef, tag: TagDef): void => {
    patchTab((current) => ({
      ...current,
      filters: current.filters.map((x) => (x.id === f.id ? { ...x, tags: x.tags.filter((y) => y.id !== tag.id) } : x)),
      activeTagIds: current.activeTagIds.filter((id) => id !== tag.id)
    }))
  }

  const endDrag = (): void => {
    setDragTagId(null)
    setDrop(null)
  }

  const commitDrop = (e: DragEvent): void => {
    e.preventDefault()
    if (dragTagId && drop) {
      const next = moveTag(filters, dragTagId, drop.filterId, drop.beforeId)
      if (next !== filters) patchTab((current) => ({ ...current, filters: [...next] }))
    }
    endDrag()
  }

  /** 태그 칩을 끌어서 순서를 바꾼다. 칩의 왼쪽 절반에 놓으면 앞, 오른쪽 절반이면 뒤 */
  const chipDnd = (f: FilterDef, tag: TagDef, index: number) => ({
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.setData('application/x-sage-tag', tag.id)
      e.dataTransfer.effectAllowed = 'move'
      setDragTagId(tag.id)
    },
    onDragEnd: endDrag,
    onDragOver: (e: DragEvent) => {
      if (!dragTagId) return
      e.preventDefault()
      const rect = e.currentTarget.getBoundingClientRect()
      const after = e.clientX > rect.left + rect.width / 2
      setDrop({ filterId: f.id, beforeId: after ? (f.tags[index + 1]?.id ?? null) : tag.id, targetId: tag.id, after })
    },
    onDrop: commitDrop
  })

  const dropClass = (tag: TagDef): string =>
    dragTagId && drop?.targetId === tag.id && drop.beforeId !== dragTagId
      ? drop.after
        ? ' drop-after'
        : ' drop-before'
      : ''

  return (
    <aside className={`side-slot filter-slot${open ? '' : ' collapsed'}`} onMouseLeave={onMouseLeave}>
      {open ? (
        <>
          <header className="panel-header" onDoubleClick={(e) => !(e.target as Element).closest('button, input') && onToggleOpen()} title={t('panelToggleHint')}>
            <span className="panel-title">{t('filters')}</span>
            <span className="panel-header-actions">
              <button
                className={`text-btn${editing ? ' primary' : ''}`}
                onClick={() => setEditing((v) => !v)}
                title={t('filterEditHint')}
              >
                {editing ? t('done') : t('edit')}
              </button>
              <button className="text-btn" onClick={onToggleOpen} title={t('panelHide')}>
                {t('panelHide')}
              </button>
            </span>
          </header>

          <div className="filter-tabs">
            {catalog.tabs.map((item) => {
              const label = filterTabName(item, t('filterTabDefault'))
              return renaming?.id === item.id ? (
                <input
                  key={item.id}
                  ref={renameRef}
                  className="filter-tab-name"
                  value={renaming.name}
                  maxLength={40}
                  onChange={(e) => setRenaming({ id: item.id, name: e.target.value })}
                  onBlur={finishRename}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') finishRename()
                    if (e.key === 'Escape') setRenaming(null)
                  }}
                />
              ) : (
                <button
                  key={item.id}
                  className={`filter-tab${item.id === catalog.activeTabId ? ' active' : ''}`}
                  title={label}
                  onClick={() => selectTab(item.id)}
                  onDoubleClick={() => setRenaming({ id: item.id, name: label })}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    setTabMenu({ id: item.id, x: e.clientX, y: e.clientY })
                  }}
                >
                  {label}
                </button>
              )
            })}
            <button className="filter-tab-add" title={t('playlistTabAdd')} aria-label={t('playlistTabAdd')} onClick={addTab}>
              +
            </button>
          </div>

          <div className="filter-body">
            <div className="filter-top">
              <button
                className={`filter-chip${!untaggedOnly && activeTagIds.length === 0 ? ' active' : ''}`}
                onClick={() => patchTab((current) => ({ ...current, untaggedOnly: false, activeTagIds: [] }))}
              >
                {t('filterAll')}
              </button>
              <button
                className={`filter-chip${untaggedOnly ? ' active' : ''}`}
                onClick={() => patchTab((current) => ({ ...current, untaggedOnly: true, activeTagIds: [] }))}
                title={t('filterUntaggedHint')}
              >
                {t('filterUntagged')}
              </button>
              <div className="segmented filter-mode">
                {MODES.map((m) => (
                  <button
                    key={m.mode}
                    className={matchMode === m.mode ? 'active' : ''}
                    onClick={() => patchTab((current) => ({ ...current, matchMode: m.mode }))}
                    title={t(m.hint)}
                  >
                    {t(m.label)}
                  </button>
                ))}
              </div>
            </div>

            {filters.length === 0 && <p className="muted filter-empty">{t('filterEmpty')}</p>}

            <ul className="filter-rows">
              {filters.map((f, index) => (
                <li key={f.id} className="filter-row" data-filter={f.name}>
                  <div className="filter-row-head">
                    {editing ? (
                      <>
                        <input
                          className="filter-input grow filter-row-rename"
                          defaultValue={f.name}
                          key={f.name}
                          onBlur={(e) => renameFilter(f, e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                        />
                        <button
                          className="icon-btn small"
                          title={t('moveUp')}
                          disabled={index === 0}
                          onClick={() => moveFilter(index, -1)}
                        >
                          ▲
                        </button>
                        <button
                          className="icon-btn small"
                          title={t('moveDown')}
                          disabled={index === filters.length - 1}
                          onClick={() => moveFilter(index, 1)}
                        >
                          ▼
                        </button>
                        <button
                          className="icon-btn small danger-ghost"
                          title={t('delete')}
                          onClick={() => removeFilter(f)}
                        >
                          <CloseIcon size={12} />
                        </button>
                      </>
                    ) : (
                      <span className="filter-row-name">{f.name}</span>
                    )}
                  </div>
                  <div
                    className={`filter-row-tags${dragTagId && drop?.filterId === f.id && drop.targetId === null ? ' drop-end' : ''}`}
                    onDragOver={(e) => {
                      if (!dragTagId || e.target !== e.currentTarget) return
                      e.preventDefault()
                      setDrop({ filterId: f.id, beforeId: null, targetId: null, after: true })
                    }}
                    onDrop={commitDrop}
                  >
                    {f.tags.map((tag, ti) =>
                      editing ? (
                        <span
                          key={tag.id}
                          className={`tag-edit-chip${dragTagId === tag.id ? ' dragging' : ''}${dropClass(tag)}`}
                          {...chipDnd(f, tag, ti)}
                        >
                          <span className="tag-grip" title={t('dragToReorder')}>
                            ⋮⋮
                          </span>
                          <input
                            className="tag-edit-input"
                            defaultValue={tag.name}
                            key={tag.name}
                            size={Math.max(2, tag.name.length + 1)}
                            onBlur={(e) => renameTag(f, tag, e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                          />
                          <button className="tag-edit-remove" title={t('delete')} onClick={() => removeTag(f, tag)}>
                            <CloseIcon size={10} />
                          </button>
                        </span>
                      ) : (
                        <button
                          key={tag.id}
                          className={`tag-chip${activeTagIds.includes(tag.id) ? ' on' : ''}${dragTagId === tag.id ? ' dragging' : ''}${dropClass(tag)}`}
                          onClick={() => toggleTag(tag.id)}
                          title={t('dragToReorder')}
                          {...chipDnd(f, tag, ti)}
                        >
                          {tag.name}
                        </button>
                      )
                    )}
                    {(editing || addingFilterId === f.id) && (
                      <input
                        className="tag-add-input"
                        value={tagDrafts[f.id] ?? ''}
                        placeholder={t('tagAddPlaceholder')}
                        autoFocus={!editing}
                        onChange={(e) => setTagDrafts((d) => ({ ...d, [f.id]: e.target.value }))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') addTag(f)
                          if (e.key === 'Escape') {
                            setAddingFilterId(null)
                            setTagDrafts((d) => ({ ...d, [f.id]: '' }))
                          }
                        }}
                        onBlur={() => {
                          if (!editing && !(tagDrafts[f.id] ?? '').trim()) setAddingFilterId(null)
                        }}
                      />
                    )}
                    {!editing && addingFilterId !== f.id && (
                      <button
                        className="tag-add-btn"
                        title={t('addTag')}
                        onClick={() => setAddingFilterId(f.id)}
                      >
                        +
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>

            {editing && (
              <div className="filter-add-row">
                <input
                  className="filter-input"
                  value={filterDraft}
                  placeholder={t('filterNamePlaceholder')}
                  onChange={(e) => setFilterDraft(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addFilter()}
                />
                <button className="text-btn primary" onClick={addFilter}>
                  {t('addFilter')}
                </button>
              </div>
            )}
          </div>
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
                  const item = catalog.tabs.find((entry) => entry.id === tabMenu.id)
                  setTabMenu(null)
                  if (item) setRenaming({ id: item.id, name: filterTabName(item, t('filterTabDefault')) })
                }}
              >
                {t('playlistTabRename')}
              </MenuItem>
              <MenuItem
                disabled={catalog.tabs.length < 2}
                onClick={() => {
                  const id = tabMenu.id
                  setTabMenu(null)
                  deleteTab(id)
                }}
              >
                <span className="danger-text">{t('playlistTabDelete')}</span>
              </MenuItem>
            </Menu>
          )}
          {resizer}
        </>
      ) : (
        <button className="slot-reopen vertical" onClick={onToggleOpen} onDoubleClick={onToggleOpen} title={t('panelToggleHint')}>
          <span>{t('filters')}</span>
        </button>
      )}
    </aside>
  )
}

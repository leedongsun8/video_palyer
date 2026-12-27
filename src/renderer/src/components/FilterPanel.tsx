import { useState, type DragEvent, type ReactNode } from 'react'
import type { FilterCatalog, FilterDef, FilterMatchMode, TagDef } from '@shared/types'
import { addTagToFilter, findFilterByName, findTagByName, moveTag, newId } from '@shared/filters'
import { useT } from '../lib/i18n'
import { CloseIcon } from './Icons'

interface Props {
  open: boolean
  catalog: FilterCatalog
  onChange: (next: FilterCatalog) => void
  onToggleOpen: () => void
  nameQuery: string
  onNameQuery: (query: string) => void
  resizer?: ReactNode
}

const MODES: { mode: FilterMatchMode; label: 'filterModeGrouped' | 'filterMatchAny' | 'filterMatchAll'; hint: 'filterModeGroupedHint' | 'filterMatchAnyHint' | 'filterMatchAllHint' }[] = [
  { mode: 'grouped', label: 'filterModeGrouped', hint: 'filterModeGroupedHint' },
  { mode: 'any', label: 'filterMatchAny', hint: 'filterMatchAnyHint' },
  { mode: 'all', label: 'filterMatchAll', hint: 'filterMatchAllHint' }
]

/** 왼쪽 필터 패널. 줄 하나가 필터(분류)이고, 그 줄의 칩이 태그. 태그 칩을 눌러 재생목록을 거른다 */
export function FilterPanel({ open, catalog, onChange, onToggleOpen, nameQuery, onNameQuery, resizer }: Props) {
  const t = useT()
  const [editing, setEditing] = useState(false)
  const [filterDraft, setFilterDraft] = useState('')
  const [tagDrafts, setTagDrafts] = useState<Record<string, string>>({})
  /** 편집 모드가 아닐 때 + 를 누른 필터. 그 줄에만 태그 입력칸을 연다 */
  const [addingFilterId, setAddingFilterId] = useState<string | null>(null)
  const [dragTagId, setDragTagId] = useState<string | null>(null)
  const [drop, setDrop] = useState<{ filterId: string; beforeId: string | null; targetId: string | null; after: boolean } | null>(null)

  const { filters, activeTagIds, matchMode } = catalog
  const patchFilter = (id: string, fn: (f: FilterDef) => FilterDef): void =>
    onChange({ ...catalog, filters: filters.map((f) => (f.id === id ? fn(f) : f)) })

  const toggleTag = (id: string): void =>
    onChange({
      ...catalog,
      untaggedOnly: false,
      activeTagIds: activeTagIds.includes(id) ? activeTagIds.filter((x) => x !== id) : [...activeTagIds, id]
    })

  const addFilter = (): void => {
    const name = filterDraft.trim()
    setFilterDraft('')
    if (!name || findFilterByName(filters, name)) return
    onChange({ ...catalog, filters: [...filters, { id: newId('flt'), name, tags: [] }] })
  }

  const renameFilter = (f: FilterDef, raw: string): void => {
    const name = raw.trim()
    const other = findFilterByName(filters, name)
    if (!name || name === f.name || (other && other.id !== f.id)) return
    patchFilter(f.id, (x) => ({ ...x, name }))
  }

  const removeFilter = (f: FilterDef): void => {
    const gone = new Set(f.tags.map((x) => x.id))
    onChange({
      ...catalog,
      filters: filters.filter((x) => x.id !== f.id),
      activeTagIds: activeTagIds.filter((id) => !gone.has(id))
    })
  }

  const moveFilter = (index: number, dir: -1 | 1): void => {
    const to = index + dir
    if (to < 0 || to >= filters.length) return
    const next = [...filters]
    ;[next[index], next[to]] = [next[to], next[index]]
    onChange({ ...catalog, filters: next })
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
    onChange({
      ...catalog,
      filters: filters.map((x) => (x.id === f.id ? { ...x, tags: x.tags.filter((y) => y.id !== tag.id) } : x)),
      activeTagIds: activeTagIds.filter((id) => id !== tag.id)
    })
  }

  const endDrag = (): void => {
    setDragTagId(null)
    setDrop(null)
  }

  const commitDrop = (e: DragEvent): void => {
    e.preventDefault()
    if (dragTagId && drop) {
      const next = moveTag(filters, dragTagId, drop.filterId, drop.beforeId)
      if (next !== filters) onChange({ ...catalog, filters: [...next] })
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
    <aside className={`side-slot filter-slot${open ? '' : ' collapsed'}`}>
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

          <div className="filter-body">
            <div className="filter-top">
              <button
                className={`filter-chip${!catalog.untaggedOnly && activeTagIds.length === 0 ? ' active' : ''}`}
                onClick={() => onChange({ ...catalog, untaggedOnly: false, activeTagIds: [] })}
              >
                {t('filterAll')}
              </button>
              <button
                className={`filter-chip${catalog.untaggedOnly ? ' active' : ''}`}
                onClick={() => onChange({ ...catalog, untaggedOnly: true, activeTagIds: [] })}
                title={t('filterUntaggedHint')}
              >
                {t('filterUntagged')}
              </button>
              <div className="segmented filter-mode">
                {MODES.map((m) => (
                  <button
                    key={m.mode}
                    className={matchMode === m.mode ? 'active' : ''}
                    onClick={() => onChange({ ...catalog, matchMode: m.mode })}
                    title={t(m.hint)}
                  >
                    {t(m.label)}
                  </button>
                ))}
              </div>
              <input
                className="name-search"
                type="search"
                value={nameQuery}
                placeholder={t('nameSearchPlaceholder')}
                aria-label={t('nameSearchPlaceholder')}
                onChange={(e) => onNameQuery(e.target.value)}
              />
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

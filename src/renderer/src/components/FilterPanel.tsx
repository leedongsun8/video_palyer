import { useState } from 'react'
import type { FilterCatalog, FilterDef, FilterMatchMode, TagDef } from '@shared/types'
import { findTagByName, newId } from '@shared/filters'
import { useT } from '../lib/i18n'
import { CloseIcon, PlusIcon } from './Icons'

interface Props {
  open: boolean
  catalog: FilterCatalog
  onChange: (next: FilterCatalog) => void
  onToggleOpen: () => void
}

export function FilterPanel({ open, catalog, onChange, onToggleOpen }: Props) {
  const t = useT()
  const [expandedFilter, setExpandedFilter] = useState<string | null>(null)
  const [renamingFilter, setRenamingFilter] = useState<string | null>(null)
  const [nameDraft, setNameDraft] = useState('')
  const [tagDraft, setTagDraft] = useState('')
  const [filterNameDraft, setFilterNameDraft] = useState('')

  const save = (next: FilterCatalog) => onChange(next)

  const toggleFilter = (id: string) => {
    const on = catalog.activeFilterIds.includes(id)
    save({
      ...catalog,
      activeFilterIds: on
        ? catalog.activeFilterIds.filter((x) => x !== id)
        : [...catalog.activeFilterIds, id]
    })
  }

  const setMode = (matchMode: FilterMatchMode) => save({ ...catalog, matchMode })
  const clearActive = () => save({ ...catalog, activeFilterIds: [] })

  const addTag = () => {
    const name = tagDraft.trim()
    if (!name || findTagByName(catalog.tags, name)) {
      setTagDraft('')
      return
    }
    save({ ...catalog, tags: [...catalog.tags, { id: newId('tag'), name }] })
    setTagDraft('')
  }

  const renameTag = (tag: TagDef, name: string) => {
    const n = name.trim()
    if (!n) return
    const other = findTagByName(catalog.tags, n)
    if (other && other.id !== tag.id) return
    save({ ...catalog, tags: catalog.tags.map((x) => (x.id === tag.id ? { ...x, name: n } : x)) })
  }

  const removeTag = (id: string) => {
    save({
      ...catalog,
      tags: catalog.tags.filter((x) => x.id !== id),
      filters: catalog.filters.map((f) => ({ ...f, tagIds: f.tagIds.filter((tid) => tid !== id) }))
    })
  }

  const addFilter = () => {
    const name = filterNameDraft.trim() || t('filterUntitled')
    const id = newId('flt')
    save({
      ...catalog,
      filters: [...catalog.filters, { id, name, tagIds: [] }]
    })
    setFilterNameDraft('')
    setExpandedFilter(id)
  }

  const renameFilter = (filter: FilterDef, name: string) => {
    const n = name.trim()
    if (!n) return
    save({
      ...catalog,
      filters: catalog.filters.map((f) => (f.id === filter.id ? { ...f, name: n } : f))
    })
  }

  const removeFilter = (id: string) => {
    save({
      ...catalog,
      filters: catalog.filters.filter((f) => f.id !== id),
      activeFilterIds: catalog.activeFilterIds.filter((x) => x !== id)
    })
    if (expandedFilter === id) setExpandedFilter(null)
  }

  const toggleFilterTag = (filterId: string, tagId: string) => {
    save({
      ...catalog,
      filters: catalog.filters.map((f) => {
        if (f.id !== filterId) return f
        const on = f.tagIds.includes(tagId)
        return { ...f, tagIds: on ? f.tagIds.filter((x) => x !== tagId) : [...f.tagIds, tagId] }
      })
    })
  }

  return (
    <aside className={`side-slot filter-slot${open ? '' : ' collapsed'}`}>
      {open ? (
        <>
          <header className="panel-header">
            <span className="panel-title">{t('filters')}</span>
            <button className="text-btn" onClick={onToggleOpen} title={t('panelHide')}>
              {t('panelHide')}
            </button>
          </header>

          <div className="filter-body">
            <div className="filter-section">
              <div className="filter-section-head">
                <button
                  className={`filter-chip${catalog.activeFilterIds.length === 0 ? ' active' : ''}`}
                  onClick={clearActive}
                >
                  {t('filterAll')}
                </button>
              </div>
              <div className="segmented filter-mode">
                <button
                  className={catalog.matchMode === 'any' ? 'active' : ''}
                  onClick={() => setMode('any')}
                  title={t('filterMatchAnyHint')}
                >
                  {t('filterMatchAny')}
                </button>
                <button
                  className={catalog.matchMode === 'all' ? 'active' : ''}
                  onClick={() => setMode('all')}
                  title={t('filterMatchAllHint')}
                >
                  {t('filterMatchAll')}
                </button>
              </div>
              <ul className="filter-list">
                {catalog.filters.map((f) => {
                  const active = catalog.activeFilterIds.includes(f.id)
                  const renaming = renamingFilter === f.id
                  const expanded = expandedFilter === f.id
                  return (
                    <li key={f.id} className={`filter-item${active ? ' active' : ''}`}>
                      <div className="filter-item-row">
                        <label className="filter-check">
                          <input
                            type="checkbox"
                            checked={active}
                            onChange={() => toggleFilter(f.id)}
                          />
                          {renaming ? (
                            <input
                              className="filter-rename"
                              value={nameDraft}
                              autoFocus
                              onChange={(e) => setNameDraft(e.target.value)}
                              onBlur={() => {
                                renameFilter(f, nameDraft)
                                setRenamingFilter(null)
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                                if (e.key === 'Escape') setRenamingFilter(null)
                              }}
                              onClick={(e) => e.stopPropagation()}
                            />
                          ) : (
                            <button
                              className="filter-name"
                              onDoubleClick={() => {
                                setRenamingFilter(f.id)
                                setNameDraft(f.name)
                              }}
                              onClick={() => toggleFilter(f.id)}
                            >
                              {f.name}
                              <span className="filter-tag-count">{f.tagIds.length}</span>
                            </button>
                          )}
                        </label>
                        <button
                          className="text-btn tiny"
                          onClick={() => setExpandedFilter(expanded ? null : f.id)}
                        >
                          {t('edit')}
                        </button>
                        <button
                          className="icon-btn small danger-ghost"
                          title={t('delete')}
                          onClick={() => removeFilter(f.id)}
                        >
                          <CloseIcon size={12} />
                        </button>
                      </div>
                      {expanded && (
                        <div className="filter-tag-pick">
                          {catalog.tags.length === 0 ? (
                            <span className="muted">{t('noTagsYet')}</span>
                          ) : (
                            catalog.tags.map((tag) => (
                              <button
                                key={tag.id}
                                className={`tag-chip${f.tagIds.includes(tag.id) ? ' on' : ''}`}
                                onClick={() => toggleFilterTag(f.id, tag.id)}
                              >
                                {tag.name}
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
              <div className="filter-add-row">
                <input
                  className="filter-input"
                  value={filterNameDraft}
                  placeholder={t('filterNamePlaceholder')}
                  onChange={(e) => setFilterNameDraft(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addFilter()}
                />
                <button className="icon-btn small" title={t('addFilter')} onClick={addFilter}>
                  <PlusIcon />
                </button>
              </div>
            </div>

            <div className="filter-section">
              <div className="panel-subtitle">{t('tags')}</div>
              <ul className="tag-manage-list">
                {catalog.tags.map((tag) => (
                  <li key={tag.id} className="tag-manage-item">
                    <input
                      className="filter-input grow"
                      defaultValue={tag.name}
                      onBlur={(e) => renameTag(tag, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                      }}
                    />
                    <button
                      className="icon-btn small danger-ghost"
                      title={t('delete')}
                      onClick={() => removeTag(tag.id)}
                    >
                      <CloseIcon size={12} />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="filter-add-row">
                <input
                  className="filter-input"
                  value={tagDraft}
                  placeholder={t('tagNamePlaceholder')}
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addTag()}
                />
                <button className="icon-btn small" title={t('addTag')} onClick={addTag}>
                  <PlusIcon />
                </button>
              </div>
            </div>
          </div>
        </>
      ) : (
        <button className="slot-reopen vertical" onClick={onToggleOpen} title={t('filters')}>
          <span>{t('filters')}</span>
        </button>
      )}
    </aside>
  )
}

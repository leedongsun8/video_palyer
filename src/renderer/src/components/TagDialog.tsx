import { useEffect, useState } from 'react'
import type { FilterCatalog } from '@shared/types'
import { activeFilterTab, addTagToFilter } from '@shared/filters'
import { useT } from '../lib/i18n'

interface Props {
  name: string
  catalog: FilterCatalog
  selectedIds: string[]
  onToggle: (tagId: string) => void
  onCatalogChange: (next: FilterCatalog) => void
  onClose: () => void
}

/** 영상에 태그를 붙이는 창. 미리 만든 필터/태그를 체크하는 즉시 저장된다 */
export function TagDialog({ name, catalog, selectedIds, onToggle, onCatalogChange, onClose }: Props) {
  const t = useT()
  const filters = activeFilterTab(catalog).filters
  const [addingFilterId, setAddingFilterId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Enter') return
      // 태그 이름을 입력하는 중이면 Enter는 추가에 쓰고 창은 닫지 않는다
      if ((e.target as HTMLElement | null)?.closest('.tag-add-input')) return
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const addAndCheck = (filterId: string): void => {
    const added = addTagToFilter(catalog, filterId, draft)
    setDraft('')
    if (!added) return
    onCatalogChange(added.catalog)
    if (!selectedIds.includes(added.tagId)) onToggle(added.tagId)
    setAddingFilterId(null)
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal tag-dialog" role="dialog" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{t('addTagTitle')}</h2>
        </div>
        <p className="tag-dialog-name">{name}</p>
        {filters.length === 0 ? (
          <p className="muted">{t('tagDialogEmpty')}</p>
        ) : (
          <div className="tag-dialog-groups">
            {filters.map((f) => (
              <div key={f.id} className="tag-dialog-group" data-filter={f.name}>
                <div className="tag-dialog-filter">{f.name}</div>
                <div className="tag-dialog-tags">
                  {f.tags.map((tag) => (
                    <label key={tag.id} className="tag-check">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(tag.id)}
                        onChange={() => onToggle(tag.id)}
                      />
                      <span>{tag.name}</span>
                    </label>
                  ))}
                  {addingFilterId === f.id ? (
                    <input
                      className="tag-add-input"
                      value={draft}
                      placeholder={t('tagAddPlaceholder')}
                      autoFocus
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          e.stopPropagation()
                          addAndCheck(f.id)
                        }
                        if (e.key === 'Escape') {
                          e.stopPropagation()
                          setAddingFilterId(null)
                          setDraft('')
                        }
                      }}
                    />
                  ) : (
                    <button
                      className="tag-add-btn"
                      title={t('addTag')}
                      onClick={() => {
                        setAddingFilterId(f.id)
                        setDraft('')
                      }}
                    >
                      +
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="dialog-actions">
          <button className="text-btn primary" onClick={onClose} autoFocus>
            {t('close')} <kbd>Enter</kbd>
          </button>
        </div>
      </div>
    </div>
  )
}

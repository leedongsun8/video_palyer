import { useEffect } from 'react'
import type { FilterCatalog } from '@shared/types'
import { useT } from '../lib/i18n'

interface Props {
  name: string
  catalog: FilterCatalog
  selectedIds: string[]
  onToggle: (tagId: string) => void
  onClose: () => void
}

/** 영상에 태그를 붙이는 창. 미리 만든 필터/태그를 체크하는 즉시 저장된다 */
export function TagDialog({ name, catalog, selectedIds, onToggle, onClose }: Props) {
  const t = useT()

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const usable = catalog.filters.filter((f) => f.tags.length > 0)

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal tag-dialog" role="dialog" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{t('addTagTitle')}</h2>
        </div>
        <p className="tag-dialog-name">{name}</p>
        {usable.length === 0 ? (
          <p className="muted">{t('tagDialogEmpty')}</p>
        ) : (
          <div className="tag-dialog-groups">
            {usable.map((f) => (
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
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="dialog-actions">
          <button className="text-btn primary" onClick={onClose} autoFocus>
            {t('close')} <kbd>Esc</kbd>
          </button>
        </div>
      </div>
    </div>
  )
}

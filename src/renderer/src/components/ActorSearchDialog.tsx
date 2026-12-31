import { useEffect } from 'react'
import { productCodeFromName } from '@shared/productCode'
import { useT } from '../lib/i18n'

interface Props {
  name: string
  onClose: () => void
}

/** 배우 검색 확인 창. 지금은 파일명에서 찾은 품번만 보여 준다 */
export function ActorSearchDialog({ name, onClose }: Props) {
  const t = useT()
  const code = productCodeFromName(name)

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' && e.key !== 'Enter') return
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal actor-search-dialog" role="dialog" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{t('actorSearch')}</h2>
        </div>
        <p className="actor-search-hint">{t('actorSearchHint')}</p>
        <p className="actor-search-code">{code ? t('actorSearchCode', { code }) : t('actorSearchNoCode')}</p>
        <div className="dialog-actions">
          <button className="text-btn primary" onClick={onClose} autoFocus>
            {t('close')} <kbd>Enter</kbd>
          </button>
        </div>
      </div>
    </div>
  )
}

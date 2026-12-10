import { useT } from '../lib/i18n'

interface Props {
  name: string
  subtitleCount: number
  onConfirm: () => void
  onCancel: () => void
}

/** 파일을 휴지통으로 보내기 전 확인. Enter는 확인, Esc는 취소(App의 키 처리에서) */
export function DeleteDialog({ name, subtitleCount, onConfirm, onCancel }: Props) {
  const t = useT()
  return (
    <div className="modal-backdrop" onMouseDown={onCancel}>
      <div className="modal delete-dialog" role="alertdialog" onMouseDown={(e) => e.stopPropagation()}>
        <h2>{t('deleteTitle')}</h2>
        <p className="delete-name">{name}</p>
        {subtitleCount > 0 && <p className="delete-note">{t('deleteWithSubs', { count: subtitleCount })}</p>}
        <div className="dialog-actions">
          <button className="text-btn" onClick={onCancel}>
            {t('cancel')} <kbd>Esc</kbd>
          </button>
          <button className="danger-btn" onClick={onConfirm} autoFocus>
            {t('deleteConfirm')} <kbd>Enter</kbd>
          </button>
        </div>
      </div>
    </div>
  )
}

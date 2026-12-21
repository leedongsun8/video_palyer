import { useEffect, useState } from 'react'
import { useT } from '../lib/i18n'

interface Props {
  video: string | null
  hotkey: string | null
  onChange: (patch: { deckVideo?: string | null; deckKey?: string | null }) => void
  onClose: () => void
}

/** KeyboardEvent.code를 사람이 읽는 이름으로 */
export function keyLabel(code: string | null): string {
  if (!code) return ''
  return code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ')
}

/** 밑장빼기 동영상 설정 팝업 */
export function DeckDialog({ video, hotkey, onChange, onClose }: Props) {
  const t = useT()
  const [capturing, setCapturing] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (capturing) {
        e.preventDefault()
        e.stopPropagation()
        if (e.key === 'Escape') setCapturing(false)
        else {
          onChange({ deckKey: e.code })
          setCapturing(false)
        }
        return
      }
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [capturing, onChange, onClose])

  const choose = async (): Promise<void> => {
    const files = await window.api.openFilesDialog()
    if (files[0]) onChange({ deckVideo: files[0] })
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" role="dialog" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{t('deckTitle')}</h2>
        </div>
        <p className="muted">{t('deckHint')}</p>
        <p className="deck-path">{video ?? t('deckNone')}</p>
        <div className="dialog-actions" style={{ justifyContent: 'flex-start' }}>
          <button className="text-btn primary" onClick={() => void choose()}>
            {t('deckChoose')}
          </button>
          {video && (
            <button className="text-btn" onClick={() => onChange({ deckVideo: null })}>
              {t('deckClear')}
            </button>
          )}
        </div>
        <p className="muted">{t('deckDefaultKeys')}</p>
        <div className="menu-row">
          <span>{t('deckExtraKey')}</span>
          <span>
            <button className="text-btn" onClick={() => setCapturing(true)}>
              {capturing ? t('deckPressKey') : hotkey ? keyLabel(hotkey) : t('deckNoKey')}
            </button>
            {hotkey && (
              <button className="text-btn" onClick={() => onChange({ deckKey: null })}>
                {t('deckUnsetKey')}
              </button>
            )}
          </span>
        </div>
        <div className="dialog-actions">
          <button className="text-btn primary" onClick={onClose} autoFocus>
            {t('close')}
          </button>
        </div>
      </div>
    </div>
  )
}

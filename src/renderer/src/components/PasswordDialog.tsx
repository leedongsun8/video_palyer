import { useState, type FormEvent } from 'react'
import { useT } from '../lib/i18n'

export type PasswordMode = 'set' | 'change' | 'clear'

const MIN_LENGTH = 4

interface Props {
  mode: PasswordMode
  onClose: () => void
  onDone: (mode: PasswordMode) => void
}

/** 비밀번호 설정 / 변경 / 해제 */
export function PasswordDialog({ mode, onClose, onDone }: Props) {
  const t = useT()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const needsCurrent = mode !== 'set'
  const needsNew = mode !== 'clear'
  const title = mode === 'set' ? t('passwordSet') : mode === 'change' ? t('passwordChange') : t('passwordClear')

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    if (busy) return
    if (needsNew) {
      if (next.length < MIN_LENGTH) return setError(t('passwordShort', { min: MIN_LENGTH }))
      if (next !== confirm) return setError(t('passwordMismatch'))
    }
    setBusy(true)
    const result =
      mode === 'clear'
        ? await window.api.clearPassword(current)
        : await window.api.setPassword(next, needsCurrent ? current : undefined)
    setBusy(false)
    if (result.ok) return onDone(mode)
    setError(result.reason === 'wrong' ? t('lockWrong') : t('passwordShort', { min: MIN_LENGTH }))
  }

  const field = (label: string, value: string, set: (v: string) => void, autoFocus = false) => (
    <label className="password-field">
      <span>{label}</span>
      <input
        type="password"
        value={value}
        autoFocus={autoFocus}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => {
          set(e.target.value)
          setError('')
        }}
      />
    </label>
  )

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form
        className="modal password-dialog"
        role="dialog"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => void submit(e)}
      >
        <div className="modal-header">
          <h2>{title}</h2>
        </div>
        <p className="muted">{mode === 'clear' ? t('passwordClearHint') : t('passwordSetHint')}</p>
        {needsCurrent && field(t('passwordCurrent'), current, setCurrent, true)}
        {needsNew && field(t('passwordNew'), next, setNext, !needsCurrent)}
        {needsNew && field(t('passwordConfirm'), confirm, setConfirm)}
        <div className="password-error" role="alert">
          {error}
        </div>
        <div className="dialog-actions">
          <button type="button" className="text-btn" onClick={onClose}>
            {t('cancel')}
          </button>
          <button type="submit" className="text-btn primary" disabled={busy}>
            {t('ok')}
          </button>
        </div>
      </form>
    </div>
  )
}

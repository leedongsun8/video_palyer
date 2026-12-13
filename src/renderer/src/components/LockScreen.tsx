import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useT } from '../lib/i18n'

interface Props {
  onUnlocked: () => void
}

/** 비밀번호를 맞추기 전에는 이 화면만 보인다. 뒤의 재생목록/영상은 가린다 */
export function LockScreen({ onUnlocked }: Props) {
  const t = useT()
  const [password, setPassword] = useState('')
  const [wrong, setWrong] = useState(false)
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
    // 최소화했다 돌아오면 입력창에 바로 쓸 수 있게
    const onFocus = (): void => inputRef.current?.focus()
    window.addEventListener('focus', onFocus)
    // 앱 본체가 아직 없을 때(처음 실행)의 ESC. 본체가 있으면 거기서 먼저 처리한다
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        void window.api.minimizeWindow()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    if (busy || !password) return
    setBusy(true)
    const ok = await window.api.unlock(password)
    setBusy(false)
    if (ok) {
      setPassword('')
      setWrong(false)
      onUnlocked()
    } else {
      setWrong(true)
      setPassword('')
      inputRef.current?.focus()
    }
  }

  return (
    <div className="lock-screen" role="dialog" aria-label={t('lockTitle')}>
      <form className="lock-box" onSubmit={(e) => void submit(e)}>
        <div className="lock-title">{t('appName')}</div>
        <input
          ref={inputRef}
          type="password"
          className="lock-input"
          placeholder={t('lockPlaceholder')}
          value={password}
          onChange={(e) => {
            setPassword(e.target.value)
            setWrong(false)
          }}
          autoComplete="off"
          spellCheck={false}
        />
        <button type="submit" className="text-btn primary lock-submit" disabled={busy || !password}>
          {t('lockUnlock')}
        </button>
        <div className="lock-error" role="alert">
          {wrong ? t('lockWrong') : ''}
        </div>
      </form>
    </div>
  )
}

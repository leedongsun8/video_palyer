import { useEffect, useState } from 'react'
import { useT } from '../lib/i18n'

/** 투명한 Windows 창에서는 기본 창 버튼이 전체화면에서도 남아서 직접 그린다 */
export function WindowButtons() {
  const t = useT()
  const [fullscreen, setFullscreen] = useState(false)
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    void window.api.isFullscreen().then(setFullscreen)
    void window.api.isMaximized().then(setMaximized)
    const offFs = window.api.onFullscreenChange(setFullscreen)
    const offMax = window.api.onMaximizedChange(setMaximized)
    return () => {
      offFs()
      offMax()
    }
  }, [])

  if (fullscreen) return null
  return (
    <div className="window-buttons" onMouseDown={(e) => e.preventDefault()}>
      <button title={t('windowMinimize')} aria-label={t('windowMinimize')} onClick={() => window.api.windowAction('minimize')}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M0 5.5h10" />
        </svg>
      </button>
      <button
        title={maximized ? t('windowRestore') : t('windowMaximize')}
        aria-label={maximized ? t('windowRestore') : t('windowMaximize')}
        onClick={() => window.api.windowAction('maximize')}
      >
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          {maximized ? <path d="M.5 2.5h7v7h-7zM2.5 2.5v-2h7v7h-2" /> : <path d="M.5.5h9v9h-9z" />}
        </svg>
      </button>
      <button className="window-close" title={t('close')} aria-label={t('close')} onClick={() => window.api.windowAction('close')}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M0 0l10 10M10 0L0 10" />
        </svg>
      </button>
    </div>
  )
}

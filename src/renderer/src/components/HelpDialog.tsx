import { useT, type TKey } from '../lib/i18n'
import { CloseIcon } from './Icons'

const SHORTCUTS: [string, TKey][] = [
  ['Space / K', 'kPlayPause'],
  ['← / →', 'kSeek'],
  ['Ctrl + ← / →', 'kSeekLong'],
  ['↑ / ↓', 'kVolume'],
  ['M', 'kMute'],
  ['F / Enter', 'kFullscreen'],
  ['Esc', 'kExitFullscreen'],
  ['[ / ]', 'kSpeed'],
  ['Backspace', 'kSpeedReset'],
  ['PageUp / PageDown', 'kPrevNext'],
  [', / .', 'kSubSync'],
  ['S', 'kSubToggle'],
  ['L', 'kPlaylist'],
  ['Ctrl + O', 'kOpen'],
  ['F1', 'kHelp']
]

export function HelpDialog({ onClose }: { onClose: () => void }) {
  const t = useT()
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <header className="modal-header">
          <h2>{t('shortcuts')}</h2>
          <button className="icon-btn small" onClick={onClose} title={t('close')}>
            <CloseIcon />
          </button>
        </header>
        <table className="shortcut-table">
          <tbody>
            {SHORTCUTS.map(([keys, label]) => (
              <tr key={label}>
                <td>
                  <kbd>{keys}</kbd>
                </td>
                <td>{t(label)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

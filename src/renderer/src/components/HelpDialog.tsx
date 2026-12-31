import { useT, type TKey } from '../lib/i18n'
import { CloseIcon } from './Icons'

const SHORTCUTS: [string, TKey][] = [
  ['Space / K', 'kPlayPause'],
  ['← / →', 'kSeek'],
  ['Shift + ← / →', 'kSeekLong'],
  ['Ctrl + ← / →', 'kSeekMinute'],
  ['Alt + ← / →', 'kSeekFrame'],
  ['↑ / ↓', 'kVolume'],
  ['M', 'kMute'],
  ['F / Enter', 'kFullscreen'],
  ['Esc', 'kMinimize'],
  ['Esc Esc', 'kDeck'],
  ['[ / ]', 'kSpeed'],
  ['Backspace', 'kSpeedReset'],
  ['PageUp / PageDown', 'kPrevNext'],
  [', / .', 'kSubSync'],
  ['S', 'kSubToggle'],
  ['L', 'kPlaylist'],
  ['+ / -', 'kZoom'],
  ['0', 'kZoomReset'],
  ['Numpad 0–9', 'kNumpadSeek'],
  ['B', 'kAddBookmark'],
  ['Delete', 'kDelete'],
  ['Ctrl + O', 'kOpen'],
  ['F1', 'kHelp']
]

const MOUSE: [TKey, TKey][] = [
  ['mDoubleClick', 'kPlayPause'],
  ['mWheel', 'kVolume'],
  ['mCtrlWheel', 'kZoom'],
  ['mMiddleClick', 'kZoomReset'],
  ['mLeftRight', 'mDeck'],
  ['mDrag', 'kMoveWindow'],
  ['mDragZoomed', 'kPanZoomed']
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
            {MOUSE.map(([action, label]) => (
              <tr key={action}>
                <td>
                  <kbd>{t(action)}</kbd>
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

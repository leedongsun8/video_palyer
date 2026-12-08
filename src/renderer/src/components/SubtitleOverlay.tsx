import { useEffect, useState } from 'react'
import { activeCues, type Cue } from '../lib/subtitles'

interface Props {
  cues: Cue[] | null
  delay: number
  visible: boolean
  fontSize: number
  raised: boolean
  getTime: () => number
}

/** timeupdate(약 4번/초)보다 촘촘하게 맞추려고 requestAnimationFrame으로 갱신한다 */
export function SubtitleOverlay({ cues, delay, visible, fontSize, raised, getTime }: Props) {
  const [text, setText] = useState('')

  useEffect(() => {
    if (!cues || !visible) {
      setText('')
      return
    }
    let raf = 0
    let last = ''
    const tick = (): void => {
      const now = activeCues(cues, getTime() - delay)
        .map((c) => c.text)
        .join('\n')
      if (now !== last) {
        last = now
        setText(now)
      }
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [cues, delay, visible, getTime])

  if (!text) return null
  return (
    <div className={`subtitle-overlay${raised ? ' raised' : ''}`}>
      <div className="subtitle-text" style={{ fontSize: `${fontSize}px` }}>
        {text}
      </div>
    </div>
  )
}

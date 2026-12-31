import { useLayoutEffect, useRef } from 'react'

/** 조작 줄의 총 영상 길이 바로 옆에 안내를 붙인다. 조작 줄이 숨어도 그 자리는 그대로다 */
export function Osd({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const place = (): void => {
      const stage = el.closest('.stage')
      const time = stage?.querySelector('.time')
      if (!(stage instanceof HTMLElement) || !(time instanceof HTMLElement)) return
      const stageBox = stage.getBoundingClientRect()
      const timeBox = time.getBoundingClientRect()
      const width = el.offsetWidth
      const height = el.offsetHeight
      let left = timeBox.right - stageBox.left + 8
      let top = timeBox.top - stageBox.top + (timeBox.height - height) / 2
      left = Math.min(left, stageBox.width - width - 8)
      left = Math.max(8, left)
      top = Math.max(8, Math.min(top, stageBox.height - height - 8))
      el.style.left = `${Math.round(left)}px`
      el.style.top = `${Math.round(top)}px`
    }
    place()
    const stage = el.closest('.stage')
    const ro = new ResizeObserver(place)
    if (stage) ro.observe(stage)
    const time = stage?.querySelector('.time')
    if (time) ro.observe(time)
    const controls = stage?.querySelector('.controls')
    if (controls) ro.observe(controls)
    window.addEventListener('resize', place)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', place)
    }
  }, [text])

  return (
    <div ref={ref} className="osd">
      {text}
    </div>
  )
}

import { useEffect, useRef, type CSSProperties, type RefObject } from 'react'

interface Props {
  videoRef: RefObject<HTMLVideoElement | null>
  style?: CSSProperties
}

/** 스트림을 다시 열기 직전에 이전 장면을 덮으라고 알린다 */
export const HOLD_FRAME_EVENT = 'sage-hold-frame'

/**
 * 탐색하는 동안 영상 요소가 이전 화면을 버리고 검은 배경을 드러내는 것을 가린다.
 * 재생 중에는 지금 장면을 계속 캔버스에 복사해 두고, 탐색이 시작되면 곧바로 그 캔버스를 영상 위에 덮는다.
 * 스트림을 다시 열어 영상이 비워져도 새 장면이 그려질 때까지 이전 장면을 유지한다.
 * React 상태를 거치지 않고 영상 이벤트에서 바로 처리해서, 첫 검은 화면보다 먼저 덮는다.
 */
export function SeekFreeze({ videoRef, style }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const v = videoRef.current
    const canvas = canvasRef.current
    if (!v || !canvas) return
    const ctx = canvas.getContext('2d')
    let hasFrame = false
    let handle = 0
    let raf = 0
    let hideTimer = 0

    const capture = (): void => {
      if (v.seeking || v.readyState < 2 || !v.videoWidth) return
      if (canvas.width !== v.videoWidth || canvas.height !== v.videoHeight) {
        canvas.width = v.videoWidth
        canvas.height = v.videoHeight
      }
      ctx?.drawImage(v, 0, 0)
      hasFrame = true
    }
    let stopped = false
    let scheduled = false
    const loop = (): void => {
      scheduled = false
      if (stopped) return
      capture()
      schedule()
    }
    // loadeddata마다 다시 걸면 복사 루프가 겹쳐, 재생 중 화면 전체가 버벅인다
    const schedule = (): void => {
      if (stopped || scheduled) return
      scheduled = true
      if ('requestVideoFrameCallback' in v) handle = v.requestVideoFrameCallback(loop)
      else raf = requestAnimationFrame(loop)
    }

    const show = (): void => {
      window.clearTimeout(hideTimer)
      if (hasFrame) canvas.classList.add('on')
    }
    const hide = (): void => {
      window.clearTimeout(hideTimer)
      canvas.classList.remove('on')
    }
    // 새 장면이 실제로 그려진 다음 치운다. 콜백이 늦으면 안전장치로 잠시 뒤 치운다
    const hideAfterFrame = (): void => {
      if (v.seeking) return
      if ('requestVideoFrameCallback' in v) {
        v.requestVideoFrameCallback(() => hide())
        hideTimer = window.setTimeout(hide, 250)
      } else {
        raf = requestAnimationFrame(() => requestAnimationFrame(hide))
      }
    }
    const onEmptied = (): void => {
      // src를 지운 뒤에만 덮개를 치운다. 탐색으로 스트림을 다시 열 때는 이전 장면을 유지한다
      if (!v.getAttribute('src')) {
        hasFrame = false
        hide()
        return
      }
      show()
    }
    const onReady = (): void => {
      schedule()
      hideAfterFrame()
    }

    schedule()
    v.addEventListener('seeking', show)
    v.addEventListener('seeked', hideAfterFrame)
    v.addEventListener(HOLD_FRAME_EVENT, show)
    v.addEventListener('emptied', onEmptied)
    v.addEventListener('loadeddata', onReady)
    return () => {
      stopped = true
      window.clearTimeout(hideTimer)
      if (handle && 'cancelVideoFrameCallback' in v) v.cancelVideoFrameCallback(handle)
      if (raf) cancelAnimationFrame(raf)
      v.removeEventListener('seeking', show)
      v.removeEventListener('seeked', hideAfterFrame)
      v.removeEventListener(HOLD_FRAME_EVENT, show)
      v.removeEventListener('emptied', onEmptied)
      v.removeEventListener('loadeddata', onReady)
    }
  }, [videoRef])

  return <canvas ref={canvasRef} className="video seek-freeze" style={style} />
}

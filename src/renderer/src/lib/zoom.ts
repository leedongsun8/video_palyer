/** 영상 확대 상태. 영상 요소에 translate(x, y) scale(scale)를 (왼쪽 위 기준으로) 적용한다 */
export interface ZoomState {
  scale: number
  x: number
  y: number
}

export interface Size {
  width: number
  height: number
}

export const ZOOM_MIN = 1
export const ZOOM_MAX = 5
export const NO_ZOOM: ZoomState = { scale: 1, x: 0, y: 0 }

/** object-fit: contain 으로 화면 안에 그려진 영상의 위치와 크기 */
export function contentRect(stage: Size, video: Size): { x: number; y: number; width: number; height: number } {
  if (video.width <= 0 || video.height <= 0) return { x: 0, y: 0, ...stage }
  const fit = Math.min(stage.width / video.width, stage.height / video.height)
  const width = video.width * fit
  const height = video.height * fit
  return { x: (stage.width - width) / 2, y: (stage.height - height) / 2, width, height }
}

function clampAxis(offset: number, scale: number, start: number, length: number, view: number): number {
  const size = length * scale
  // 확대한 영상이 화면보다 작으면 가운데에 둔다
  if (size <= view) return (view - size) / 2 - start * scale
  // 크면 영상 바깥(검은 여백)이 화면에 드러나지 않게 막는다
  const max = -start * scale
  const min = view - (start + length) * scale
  return Math.min(max, Math.max(min, offset))
}

/** 확대 배율과 이동 범위를 허용 범위 안으로 맞춘다 */
export function clampZoom(z: ZoomState, stage: Size, video: Size): ZoomState {
  const scale = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z.scale))
  if (scale <= ZOOM_MIN + 0.001) return NO_ZOOM
  const c = contentRect(stage, video)
  return {
    scale,
    x: clampAxis(z.x, scale, c.x, c.width, stage.width),
    y: clampAxis(z.y, scale, c.y, c.height, stage.height)
  }
}

/** 화면의 (px, py) 지점이 그 자리에 머물도록 factor배 확대/축소한다 */
export function zoomAt(z: ZoomState, factor: number, px: number, py: number, stage: Size, video: Size): ZoomState {
  const scale = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z.scale * factor))
  const ratio = scale / z.scale
  return clampZoom({ scale, x: px - (px - z.x) * ratio, y: py - (py - z.y) * ratio }, stage, video)
}

export function panBy(z: ZoomState, dx: number, dy: number, stage: Size, video: Size): ZoomState {
  return clampZoom({ ...z, x: z.x + dx, y: z.y + dy }, stage, video)
}

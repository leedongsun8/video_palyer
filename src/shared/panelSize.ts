export type PanelKey = 'filter' | 'playlist' | 'bookmarks'

export const PANEL_LIMITS: Record<PanelKey, { min: number; max: number; default: number }> = {
  filter: { min: 160, max: 520, default: 240 },
  playlist: { min: 240, max: 640, default: 280 },
  bookmarks: { min: 60, max: 480, default: 120 }
}

/** 재생 화면이 이보다 좁아지거나 낮아지지 않게 한다 */
export const MIN_STAGE_WIDTH = 320
export const MIN_STAGE_HEIGHT = 180

/**
 * 패널 크기를 허용 범위로 맞춘다.
 * available: 이 패널이 쓸 수 있는 최대 크기(창 크기에서 재생 화면 최소 크기와 다른 패널을 뺀 값)
 */
export function clampPanelSize(key: PanelKey, value: number, available = Infinity): number {
  const { min, max } = PANEL_LIMITS[key]
  if (!Number.isFinite(value)) return PANEL_LIMITS[key].default
  const upper = Math.max(min, Math.min(max, available))
  return Math.round(Math.min(upper, Math.max(min, value)))
}

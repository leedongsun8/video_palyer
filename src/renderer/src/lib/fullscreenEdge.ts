/** 전체화면에서 가장자리 팝업을 여는 클릭 영역(px) */
export const FULLSCREEN_EDGE_PX = 16

export type FullscreenEdgePanel = 'filter' | 'playlist' | 'bookmarks'

/** 왼쪽은 필터, 오른쪽은 재생목록, 아래는 책갈피. 모서리는 좌우를 먼저 본다 */
export function fullscreenEdgePanel(
  x: number,
  y: number,
  width: number,
  height: number,
  edge = FULLSCREEN_EDGE_PX
): FullscreenEdgePanel | null {
  if (x <= edge) return 'filter'
  if (x >= width - edge) return 'playlist'
  if (y >= height - edge) return 'bookmarks'
  return null
}

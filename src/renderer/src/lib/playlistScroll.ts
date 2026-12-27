/** 재생목록에서 한 줄을 목록 가운데에 두려면 필요한 scrollTop. 목록 처음·끝에서는 가능한 만큼만 민다 */
export function playlistCenterScrollTop(
  clientHeight: number,
  itemOffsetTop: number,
  itemHeight: number,
  scrollHeight: number
): number {
  const target = itemOffsetTop + itemHeight / 2 - clientHeight / 2
  const max = Math.max(0, scrollHeight - clientHeight)
  return Math.min(max, Math.max(0, target))
}

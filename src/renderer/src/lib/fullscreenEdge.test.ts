import { describe, expect, it } from 'vitest'
import { fullscreenEdgePanel } from './fullscreenEdge'

describe('전체화면 가장자리 클릭', () => {
  it('왼쪽·오른쪽·아래 16px 안이면 해당 창', () => {
    expect(fullscreenEdgePanel(8, 200, 1000, 600)).toBe('filter')
    expect(fullscreenEdgePanel(992, 200, 1000, 600)).toBe('playlist')
    expect(fullscreenEdgePanel(400, 590, 1000, 600)).toBe('bookmarks')
  })

  it('가운데는 가장자리가 아님', () => {
    expect(fullscreenEdgePanel(400, 200, 1000, 600)).toBeNull()
  })

  it('왼쪽 아래 모서리는 필터', () => {
    expect(fullscreenEdgePanel(4, 596, 1000, 600)).toBe('filter')
  })
})

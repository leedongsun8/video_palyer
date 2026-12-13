import { describe, expect, it } from 'vitest'
import { clampPanelSize } from './panelSize'

describe('clampPanelSize', () => {
  it('범위 안이면 그대로', () => {
    expect(clampPanelSize('filter', 300)).toBe(300)
  })
  it('최소/최대로 맞춘다', () => {
    expect(clampPanelSize('filter', 10)).toBe(160)
    expect(clampPanelSize('playlist', 5000)).toBe(640)
    expect(clampPanelSize('bookmarks', 0)).toBe(60)
  })
  it('쓸 수 있는 공간이 작으면 그만큼만, 최소보다는 작아지지 않음', () => {
    expect(clampPanelSize('filter', 500, 300)).toBe(300)
    expect(clampPanelSize('filter', 500, 100)).toBe(160)
  })
  it('숫자가 아니면 기본값', () => {
    expect(clampPanelSize('playlist', NaN)).toBe(280)
  })
})

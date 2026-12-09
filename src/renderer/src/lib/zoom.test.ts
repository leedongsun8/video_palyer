import { describe, expect, it } from 'vitest'
import { NO_ZOOM, ZOOM_MAX, clampZoom, contentRect, panBy, zoomAt } from './zoom'

const stage = { width: 1000, height: 500 }
// 4:3 영상 → 화면에 666.7x500으로 그려지고 좌우에 검은 여백
const video = { width: 640, height: 480 }

describe('contentRect', () => {
  it('fits the video inside the stage', () => {
    const c = contentRect(stage, video)
    expect(c.height).toBeCloseTo(500, 5)
    expect(c.width).toBeCloseTo(666.67, 1)
    expect(c.x).toBeCloseTo(166.67, 1)
    expect(c.y).toBeCloseTo(0, 5)
  })
})

describe('zoomAt', () => {
  it('keeps the point under the cursor in place', () => {
    const z = zoomAt(NO_ZOOM, 2, 500, 250, stage, video)
    expect(z.scale).toBe(2)
    // 화면 (500, 250) 아래의 영상 지점은 확대 후에도 (500, 250)
    expect(500 - z.x).toBeCloseTo(500 * 2, 5)
    expect(250 - z.y).toBeCloseTo(250 * 2, 5)
  })

  it('never goes below 100% or above the maximum', () => {
    expect(zoomAt(NO_ZOOM, 0.5, 100, 100, stage, video)).toEqual(NO_ZOOM)
    expect(zoomAt(NO_ZOOM, 100, 100, 100, stage, video).scale).toBe(ZOOM_MAX)
  })

  it('returns to no zoom when zoomed back out', () => {
    const z = zoomAt(NO_ZOOM, 2, 800, 100, stage, video)
    expect(zoomAt(z, 0.5, 300, 400, stage, video)).toEqual(NO_ZOOM)
  })
})

describe('clampZoom / panBy', () => {
  it('does not reveal area outside the video when it covers the stage', () => {
    const z = zoomAt(NO_ZOOM, 3, 500, 250, stage, video)
    const c = contentRect(stage, video)
    const far = panBy(z, 10000, 10000, stage, video)
    // 영상 왼쪽/위 끝이 화면 왼쪽/위 끝에 딱 맞는다
    expect(far.x + c.x * far.scale).toBeCloseTo(0, 5)
    expect(far.y + c.y * far.scale).toBeCloseTo(0, 5)
    const near = panBy(z, -10000, -10000, stage, video)
    expect(near.x + (c.x + c.width) * near.scale).toBeCloseTo(stage.width, 5)
    expect(near.y + (c.y + c.height) * near.scale).toBeCloseTo(stage.height, 5)
  })

  it('centers an axis while the zoomed video is still narrower than the stage', () => {
    // 1.2배: 영상 폭 800 < 화면 1000 → 가로는 가운데 고정, 세로만 움직일 수 있다
    const z = clampZoom({ scale: 1.2, x: 300, y: -50 }, stage, video)
    const c = contentRect(stage, video)
    expect(z.x + c.x * 1.2 + (c.width * 1.2) / 2).toBeCloseTo(stage.width / 2, 5)
    expect(z.y).toBe(-50)
  })
})

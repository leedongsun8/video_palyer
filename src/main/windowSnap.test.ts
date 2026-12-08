import { describe, expect, it } from 'vitest'
import { grabOffset, snapTarget, type DisplayArea } from './windowSnap'

const main: DisplayArea = {
  bounds: { x: 0, y: 0, width: 1920, height: 1080 },
  workArea: { x: 0, y: 0, width: 1920, height: 1040 }
}
const right: DisplayArea = {
  bounds: { x: 1920, y: 0, width: 1280, height: 1024 },
  workArea: { x: 1920, y: 0, width: 1280, height: 984 }
}

describe('snapTarget', () => {
  it('maximizes at the top edge', () => {
    expect(snapTarget({ x: 900, y: 0 }, [main])).toEqual({ kind: 'maximize' })
    expect(snapTarget({ x: 900, y: 5 }, [main])).toEqual({ kind: 'maximize' })
    expect(snapTarget({ x: 900, y: 6 }, [main])).toBeNull()
  })

  it('snaps to the left and right halves of the work area', () => {
    expect(snapTarget({ x: 0, y: 500 }, [main])).toEqual({
      kind: 'rect',
      rect: { x: 0, y: 0, width: 960, height: 1040 }
    })
    expect(snapTarget({ x: 1919, y: 500 }, [main])).toEqual({
      kind: 'rect',
      rect: { x: 960, y: 0, width: 960, height: 1040 }
    })
  })

  it('does nothing in the middle of the screen', () => {
    expect(snapTarget({ x: 900, y: 500 }, [main])).toBeNull()
  })

  it('ignores the edge shared with another monitor', () => {
    expect(snapTarget({ x: 1919, y: 500 }, [main, right])).toBeNull()
    expect(snapTarget({ x: 1920, y: 500 }, [main, right])).toBeNull()
    expect(snapTarget({ x: 3199, y: 500 }, [main, right])).toEqual({
      kind: 'rect',
      rect: { x: 2560, y: 0, width: 640, height: 984 }
    })
  })
})

describe('grabOffset', () => {
  it('keeps the cursor at the same relative spot of the smaller window', () => {
    const from = { x: 0, y: 0, width: 1920, height: 1080 }
    expect(grabOffset({ x: 960, y: 540 }, from, { width: 1280, height: 720 })).toEqual({ x: 640, y: 360 })
    expect(grabOffset({ x: 0, y: 1080 }, from, { width: 800, height: 600 })).toEqual({ x: 0, y: 600 })
  })
})

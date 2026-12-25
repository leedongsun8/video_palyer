import { describe, expect, it } from 'vitest'
import { parseFmp4Mime } from './fmp4Codec'

function box(type: string, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + payload.length)
  const size = out.length
  out[0] = (size >>> 24) & 0xff
  out[1] = (size >>> 16) & 0xff
  out[2] = (size >>> 8) & 0xff
  out[3] = size & 0xff
  out[4] = type.charCodeAt(0)
  out[5] = type.charCodeAt(1)
  out[6] = type.charCodeAt(2)
  out[7] = type.charCodeAt(3)
  out.set(payload, 8)
  return out
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

describe('parseFmp4Mime', () => {
  it('moov가 덜 오면 incomplete', () => {
    const ftyp = box('ftyp', new Uint8Array([0, 0, 0, 0]))
    expect(parseFmp4Mime(ftyp).status).toBe('incomplete')
  })

  it('avcC와 mp4a로 H.264/AAC 문자열을 만든다', () => {
    const avcC = box('avcC', new Uint8Array([1, 0x64, 0x00, 0x1e]))
    const mp4a = box('mp4a', new Uint8Array(8))
    const moov = box('moov', concat(avcC, mp4a))
    const file = concat(box('ftyp', new Uint8Array(4)), moov)
    expect(parseFmp4Mime(file)).toEqual({
      status: 'ready',
      mime: 'video/mp4; codecs="avc1.64001e, mp4a.40.2"'
    })
  })
})

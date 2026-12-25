/** fragmented MP4 초기 구간에서 MSE가 요구하는 codecs 문자열을 만든다. */

export type Fmp4Mime =
  | { status: 'ready'; mime: string }
  | { status: 'incomplete' }
  | { status: 'unsupported' }

interface Box {
  type: string
  start: number
  header: number
  size: number
}

function readBox(buf: Uint8Array, offset: number, end: number): Box | null {
  if (offset + 8 > end) return null
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  let size = view.getUint32(offset)
  const type = String.fromCharCode(buf[offset + 4], buf[offset + 5], buf[offset + 6], buf[offset + 7])
  let header = 8
  if (size === 1) {
    if (offset + 16 > end) return null
    const high = view.getUint32(offset + 8)
    const low = view.getUint32(offset + 12)
    size = high * 2 ** 32 + low
    header = 16
  } else if (size === 0) {
    size = end - offset
  }
  if (size < header) return null
  return { type, start: offset, header, size }
}

/** stsd 샘플 항목 머리 때문에 상자 걷기가 어긋날 수 있어, moov 안에서 형식 상자를 직접 찾는다 */
function findBox(buf: Uint8Array, type: string, start = 0, end = buf.length): Box | null {
  for (let offset = start; offset + 8 <= end; offset++) {
    if (
      buf[offset + 4] !== type.charCodeAt(0) ||
      buf[offset + 5] !== type.charCodeAt(1) ||
      buf[offset + 6] !== type.charCodeAt(2) ||
      buf[offset + 7] !== type.charCodeAt(3)
    ) {
      continue
    }
    const box = readBox(buf, offset, end)
    if (box && box.type === type && box.start + box.size <= end) return box
  }
  return null
}

function hex2(n: number): string {
  return n.toString(16).padStart(2, '0')
}

function avcCodec(buf: Uint8Array, box: Box): string | null {
  const p = box.start + box.header
  if (p + 4 > buf.length) return null
  return `avc1.${hex2(buf[p + 1])}${hex2(buf[p + 2])}${hex2(buf[p + 3])}`
}

function hevcCodec(buf: Uint8Array, box: Box): string | null {
  const p = box.start + box.header
  if (p + 13 > buf.length) return null
  const profileSpace = buf[p + 1] >> 6
  const tier = (buf[p + 1] >> 5) & 1
  const profileIdc = buf[p + 1] & 0x1f
  let compat = (buf[p + 2] << 24) | (buf[p + 3] << 16) | (buf[p + 4] << 8) | buf[p + 5]
  compat = compat >>> 0
  let reversed = 0
  for (let i = 0; i < 32; i++) {
    reversed = (reversed << 1) | (compat & 1)
    compat >>>= 1
  }
  const space = profileSpace === 0 ? '' : String.fromCharCode(64 + profileSpace)
  const constraints: string[] = []
  for (let i = 0; i < 6; i++) constraints.push(hex2(buf[p + 6 + i]))
  while (constraints.length > 0 && constraints[constraints.length - 1] === '00') constraints.pop()
  const tail = constraints.length ? `.${constraints.join('.')}` : ''
  return `hvc1.${space}${profileIdc}.${(reversed >>> 0).toString(16)}.${tier ? 'H' : 'L'}${buf[p + 12]}${tail}`
}

function av1Codec(buf: Uint8Array, box: Box): string | null {
  const p = box.start + box.header
  if (p + 3 > buf.length) return null
  const profile = buf[p + 1] >> 5
  const level = buf[p + 1] & 0x1f
  const tier = buf[p + 2] & 0x80 ? 'H' : 'M'
  const high = buf[p + 2] & 0x40
  const twelve = buf[p + 2] & 0x20
  const depth = high ? (twelve ? 12 : 10) : 8
  return `av01.${profile}.${String(level).padStart(2, '0')}${tier}.${String(depth).padStart(2, '0')}`
}

function vp9Codec(buf: Uint8Array, box: Box): string | null {
  const p = box.start + box.header
  // vpcC full box: version/flags(4) + profile(1) + level(1) + bitDepth/chroma(1)
  if (p + 7 > buf.length) return null
  const profile = buf[p + 4]
  const level = buf[p + 5]
  const depth = buf[p + 6] >> 4
  return `vp09.${String(profile).padStart(2, '0')}.${String(level).padStart(2, '0')}.${String(depth).padStart(2, '0')}`
}

function aacCodec(): string {
  // 이 앱의 remux/transcode는 소리를 AAC-LC로 맞춘다
  return 'mp4a.40.2'
}

/** moov가 아직 다 안 왔으면 incomplete. codecs를 못 만들면 unsupported. */
export function parseFmp4Mime(buf: Uint8Array): Fmp4Mime {
  const moov = readTopMoov(buf)
  if (moov === 'incomplete') return { status: 'incomplete' }
  if (!moov) return { status: 'unsupported' }

  const from = moov.start
  const to = moov.start + moov.size
  const video =
    boxCodec(buf, 'avcC', avcCodec, from, to) ??
    boxCodec(buf, 'hvcC', hevcCodec, from, to) ??
    boxCodec(buf, 'av1C', av1Codec, from, to) ??
    boxCodec(buf, 'vpcC', vp9Codec, from, to)
  const audio = findBox(buf, 'mp4a', from, to) ? aacCodec() : null
  if (!video && !audio) return { status: 'unsupported' }
  const codecs = [video, audio].filter(Boolean).join(', ')
  const kind = video ? 'video/mp4' : 'audio/mp4'
  return { status: 'ready', mime: `${kind}; codecs="${codecs}"` }
}

function boxCodec(
  buf: Uint8Array,
  type: string,
  read: (buf: Uint8Array, box: Box) => string | null,
  start: number,
  end: number
): string | null {
  const box = findBox(buf, type, start, end)
  return box ? read(buf, box) : null
}

function readTopMoov(buf: Uint8Array): Box | 'incomplete' | null {
  let offset = 0
  let sawFtyp = false
  while (offset + 8 <= buf.length) {
    const box = readBox(buf, offset, buf.length)
    if (!box) return 'incomplete'
    if (box.type === 'ftyp') sawFtyp = true
    if (box.type === 'moov') {
      if (box.start + box.size > buf.length) return 'incomplete'
      return box
    }
    if (box.start + box.size > buf.length) return 'incomplete'
    offset = box.start + box.size
  }
  return sawFtyp || buf.length < 8 ? 'incomplete' : null
}

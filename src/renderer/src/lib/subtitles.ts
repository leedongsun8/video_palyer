export interface Cue {
  start: number
  end: number
  text: string
}

/** BOM → UTF-8 → CP949(EUC-KR) 순으로 판별해 디코딩한다. 한국 SMI 자막은 CP949가 많다. */
export function decodeSubtitle(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '')
  } catch {
    return new TextDecoder('euc-kr').decode(bytes)
  }
}

export function detectFormat(content: string, hint = ''): string {
  const h = hint.toLowerCase()
  if (['smi', 'sami', 'srt', 'vtt', 'ass', 'ssa'].includes(h)) return h === 'sami' ? 'smi' : h
  const head = content.slice(0, 2000)
  if (/<sami>/i.test(head) || /<sync/i.test(head)) return 'smi'
  if (/^WEBVTT/.test(head.trimStart())) return 'vtt'
  if (/\[Script Info\]/i.test(head) || /\[Events\]/i.test(head)) return 'ass'
  return 'srt'
}

export function parseSubtitle(content: string, format: string): Cue[] {
  const fmt = detectFormat(content, format)
  const cues =
    fmt === 'smi' ? parseSmi(content) : fmt === 'ass' || fmt === 'ssa' ? parseAss(content) : parseSrt(content)
  return cues.filter((c) => c.text.trim() !== '' && c.end > c.start).sort((a, b) => a.start - b.start)
}

/** SRT와 WebVTT 공통: "00:00:01,000 --> 00:00:02,500" (시 생략 가능, 구분자 , 또는 .) */
export function parseSrt(content: string): Cue[] {
  const lines = content.replace(/\r\n?/g, '\n').split('\n')
  const timing = /((?:\d+:)?\d{1,2}:\d{1,2}[.,]\d{1,3})\s*-->\s*((?:\d+:)?\d{1,2}:\d{1,2}[.,]\d{1,3})/
  const cues: Cue[] = []
  for (let i = 0; i < lines.length; i++) {
    const m = timing.exec(lines[i])
    if (!m) continue
    const text: string[] = []
    i++
    while (i < lines.length && lines[i].trim() !== '' && !timing.test(lines[i])) {
      text.push(lines[i])
      i++
    }
    // 다음 자막의 시작이 timing 줄이면 다시 그 줄부터 본다
    if (i < lines.length && timing.test(lines[i])) i--
    cues.push({ start: parseTime(m[1]), end: parseTime(m[2]), text: cleanMarkup(text.join('\n')) })
  }
  return cues
}

function parseTime(s: string): number {
  const parts = s.replace(',', '.').split(':').map(Number)
  return parts.reduce((acc, v) => acc * 60 + v, 0)
}

/**
 * SMI(SAMI): <SYNC Start=1000><P Class=KRCC>텍스트
 * 각 SYNC는 다음 SYNC 직전까지 표시된다. &nbsp; 만 있으면 지우기 용도.
 * 언어가 여러 개면 한국어(KR/KO) 클래스를 우선한다.
 */
export function parseSmi(content: string): Cue[] {
  const body = content.replace(/\r\n?/g, '\n')
  const syncRe = /<sync[^>]*?start\s*=\s*["']?(\d+)[^>]*>/gi
  const marks: { time: number; index: number; tagEnd: number }[] = []
  let m: RegExpExecArray | null
  while ((m = syncRe.exec(body))) {
    marks.push({ time: Number(m[1]) / 1000, index: m.index, tagEnd: syncRe.lastIndex })
  }

  const byClass = new Map<string, { time: number; text: string }[]>()
  marks.forEach((mark, i) => {
    const chunk = body.slice(mark.tagEnd, i + 1 < marks.length ? marks[i + 1].index : undefined)
    const pRe = /<p([^>]*)>([\s\S]*?)(?=<p[\s>]|<\/body|<\/sami|$)/gi
    let p: RegExpExecArray | null
    let found = false
    while ((p = pRe.exec(chunk))) {
      found = true
      const cls = /class\s*=\s*["']?([\w-]+)/i.exec(p[1])?.[1]?.toUpperCase() ?? 'DEFAULT'
      if (!byClass.has(cls)) byClass.set(cls, [])
      byClass.get(cls)!.push({ time: mark.time, text: smiText(p[2]) })
    }
    if (!found) {
      if (!byClass.has('DEFAULT')) byClass.set('DEFAULT', [])
      byClass.get('DEFAULT')!.push({ time: mark.time, text: smiText(chunk) })
    }
  })

  const classes = [...byClass.keys()]
  const chosen =
    classes.find((c) => /KR|KO/.test(c)) ?? classes.find((c) => c !== 'DEFAULT') ?? classes[0]
  const entries = chosen ? byClass.get(chosen)! : []

  const cues: Cue[] = []
  entries.forEach((e, i) => {
    const next = entries[i + 1]
    cues.push({ start: e.time, end: next ? next.time : e.time + 5, text: e.text })
  })
  return cues
}

function smiText(html: string): string {
  return cleanMarkup(html.replace(/\n/g, ' ').replace(/<br\s*\/?>/gi, '\n'))
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .trim()
}

/** ASS/SSA: [Events] 섹션의 Dialogue 줄. 스타일 태그 {\...} 는 제거한다. */
export function parseAss(content: string): Cue[] {
  const lines = content.replace(/\r\n?/g, '\n').split('\n')
  let fields: string[] = []
  let inEvents = false
  const cues: Cue[] = []
  for (const raw of lines) {
    const line = raw.trim()
    if (/^\[.*\]$/.test(line)) {
      inEvents = /^\[events\]$/i.test(line)
      continue
    }
    if (!inEvents) continue
    if (/^format:/i.test(line)) {
      fields = line.slice(7).split(',').map((f) => f.trim().toLowerCase())
      continue
    }
    if (!/^dialogue:/i.test(line) || fields.length === 0) continue
    const values = line.slice(9).trimStart().split(',')
    const textIdx = fields.indexOf('text')
    const text = values.slice(textIdx).join(',')
    const get = (name: string): string => values[fields.indexOf(name)]?.trim() ?? ''
    cues.push({
      start: parseTime(get('start')),
      end: parseTime(get('end')),
      text: text
        .replace(/\{[^}]*\}/g, '')
        .replace(/\\[Nn]/g, '\n')
        .replace(/\\h/g, ' ')
        .trim()
    })
  }
  return cues
}

function cleanMarkup(s: string): string {
  return decodeEntities(s.replace(/<[^>]+>/g, '').replace(/\{\\[^}]*\}/g, ''))
}

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;?/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/gi, '&')
}

/** 이진 탐색으로 현재 시각에 보여줄 자막들 */
export function activeCues(cues: Cue[], time: number): Cue[] {
  let lo = 0
  let hi = cues.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (cues[mid].start <= time) lo = mid + 1
    else hi = mid
  }
  const out: Cue[] = []
  // 겹치는 자막이 있을 수 있어 뒤로 조금 훑는다
  for (let i = lo - 1; i >= 0 && i >= lo - 20; i--) {
    if (cues[i].end > time) out.unshift(cues[i])
  }
  return out
}

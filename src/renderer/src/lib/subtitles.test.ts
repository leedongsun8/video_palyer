import { describe, expect, it } from 'vitest'
import { activeCues, decodeSubtitle, detectFormat, parseSubtitle } from './subtitles'

describe('decodeSubtitle', () => {
  it('UTF-8을 그대로 읽는다', () => {
    expect(decodeSubtitle(new TextEncoder().encode('안녕하세요'))).toBe('안녕하세요')
  })

  it('UTF-8이 아니면 CP949로 읽는다', () => {
    // "안녕" in EUC-KR
    const bytes = new Uint8Array([0xbe, 0xc8, 0xb3, 0xe7])
    expect(decodeSubtitle(bytes)).toBe('안녕')
  })

  it('UTF-8 BOM을 제거한다', () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('a')])
    expect(decodeSubtitle(bytes)).toBe('a')
  })
})

describe('SRT', () => {
  const srt = `1
00:00:01,000 --> 00:00:02,500
첫 번째 <i>줄</i>
두 번째 줄

2
00:00:03,000 --> 00:00:04,000
다음 자막
`
  it('시간과 텍스트를 파싱한다', () => {
    expect(parseSubtitle(srt, 'srt')).toEqual([
      { start: 1, end: 2.5, text: '첫 번째 줄\n두 번째 줄' },
      { start: 3, end: 4, text: '다음 자막' }
    ])
  })
})

describe('WebVTT', () => {
  it('시(hour)가 없는 타임스탬프도 읽는다', () => {
    const vtt = 'WEBVTT\n\n00:01.000 --> 00:02.000\nhello\n'
    expect(detectFormat(vtt)).toBe('vtt')
    expect(parseSubtitle(vtt, 'vtt')).toEqual([{ start: 1, end: 2, text: 'hello' }])
  })
})

describe('SMI', () => {
  const smi = `<SAMI><BODY>
<SYNC Start=1000><P Class=ENCC>Hello
<SYNC Start=1000><P Class=KRCC>안녕<br>하세요
<SYNC Start=3000><P Class=KRCC>&nbsp;
<SYNC Start=5000><P Class=KRCC>두 번째 &amp; 끝
</BODY></SAMI>`

  it('한국어 클래스를 우선하고 &nbsp; 로 자막을 지운다', () => {
    expect(parseSubtitle(smi, 'smi')).toEqual([
      { start: 1, end: 3, text: '안녕\n하세요' },
      { start: 5, end: 10, text: '두 번째 & 끝' }
    ])
  })
})

describe('ASS', () => {
  const ass = `[Script Info]
Title: test

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,{\\b1}굵게{\\b0}, 쉼표\\N다음 줄
`
  it('스타일 태그를 지우고 쉼표가 들어간 텍스트를 유지한다', () => {
    expect(parseSubtitle(ass, 'ass')).toEqual([{ start: 1, end: 2, text: '굵게, 쉼표\n다음 줄' }])
  })
})

describe('activeCues', () => {
  const cues = [
    { start: 0, end: 2, text: 'a' },
    { start: 1, end: 3, text: 'b' },
    { start: 5, end: 6, text: 'c' }
  ]
  it('겹치는 자막을 모두 돌려준다', () => {
    expect(activeCues(cues, 1.5).map((c) => c.text)).toEqual(['a', 'b'])
    expect(activeCues(cues, 4)).toEqual([])
    expect(activeCues(cues, 5.5).map((c) => c.text)).toEqual(['c'])
  })
})

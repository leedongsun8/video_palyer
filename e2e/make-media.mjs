// E2E 테스트용 샘플 미디어를 앱에 포함된 ffmpeg로 생성한다.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const ffmpeg = require('ffmpeg-static')

export const MEDIA_DIR = join(tmpdir(), 'video-player-e2e-media')

export const FILES = {
  mp4: join(MEDIA_DIR, '01 기본 H264.mp4'),
  mkv: join(MEDIA_DIR, '02 MKV AC3.mkv'),
  avi: join(MEDIA_DIR, '03 옛날 AVI.avi'),
  hevc: join(MEDIA_DIR, '04 HEVC.mkv'),
  mp3: join(MEDIA_DIR, '05 음악.mp3'),
  aviH264: join(MEDIA_DIR, '06 H264 B프레임.avi')
}

const run = (args) => execFileSync(ffmpeg, ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' })

/** CP949로 저장한 SMI (한국 자막 파일에서 흔한 형식) */
const SMI = `<SAMI><HEAD><TITLE>test</TITLE></HEAD><BODY>
<SYNC Start=1000><P Class=KRCC>안녕하세요, 외부 SMI 자막입니다
<SYNC Start=4000><P Class=KRCC>&nbsp;
<SYNC Start=5000><P Class=KRCC>CP949 인코딩도<br>잘 보입니다
<SYNC Start=12000><P Class=KRCC>&nbsp;
</BODY></SAMI>`

const EMBEDDED_SRT = `1
00:00:01,000 --> 00:00:05,000
embedded subtitle line

2
00:00:06,000 --> 00:00:10,000
두 번째 내장 자막
`

export function makeMedia() {
  if (Object.values(FILES).every(existsSync)) return
  mkdirSync(MEDIA_DIR, { recursive: true })
  const lavfi = (src) => ['-f', 'lavfi', '-i', src]

  run([...lavfi('testsrc2=size=1280x720:rate=30'), ...lavfi('sine=frequency=440:sample_rate=48000'),
    '-t', '60', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', FILES.mp4])
  writeFileSync(FILES.mp4.replace(/\.mp4$/, '.smi'), encodeCp949(SMI))

  const srt = join(MEDIA_DIR, 'embedded.srt')
  writeFileSync(srt, EMBEDDED_SRT)
  run([...lavfi('testsrc=size=1280x720:rate=24'), ...lavfi('sine=frequency=660:sample_rate=48000'),
    ...lavfi('sine=frequency=220:sample_rate=48000'), '-i', srt, '-t', '90',
    '-map', '0', '-map', '1', '-map', '2', '-map', '3',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'ac3', '-c:s', 'srt',
    '-metadata:s:a:0', 'language=kor', '-metadata:s:a:1', 'language=eng',
    '-metadata:s:a:1', 'title=Commentary', '-metadata:s:s:0', 'language=eng', FILES.mkv])
  rmSync(srt)

  run([...lavfi('mandelbrot=size=640x480:rate=25'), ...lavfi('sine=frequency=330'),
    '-t', '45', '-c:v', 'mpeg4', '-q:v', '5', '-c:a', 'libmp3lame', FILES.avi])
  // AVI는 프레임 표시 시각이 없고, B프레임이 있으면 순서가 뒤집힌다
  run([...lavfi('testsrc=size=856x480:rate=30000/1001'), ...lavfi('sine=frequency=480:sample_rate=48000'),
    '-t', '8', '-c:v', 'libx264', '-bf', '2', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ac', '2', '-shortest', FILES.aviH264])
  run([...lavfi('smptebars=size=1280x720:rate=30'), ...lavfi('sine=frequency=550'),
    '-t', '40', '-c:v', 'libx265', '-x265-params', 'log-level=error', '-pix_fmt', 'yuv420p', '-c:a', 'aac', FILES.hevc])
  run([...lavfi('sine=frequency=500'), '-t', '30', '-c:a', 'libmp3lame', FILES.mp3])
}

function encodeCp949(text) {
  // Node에는 CP949 인코더가 없어서 디코더로 역변환 표를 만든다
  const decoder = new TextDecoder('euc-kr')
  const table = new Map()
  for (let lead = 0x81; lead <= 0xfe; lead++) {
    for (let trail = 0x41; trail <= 0xfe; trail++) {
      const ch = decoder.decode(new Uint8Array([lead, trail]))
      if (ch.length === 1 && ch !== '\uFFFD' && !table.has(ch)) table.set(ch, [lead, trail])
    }
  }
  const bytes = []
  for (const ch of text) {
    const code = ch.codePointAt(0)
    if (code < 0x80) bytes.push(code)
    else bytes.push(...(table.get(ch) ?? [0x3f]))
  }
  return new Uint8Array(bytes)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  makeMedia()
  console.log(MEDIA_DIR)
}

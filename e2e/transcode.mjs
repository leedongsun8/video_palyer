// 변환 재생: 그래픽카드 인코더가 실패하면 CPU로 자동 전환되어 계속 재생되는지, 재생 방식 표시가 맞는지
import { _electron as electron } from 'playwright'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FILES, makeMedia } from './make-media.mjs'

makeMedia()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const check = (name, ok, detail) => {
  results.push({ name, ok })
  console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail))
}

async function run(label, forced, file, expectBadge) {
  const app = await electron.launch({
    cwd: join(import.meta.dirname, '..'),
    args: ['.', '--no-sandbox', file],
    env: { ...process.env, VP_USER_DATA: mkdtempSync(join(tmpdir(), 'sage-tc-e2e-')), ...(forced ? { VP_FORCE_ENCODER: forced } : {}) }
  })
  const page = await app.firstWindow()
  page.on('pageerror', (e) => console.log('[pageerror]', e))
  await page.waitForSelector('#root > *')
  await page.evaluate(() => window.api.setSettings({ language: 'ko' }))
  let s
  for (let i = 0; i < 60; i++) {
    s = await page.evaluate(() => {
      const v = document.querySelector('video')
      return { t: v.currentTime, paused: v.paused, w: v.videoWidth, badge: document.querySelector('.playback-badge')?.textContent ?? null }
    })
    if (!s.paused && s.t > 1.5 && s.badge && /CPU \d+%|직접|Direct/.test(s.badge)) break
    await sleep(500)
  }
  check(`${label}: 재생됨`, !s.paused && s.t > 1.5 && s.w > 0, s)
  check(`${label}: 재생 방식 표시`, expectBadge.test(s.badge ?? ''), s)
  await app.close()
}

await run('AVI(CPU 변환)', 'libx264', FILES.avi, /^(변환 재생|Transcode) · CPU\(x264\)/)
// 이 PC에서 쓸 수 없는 그래픽카드 인코더를 강제 → 자동으로 CPU 변환으로 바뀌어야 함
await run('그래픽카드 인코더 실패 → CPU 전환', 'h264_nvenc', FILES.avi, /^(변환 재생|Transcode) · CPU\(x264\)/)
await run('MP4(직접 재생)', null, FILES.mp4, /^(직접 재생|Direct play)/)

const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)

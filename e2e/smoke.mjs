// 실제 Electron 앱을 띄워 주요 기능을 확인하는 E2E 테스트.
// 사용법: npm run build && npm run test:e2e
//   RECORD=1   → e2e/output/video 에 녹화
//   SHOTS=1    → e2e/output 에 스크린샷 저장
import { _electron as electron } from 'playwright'
import { spawn } from 'node:child_process'
import { appendFileSync, copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FILES, makeMedia } from './make-media.mjs'

makeMedia()
const OUT = join(import.meta.dirname, 'output')
const userData = mkdtempSync(join(tmpdir(), 'video-player-e2e-'))

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// xvfb에는 창 관리자가 없어 BrowserWindow.maximize()가 무시된다
if (process.platform === 'linux') {
  const wm = spawn('openbox', [], { stdio: 'ignore', detached: true })
  wm.on('error', () => {})
  wm.unref()
  await sleep(400)
}
const near = (a, b, tol) => Math.abs(a - b) <= tol
const results = []
const check = (name, ok, detail) => {
  results.push({ name, ok })
  console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail))
}

let app = await electron.launch({
  cwd: join(import.meta.dirname, '..'),
  args: ['.', '--no-sandbox', FILES.mp4],
  env: { ...process.env, VP_USER_DATA: userData },
  recordVideo: process.env.RECORD
    ? { dir: join(OUT, 'video'), size: { width: 1280, height: 760 } }
    : undefined
})
let page = await app.firstWindow()
page.on('pageerror', (e) => console.log('[pageerror]', e))
await page.waitForSelector('.video')
const shot = async (name) => {
  if (process.env.SHOTS) await page.screenshot({ path: join(OUT, `${name}.png`) })
}

// 한국어 UI로 고정
await page.evaluate(() => window.api.setSettings({ language: 'ko' }))
await page.reload()
await page.waitForSelector('.video')
// reload로 실행 인자 파일이 소비되었으므로 다시 연다
await app.evaluate(({ BrowserWindow }, paths) => {
  BrowserWindow.getAllWindows()[0].webContents.send('event:open-files', paths)
}, [FILES.mp4])

// 녹화에서 마우스 위치가 보이도록 커서 표시
await page.addStyleTag({
  content: `#__cursor{position:fixed;width:18px;height:18px;border-radius:50%;background:rgba(255,80,80,.85);
  border:2px solid #fff;pointer-events:none;z-index:99999;transform:translate(-50%,-50%)}`
})
await page.evaluate(() => {
  const c = document.createElement('div')
  c.id = '__cursor'
  document.body.appendChild(c)
  window.addEventListener('mousemove', (e) => {
    c.style.left = e.clientX + 'px'
    c.style.top = e.clientY + 'px'
  }, true)
})

const state = () =>
  page.evaluate(() => {
    const v = window.__player
    return {
      src: v.src,
      t: Number(v.currentTime.toFixed(2)),
      paused: v.paused,
      w: v.videoWidth,
      rate: v.playbackRate,
      vol: v.volume,
      time: document.querySelector('.time')?.textContent,
      badge: document.querySelector('.playback-info-title')?.textContent ?? null,
      sub: document.querySelector('.subtitle-text')?.textContent ?? null,
      title: document.querySelector('.titlebar-name')?.textContent,
      toast: document.querySelector('.toast')?.textContent ?? null,
      osd: document.querySelector('.osd')?.textContent ?? null,
      items: document.querySelectorAll('.playlist-item').length
    }
  })

async function waitFor(pred, timeout = 20000) {
  const start = Date.now()
  let s
  while (Date.now() - start < timeout) {
    s = await state()
    if (pred(s)) return s
    await sleep(250)
  }
  return s
}
const playing = (s) => !s.paused && s.t > 0.5

async function moveTo(locator) {
  const box = await locator.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 })
  await sleep(250)
}
async function click(selector) {
  const loc = page.locator(selector).first()
  await moveTo(loc)
  await loc.click()
  await sleep(300)
}
async function clickMenu(text) {
  const loc = page.locator('.menu-item', { hasText: text }).first()
  await moveTo(loc)
  await loc.click()
  await sleep(300)
}
async function seekBarTo(fraction) {
  const bar = await page.locator('.seekbar').boundingBox()
  await page.mouse.move(bar.x + bar.width * fraction, bar.y + bar.height / 2, { steps: 10 })
  await page.mouse.down()
  await page.mouse.up()
}

/** 탐색 바 위 fraction 지점에 마우스를 올리고 미리보기 이미지를 기다린다 */
async function previewAt(fraction, previousSrc = null) {
  const bar = await page.locator('.seekbar').boundingBox()
  await page.mouse.move(bar.x + bar.width * fraction, bar.y + bar.height / 2, { steps: 10 })
  await page
    .waitForFunction(
      (prev) => {
        const img = document.querySelector('.seekbar-preview img')
        return img && img.complete && img.naturalWidth > 0 && img.src !== prev
      },
      previousSrc,
      { timeout: 5000 }
    )
    .catch(() => undefined)
  return page.evaluate(() => {
    const img = document.querySelector('.seekbar-preview img')
    return {
      card: !!document.querySelector('.seekbar-preview'),
      src: img?.src ?? null,
      w: img?.naturalWidth ?? 0,
      time: document.querySelector('.seekbar-preview-time')?.textContent ?? null
    }
  })
}

try {
  // 1) MP4 + 외부 SMI 자막
  let s = await waitFor((s) => playing(s) && s.sub)
  check('MP4 재생', playing(s) && s.src === FILES.mp4 && s.items === 1, s)
  check('외부 SMI(CP949) 자막 자동 표시', s.sub === '안녕하세요, 외부 SMI 자막입니다', s)
  await shot('01-mp4')
  s = await waitFor((s) => s.sub?.includes('CP949'), 8000)
  check('SMI <br> 줄바꿈', s.sub === 'CP949 인코딩도\n잘 보입니다', s)

  // 2) 키보드 단축키
  await page.mouse.move(640, 300, { steps: 5 })
  await page.keyboard.press('Space')
  await sleep(300)
  check('Space 일시정지', (await state()).paused)
  const seekH = await page.evaluate(() => document.querySelector('.seekbar')?.getBoundingClientRect().height ?? 0)
  check('탐색 바 누르는 영역이 넓음(48px+)', seekH >= 48, { seekH })
  await page.keyboard.press('Space')
  await page.keyboard.press(']')
  await sleep(200)
  s = await state()
  check('] 속도 1.25x', s.rate === 1.25 && !!s.osd?.includes('1.25'), s)
  await page.keyboard.press('Backspace')
  await page.keyboard.press('ArrowDown')
  await sleep(200)
  s = await state()
  check('↓ 볼륨 95%, Backspace 속도 복귀', Math.abs(s.vol - 0.95) < 0.001 && s.rate === 1, s)
  const before = (await state()).t
  await page.keyboard.press('ArrowRight')
  await sleep(400)
  s = await state()
  const seekOsd = await page.evaluate(() => {
    const osd = document.querySelector('.osd')
    const time = document.querySelector('.time')
    const stage = document.querySelector('.stage')
    if (!osd || !time || !stage) return null
    const o = osd.getBoundingClientRect()
    const t = time.getBoundingClientRect()
    const s = stage.getBoundingClientRect()
    return {
      text: osd.textContent,
      besideDuration: o.left >= t.right - 2 && Math.abs((o.top + o.bottom) / 2 - (t.top + t.bottom) / 2) <= 10,
      notCentered: Math.abs((o.left + o.right) / 2 - (s.left + s.right) / 2) > 40
    }
  })
  check('→ 5초 앞으로', s.t - before >= 4.5, { before, ...s })
  check(
    '건너뛰기 안내는 총 영상 길이 옆, 시간과 +5초',
    !!seekOsd?.text?.includes('+5초') && /\d:\d\d/.test(seekOsd?.text ?? '') && seekOsd.besideDuration && seekOsd.notCentered,
    seekOsd
  )
  await page.evaluate(() => window.__player.play())
  await page.mouse.move(8, 8)
  await page.waitForFunction(
    () =>
      document.querySelector('.app')?.classList.contains('idle') &&
      getComputedStyle(document.querySelector('.controls')).opacity === '0',
    null,
    { timeout: 5000 }
  )
  // 키를 누르면 조작 줄이 다시 나오므로, 숨은 상태에서는 휠로 볼륨 안내를 띄운다
  await page.evaluate(() => {
    document.querySelector('.stage')?.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true, cancelable: true }))
  })
  await sleep(200)
  const hiddenOsd = await page.evaluate(() => {
    const osd = document.querySelector('.osd')
    const time = document.querySelector('.time')
    const controls = document.querySelector('.controls')
    if (!osd || !time || !controls) return null
    const o = osd.getBoundingClientRect()
    const t = time.getBoundingClientRect()
    return {
      text: osd.textContent,
      idle: !!document.querySelector('.app')?.classList.contains('idle'),
      controlsOpacity: getComputedStyle(controls).opacity,
      visible: o.width > 0 && o.height > 0 && getComputedStyle(osd).opacity !== '0',
      besideDuration: o.left >= t.right - 2 && Math.abs((o.top + o.bottom) / 2 - (t.top + t.bottom) / 2) <= 10
    }
  })
  check(
    '조작 줄이 숨어도 안내는 총 영상 길이 옆에 보임',
    !!hiddenOsd?.text?.includes('볼륨') &&
      hiddenOsd.idle &&
      hiddenOsd.controlsOpacity === '0' &&
      hiddenOsd.visible &&
      hiddenOsd.besideDuration,
    hiddenOsd
  )
  await page.keyboard.press('ArrowDown')
  await sleep(200)
  await page.evaluate(() => window.__player.pause())
  await page.click('button[title="설정"]')
  await page.locator('.seek-step-row').nth(0).locator('input').fill('8')
  await page.locator('.seek-step-row').nth(3).locator('input').fill('3')
  await page.locator('.seek-step-row').nth(3).locator('button', { hasText: '프레임' }).click()
  await page.mouse.click(640, 180)
  await page.evaluate(() => {
    window.__player.currentTime = 4
    window.__player.pause()
  })
  await sleep(300)
  const customBefore = (await state()).t
  await page.keyboard.press('ArrowRight')
  await sleep(400)
  const customAfter = (await state()).t
  check('설정한 8초만큼 화살표로 건너뜀', customAfter - customBefore >= 7.4 && customAfter - customBefore <= 8.6, {
    customBefore,
    customAfter
  })
  await page.keyboard.press('Alt+ArrowRight')
  await sleep(400)
  const frameJump = Math.round(((await state()).t - customAfter) * 30)
  check('Alt 건너뛰기를 3프레임으로 바꾸면 3프레임 이동', frameJump === 3 && (await state()).paused, {
    frameJump,
    t: (await state()).t
  })
  await page.click('button[title="설정"]')
  await page.locator('.seek-step-row').nth(0).locator('input').fill('5')
  await page.locator('.seek-step-row').nth(3).locator('input').fill('1')
  await page.mouse.click(640, 180)
  await page.evaluate(() => window.__player.pause())
  await sleep(200)
  await page.keyboard.press('Numpad5')
  await sleep(400)
  s = await state()
  check('숫자 패드 5 → 50% 위치, 일시정지 유지', s.paused && near(s.t, 30, 1.2) && !!s.osd?.includes('50%'), s)
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Numpad8', key: 'ArrowUp', bubbles: true }))
  })
  await sleep(400)
  s = await state()
  check('NumLock이 꺼진 숫자 패드 8 → 80%, 볼륨은 그대로', s.paused && near(s.t, 48, 1.2) && Math.abs(s.vol - 0.95) < 0.001, s)
  await page.keyboard.press('Space')
  await page.evaluate(() => (window.__player.currentTime = 20))
  await sleep(1200)

  // 3) 파일 연결(더블클릭)/두 번째 실행으로 들어온 파일들
  await app.evaluate(({ BrowserWindow }, paths) => {
    BrowserWindow.getAllWindows()[0].webContents.send('event:open-files', paths)
  }, [FILES.mkv, FILES.avi, FILES.hevc, FILES.mp3])
  s = await waitFor((s) => s.title === '02 MKV AC3.mkv' && playing(s))
  check(
    'MKV(AC3) 재생',
    playing(s) && s.src === FILES.mkv && s.items === 5,
    s
  )
  await shot('02-mkv')

  // 파일명 검색은 입력만으로 목록을 바꾸지 않고, Enter·돋보기·지우기로만 바꾼다
  await page.locator('.playlist .name-search').fill('AVI')
  await sleep(200)
  s = await state()
  check('검색어를 적어도 Enter 전에는 목록이 그대로', s.items === 5, s)
  await page.locator('.playlist .name-search').press('Enter')
  await sleep(200)
  s = await state()
  const searched = await page.evaluate(() => [...document.querySelectorAll('.playlist-item .playlist-name')].map((e) => e.textContent))
  check('Enter를 누르면 파일명 일부에 맞는 영상만', s.items === 1 && searched[0] === '03 옛날 AVI.avi' && s.src === FILES.mkv, { s, searched })
  await page.locator('.playlist .name-search-clear').click()
  await sleep(200)
  s = await state()
  check('지우기를 누르면 검색이 풀리고 목록이 돌아옴', s.items === 5 && (await page.locator('.playlist .name-search').inputValue()) === '', s)
  await page.waitForFunction(() => document.querySelectorAll('.playlist-size').length === 5, null, { timeout: 8000 }).catch(() => undefined)
  const smokeSizes = await page.evaluate(() => [...document.querySelectorAll('.playlist-item .playlist-size')].map((e) => e.textContent))
  check('재생목록 시간 앞에 용량', smokeSizes.length === 5 && smokeSizes.every((text) => /^\d+(\.\d+)? (B|KB|MB|GB)$/.test(text ?? '')), smokeSizes)
  await page.locator('.playlist .name-search').fill('없는이름')
  await page.locator('.playlist .name-search-btn').click()
  await sleep(200)
  s = await state()
  check('돋보기를 눌러도 찾고, 맞는 영상이 없으면 안내', s.items === 0 && (await page.locator('.playlist-empty').innerText()).includes('맞는 영상이 없습니다'), s)
  await page.locator('.playlist .name-search').fill('')
  await page.locator('.playlist .name-search').press('Enter')
  await sleep(200)
  s = await state()
  check('검색어를 비우고 Enter를 누르면 목록이 돌아옴', s.items === 5, s)
  await page.locator('.playlist .name-search').fill('mkv')
  await page.locator('.playlist .name-search').press('Enter')
  await sleep(200)
  await page.locator('.playlist-title').click()
  await page.keyboard.press('PageDown')
  s = await waitFor((s) => s.title === '04 HEVC.mkv' && playing(s), 15000)
  const mkvOnly = await page.evaluate(() => [...document.querySelectorAll('.playlist-item .playlist-name')].map((e) => e.textContent))
  check('검색 중에는 다음 영상도 검색 결과 안에서만 이동', s.title === '04 HEVC.mkv' && mkvOnly.length === 2, { s, mkvOnly })
  await page.locator('.playlist .name-search-clear').click()
  await sleep(200)
  await page.locator('.playlist-item', { hasText: '02 MKV AC3.mkv' }).dblclick()
  s = await waitFor((s) => s.title === '02 MKV AC3.mkv' && playing(s))
  check('검색을 지우면 다시 MKV로 돌아가 이어서 확인', s.items === 5 && s.src === FILES.mkv, s)

  await page.locator('.playlist-item', { hasText: '01 기본 H264.mp4' }).click({ button: 'right' })
  await page.locator('.menu-item', { hasText: '이름 바꾸기' }).click()
  await page.waitForSelector('.playlist-file-name')
  await page.keyboard.type('ABC')
  const typedName = await page.locator('.playlist-file-name').inputValue()
  check('재생목록 이름 바꾸기에 여러 글자를 이어서 칠 수 있음', typedName === 'ABC', typedName)
  await page.locator('.playlist-file-name').fill('01 기본 H264')
  await page.keyboard.press('Enter')
  await page.waitForSelector('.playlist-file-name', { state: 'detached' })

  await page.mouse.move(640, 500, { steps: 5 })
  await click('button[title="자막"]')
  await shot('03-subtitle-menu')
  await clickMenu('ENG')
  await seekBarTo(7 / 90)
  s = await waitFor((s) => s.sub === '두 번째 내장 자막', 10000)
  check('MKV 내장 자막 추출 + 탐색 후 표시', s.sub === '두 번째 내장 자막', s)
  await shot('04-embedded-sub')

  await click('button[title="오디오 트랙"]')
  await shot('05-audio-menu')
  await clickMenu('Commentary')
  s = await waitFor((s) => playing(s), 10000)
  check('오디오 트랙 2(Commentary) 전환', (await page.evaluate(() => window.__player.audioIndex)) === 1 && playing(s), s)

  await seekBarTo(0.5)
  s = await waitFor((s) => playing(s) && !!s.time?.startsWith('00:4'), 10000)
  check('MKV 탐색(45초)', !!s.time?.startsWith('00:4'), s)

  // 4) AVI
  await page.keyboard.press('PageDown')
  s = await waitFor((s) => s.title === '03 옛날 AVI.avi' && playing(s))
  check('AVI(MPEG-4) 재생', playing(s) && s.src === FILES.avi && s.w === 640, s)
  await shot('06-avi')
  // 재생 정보가 태그처럼 5초 동안 오른쪽에 보임
  let info = ''
  for (let i = 0; i < 40 && !/디코더(CPU|GPU)/.test(info); i++) {
    info = await page.evaluate(() => document.querySelector('.playback-info')?.textContent ?? '')
    if (!/디코더(CPU|GPU)/.test(info)) await sleep(250)
  }
  check(
    '오른쪽에 재생 정보(파일명/디코더/CPU) 표시',
    info.includes('03 옛날 AVI.avi') && /mpv 재생/.test(info) && /디코더(CPU|GPU)/.test(info) && /CPU\d+%/.test(info),
    info
  )

  // 5초 점프는 로딩 아이콘 없이 바로 이동해야 한다
  const beforeJump = await page.evaluate(() => window.__player.currentTime)
  await page.keyboard.press('ArrowRight')
  let flashed = false
  let jump = null
  for (let i = 0; i < 12; i++) {
    jump = await page.evaluate(() => ({
      t: window.__player.currentTime,
      spinner: !!document.querySelector('.spinner')
    }))
    if (jump.spinner) flashed = true
    await sleep(40)
  }
  check('5초 점프가 로딩 없이 바로 이동', !flashed && jump && jump.t > beforeJump + 3.5, { beforeJump, jump, flashed })

  // 탐색 바 미리보기 썸네일
  const p1 = await previewAt(0.25)
  check('탐색 바 미리보기 썸네일 표시', p1.w === 320 && p1.time === '00:11', p1)
  await shot('06b-seek-preview')
  const p2 = await previewAt(0.75, p1.src)
  check('마우스를 옮기면 미리보기 갱신', p2.w === 320 && p2.src !== p1.src && p2.time === '00:33', p2)
  await page.mouse.move(640, 300, { steps: 5 })

  // 5) HEVC
  await page.keyboard.press('PageDown')
  s = await waitFor((s) => s.title === '04 HEVC.mkv' && playing(s) && s.w > 0, 30000)
  check('HEVC 재생', playing(s) && s.w === 1280, s)
  await shot('07-hevc')

  // 6) MP3
  await page.keyboard.press('PageDown')
  s = await waitFor((s) => s.title === '05 음악.mp3' && playing(s))
  check('MP3 재생', playing(s) && s.src === FILES.mp3, s)
  const p3 = await previewAt(0.5)
  check('음악 파일은 썸네일 없이 시간만 표시', !p3.card && p3.src === null, p3)
  await shot('08-mp3')

  // 7) 이어보기
  const first = page.locator('.playlist-item').first()
  await moveTo(first)
  await first.dblclick()
  s = await waitFor((s) => s.title === '01 기본 H264.mp4' && playing(s) && !!s.toast)
  check('이어보기(20초 부근부터)', !!s.toast?.includes('00:2') && s.t >= 19, s)
  await shot('09-resume')
  await click('.toast .text-btn.primary')
  s = await state()
  check('처음부터 버튼', s.t < 2 && !s.toast, s)

  // 7-1) 탐색 단축키: Shift 30초, Ctrl 1분, Alt 1프레임
  await page.keyboard.press('Space')
  await sleep(200)
  const setTime = (t) => page.evaluate((t) => (window.__player.currentTime = t), t)
  await setTime(5)
  await sleep(300)
  await page.keyboard.press('Shift+ArrowRight')
  await sleep(400)
  const t30 = (await state()).t
  await page.keyboard.press('Control+ArrowRight')
  await sleep(400)
  const t60 = (await state()).t
  await page.keyboard.press('Control+ArrowLeft')
  await sleep(400)
  const tBack = (await state()).t
  check('Shift+→ 30초, Ctrl+→ 1분(끝에서 멈춤), Ctrl+← 1분', near(t30, 35, 0.6) && t60 >= 59 && near(tBack, t60 - 60 < 0 ? 0 : t60 - 60, 0.6), {
    t30,
    t60,
    tBack
  })
  await setTime(10)
  await sleep(300)
  await page.keyboard.press('Space')
  await sleep(500)
  // 01 기본 H264.mp4는 30fps로 만든다(make-media.mjs)
  const fps = 30
  await page.keyboard.press('Alt+ArrowRight')
  await sleep(400)
  const stepStart = (await state()).t
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Alt+ArrowRight')
    await sleep(150)
  }
  await sleep(300)
  s = await state()
  const forward = Math.round((s.t - stepStart) * fps)
  await page.keyboard.press('Alt+ArrowLeft')
  await sleep(400)
  const back = Math.round(((await state()).t - s.t) * fps)
  check('Alt+→/← 1프레임씩, 일시정지', s.paused && forward === 3 && back === -1, {
    before: stepStart,
    after: s.t,
    forward,
    back
  })
  const frameOsd = (await state()).osd
  check('1프레임 안내에 시간과 1프레임', !!frameOsd?.includes('1프레임') && /\d:\d\d/.test(frameOsd ?? ''), frameOsd)

  // 한글 키보드: 오른쪽 Alt는 한/영, 오른쪽 Ctrl은 한자로 들어온다
  const holdKey = (down, key, code) =>
    page.evaluate(
      ({ down, key, code }) => {
        window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key, code, bubbles: true }))
      },
      { down, key, code }
    )
  await setTime(10)
  await sleep(300)
  const beforeHangul = (await state()).t
  await holdKey(true, 'HangulMode', 'AltRight')
  await page.keyboard.press('ArrowRight')
  await holdKey(false, 'HangulMode', 'AltRight')
  await sleep(400)
  s = await state()
  const hangulFrames = Math.round((s.t - beforeHangul) * fps)
  check('오른쪽 한/영+→ 1프레임, 일시정지', s.paused && hangulFrames === 1 && !!s.osd?.includes('1프레임'), {
    beforeHangul,
    t: s.t,
    hangulFrames,
    osd: s.osd
  })
  await setTime(5)
  await sleep(300)
  await holdKey(true, 'HanjaMode', 'ControlRight')
  await page.keyboard.press('ArrowRight')
  await holdKey(false, 'HanjaMode', 'ControlRight')
  await sleep(400)
  s = await state()
  check('오른쪽 한자+→ 60초', s.t >= 59 && !!s.osd?.includes('+60초'), { t: s.t, osd: s.osd })

  // 7-2) 이어서 재생 끄기/켜기
  const firstItem = page.locator('.playlist-item').first()
  await click('button[title="설정"]')
  await click('.menu-row:has-text("이어서 재생") button:has-text("끔")')
  await click('button[title="설정"]')
  await setTime(25)
  await sleep(300)
  await moveTo(firstItem)
  await firstItem.dblclick()
  s = await waitFor((s) => s.title === '01 기본 H264.mp4' && s.t < 3 && s.t > 0)
  check('이어서 재생 끔 → 처음부터, 알림 없음', s.t < 3 && !s.toast, s)
  await click('button[title="설정"]')
  await click('.menu-row:has-text("이어서 재생") button:has-text("켬")')
  await click('button[title="설정"]')
  await setTime(30)
  await sleep(300)
  await moveTo(firstItem)
  await firstItem.dblclick()
  s = await waitFor((s) => s.title === '01 기본 H264.mp4' && !!s.toast)
  check('이어서 재생 켬 → 보던 곳부터', s.t >= 29 && !!s.toast, s)
  await click('.toast .text-btn.primary')

  // 7b) 업데이트 안내: 설치 준비가 되면 잠깐 보이고, 설정 아이콘에 빨간 점이 남는다
  const sendUpdate = (status) =>
    app.evaluate(({ BrowserWindow }, next) => {
      BrowserWindow.getAllWindows()[0].webContents.send('event:update-status', next)
    }, status)
  await sendUpdate({ state: 'downloading', percent: 40 })
  await sleep(300)
  check(
    '다운로드 중에는 업데이트 안내와 빨간 점이 없음',
    (await page.locator('.update-toast').count()) === 0 && (await page.locator('.update-dot').count()) === 0
  )
  await sendUpdate({ state: 'downloaded', version: '9.9.9' })
  await page.waitForSelector('.update-toast')
  const readyToast = await page.locator('.update-toast').innerText()
  check(
    '설치 준비가 되면 안내와 설정 아이콘 빨간 점',
    readyToast.includes('9.9.9') && readyToast.includes('지금 재시작하여 설치') && (await page.locator('button[title="설정"] .update-dot').count()) === 1,
    readyToast
  )
  await sleep(5400)
  check(
    '5초가 지나면 안내는 사라지고 빨간 점은 남음',
    (await page.locator('.update-toast').count()) === 0 && (await page.locator('.update-dot').count()) === 1
  )
  await page.mouse.move(8, 8)
  await sleep(2800)
  const idleHidden = await page.evaluate(() => {
    const appEl = document.querySelector('.app')
    const dot = document.querySelector('.update-dot')
    const controls = document.querySelector('.controls')
    return {
      idle: !!appEl?.classList.contains('idle'),
      dot: !!dot,
      controlsOpacity: controls ? getComputedStyle(controls).opacity : null
    }
  })
  check('조작 줄이 숨으면 빨간 점도 함께 숨음', idleHidden.idle && idleHidden.dot && idleHidden.controlsOpacity === '0', idleHidden)
  await page.mouse.move(200, 200)
  await page.keyboard.press('f')
  await sleep(1200)
  const fsOn = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen())
  await page.mouse.move(8, 8)
  await sleep(2800)
  const fsIdle = await page.evaluate(() => {
    const appEl = document.querySelector('.app')
    const controls = document.querySelector('.controls')
    return {
      fullscreen: !!appEl?.classList.contains('fullscreen'),
      idle: !!appEl?.classList.contains('idle'),
      dot: !!document.querySelector('.update-dot'),
      controlsOpacity: controls ? getComputedStyle(controls).opacity : null
    }
  })
  check(
    '전체화면에서 조작 줄이 숨으면 빨간 점도 함께 숨음',
    (await fsOn()) && fsIdle.fullscreen && fsIdle.idle && fsIdle.dot && fsIdle.controlsOpacity === '0',
    fsIdle
  )
  await page.keyboard.press('f')
  await sleep(800)
  check('업데이트 확인 뒤 전체화면 종료', !(await fsOn()))
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].maximize())
  for (let i = 0; i < 20; i++) {
    const maximized = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMaximized())
    if (maximized) break
    await sleep(100)
  }
  await sleep(400)
  await page.mouse.move(640, 300)
  await sleep(2800)
  await page.mouse.move(660, 320)
  await sleep(200)
  const maxIdle = await page.evaluate(() => {
    const appEl = document.querySelector('.app')
    const controls = document.querySelector('.controls')
    return {
      maximized: !!appEl?.classList.contains('maximized'),
      idle: !!appEl?.classList.contains('idle'),
      cursor: appEl ? getComputedStyle(appEl).cursor : null,
      controlsOpacity: controls ? getComputedStyle(controls).opacity : null
    }
  })
  check(
    '최대화에서 조작 줄이 숨어도 포인터는 보이고 조작 줄은 숨은 채',
    maxIdle.maximized && maxIdle.idle && maxIdle.cursor !== 'none' && maxIdle.controlsOpacity === '0',
    maxIdle
  )
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].unmaximize())
  await sleep(400)
  await click('button[title="설정"]')
  check(
    '설정 메뉴에서 설치할 수 있음',
    (await page.locator('.menu-note', { hasText: '9.9.9' }).isVisible()) &&
      (await page.locator('.menu-note .text-btn.primary', { hasText: '지금 재시작하여 설치' }).isVisible())
  )
  await click('button[title="설정"]')
  await sendUpdate({ state: 'downloaded', version: '9.9.9' })
  await sleep(300)
  check('같은 버전을 다시 알려 줘도 안내는 다시 안 뜸', (await page.locator('.update-toast').count()) === 0 && (await page.locator('.update-dot').count()) === 1)
  await sendUpdate({ state: 'available', version: '9.9.10' })
  await sleep(200)
  check('더 새 버전을 받는 동안에는 안내와 빨간 점이 사라짐', (await page.locator('.update-toast').count()) === 0 && (await page.locator('.update-dot').count()) === 0)
  await sendUpdate({ state: 'downloaded', version: '9.9.10' })
  await page.waitForSelector('.update-toast')
  check('더 새 버전이 준비되면 안내를 다시 보여 줌', (await page.locator('.update-toast').innerText()).includes('9.9.10'))
  await sendUpdate({ state: 'disabled' })
  await sleep(200)
  check('업데이트가 없으면 안내와 빨간 점이 없음', (await page.locator('.update-toast').count()) === 0 && (await page.locator('.update-dot').count()) === 0)

  // 8) 도움말 / 언어 / 전체화면
  await page.keyboard.press('F1')
  await sleep(400)
  await shot('10-help')
  check('F1 단축키 도움말', await page.locator('.modal').isVisible())
  await page.keyboard.press('F1')
  await click('button[title="설정"]')
  await shot('11-settings')
  await click('.segmented button:has-text("테스트")')
  const channel = await page.evaluate(() => window.api.getSettings().then((s) => s.updateChannel))
  check('업데이트 채널을 테스트로 변경', channel === 'beta' && (await page.locator('.menu-note', { hasText: '테스트 버전' }).isVisible()), { channel })
  await shot('11b-update-channel')
  await click('.segmented button:has-text("English")')
  check('영어로 전환', await page.locator('.menu-title', { hasText: 'Settings' }).isVisible())
  await shot('12-english')
  await click('button[title="Settings"]')
  // 설정 버튼을 다시 누르면 메뉴가 닫혔다가 다시 열릴 수 있어, 영상 화면을 눌러 닫는다
  const closeMenuAt = await page.locator('.stage').boundingBox()
  await page.mouse.click(closeMenuAt.x + closeMenuAt.width / 2, closeMenuAt.y + 40)
  await sleep(300)
  check('전체화면 전에 설정 메뉴가 닫힘', (await page.locator('.menu').count()) === 0)
  await page.keyboard.press('f')
  await sleep(1200)
  const isFs = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen())
  check('F 전체화면', await isFs())
  await shot('13-fullscreen')
  const chrome = () =>
    page.evaluate(() => {
      const controls = document.querySelector('.controls')
      return {
        idle: !!document.querySelector('.app')?.classList.contains('idle'),
        opacity: controls ? getComputedStyle(controls).opacity : null,
        filter: !!document.querySelector('.filter-slot')
      }
    })
  await page.mouse.move(40, 200)
  await sleep(200)
  await page.mouse.move(80, 240)
  await sleep(200)
  let quiet = await chrome()
  check('전체화면에서 마우스를 움직여도 조작 줄이 안 나옴', quiet.idle && quiet.opacity === '0', quiet)
  await page.mouse.move(2, 240)
  await sleep(300)
  quiet = await chrome()
  check('전체화면에서 클릭 전에는 가장자리 창도 안 나옴', !quiet.filter, quiet)
  const stage = await page.locator('.stage').boundingBox()
  await page.mouse.click(stage.x + stage.width / 2, stage.y + stage.height / 2)
  await sleep(300)
  quiet = await chrome()
  const extras = await page.evaluate(() => ({
    info: !!document.querySelector('.playback-info'),
    tags: document.querySelectorAll('.video-tags').length
  }))
  check('전체화면에서 한 번 클릭하면 조작 줄이 나옴', !quiet.idle && quiet.opacity !== '0', quiet)
  check('전체화면에서 한 번 클릭하면 재생 정보도 나옴', extras.info, extras)
  await page.mouse.move(8, 240)
  await sleep(300)
  quiet = await chrome()
  const edgeCursor = await page.evaluate(() => getComputedStyle(document.elementFromPoint(8, 240) ?? document.body).cursor)
  check('클릭 뒤에도 가장자리에 마우스만 가면 필터 창이 안 나옴', !quiet.filter, quiet)
  check('전체화면 가장자리에 크기 조절 커서가 없음', edgeCursor !== 'col-resize' && edgeCursor !== 'ew-resize', { edgeCursor })
  await page.mouse.click(8, 240)
  await sleep(300)
  quiet = await chrome()
  const playingAfterEdge = await page.evaluate(() => !window.__player.paused)
  check('클릭 뒤 왼쪽 끝을 클릭하면 필터 창이 팝업으로 나옴', quiet.filter && playingAfterEdge, { ...quiet, playingAfterEdge })
  await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2)
  await sleep(300)
  quiet = await chrome()
  check('마우스가 필터 창을 벗어나면 닫힘', !quiet.filter, quiet)
  await page.mouse.click(stage.x + stage.width / 2, stage.y + stage.height / 2)
  await sleep(200)
  await page.mouse.click(8, 240)
  await sleep(300)
  quiet = await chrome()
  check('다시 왼쪽 끝을 클릭하면 필터 창이 나옴', quiet.filter, quiet)
  await page.mouse.click(stage.x + stage.width / 2, stage.y + stage.height / 2)
  await sleep(300)
  quiet = await chrome()
  check('팝업 밖을 클릭하면 필터 창이 닫힘', !quiet.filter, quiet)
  const fsResizable = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isResizable())
  check('전체화면에서는 창 크기를 바꿀 수 없음', fsResizable === false, { fsResizable })
  await page.mouse.move(stage.x + stage.width / 2 + 30, stage.y + stage.height / 2)
  await sleep(2800)
  quiet = await chrome()
  check('클릭 뒤 마우스를 멈추면 조작 줄이 다시 숨음', quiet.idle && quiet.opacity === '0', quiet)
  await page.mouse.move(stage.x + stage.width / 2 - 20, stage.y + stage.height / 2 + 10)
  await sleep(200)
  quiet = await chrome()
  check('숨은 뒤에는 마우스를 움직여도 조작 줄이 안 나옴', quiet.idle && quiet.opacity === '0', quiet)
  await page.keyboard.press('Space')
  await sleep(2800)
  quiet = await chrome()
  const pausedFs = await page.evaluate(() => window.__player.paused)
  check('전체화면에서 일시정지해도 조작 줄이 계속 보이지 않음', pausedFs && quiet.idle && quiet.opacity === '0', { pausedFs, ...quiet })
  await page.keyboard.press('Space')
  await sleep(400)
  await page.keyboard.press('f')
  await sleep(800)
  check('F 전체화면 종료', !(await isFs()))

  // 9) 영상이 끝나면 다음 영상으로
  await setTime(59.4)
  s = await waitFor((s) => s.title === '02 MKV AC3.mkv' && !s.paused && s.t > 0.3, 10000)
  check('영상이 끝나면 다음 영상 재생', s.title === '02 MKV AC3.mkv' && !s.paused, s)

  await page.locator('.filter-slot .panel-header .text-btn').first().click()
  await page.fill('input[placeholder^="New filter name"]', 'Length')
  await page.keyboard.press('Enter')
  const lengthRow = page.locator('.filter-row[data-filter="Length"]')
  await lengthRow.waitFor()
  await lengthRow.locator('.tag-add-input').fill('very long tag name with several words')
  await page.keyboard.press('Enter')
  await lengthRow.locator('.tag-add-input').fill('NoSpacesABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')
  await page.keyboard.press('Enter')
  await page.locator('.filter-slot .panel-header .text-btn').first().click()
  await sleep(200)
  const tagStage = await page.locator('.stage').boundingBox()
  await page.mouse.click(tagStage.x + tagStage.width / 2, tagStage.y + tagStage.height / 2, { button: 'right' })
  await page.waitForSelector('.stage-menu-tag', { timeout: 2000 })
  await page.locator('.stage-menu-tag').click()
  await page.waitForSelector('.tag-dialog')
  const tagDialog = await page.evaluate(() => {
    const dialog = document.querySelector('.tag-dialog')
    const box = dialog.getBoundingClientRect()
    const measure = (label) => {
      const span = [...document.querySelectorAll('.tag-check span')].find((el) => el.textContent === label)
      if (!span) return null
      const line = parseFloat(getComputedStyle(span).lineHeight) || span.getBoundingClientRect().height
      return {
        clipped: span.scrollWidth > span.clientWidth + 1 || span.scrollHeight > span.clientHeight + 1,
        lines: span.clientHeight / line
      }
    }
    const expected = (window.innerWidth - 16) * 0.8
    return {
      sized: Math.abs(box.width - expected) <= 2 && Math.abs(box.left - (window.innerWidth - box.width) / 2) <= 2,
      width: Math.round(box.width),
      expected: Math.round(expected),
      spaced: measure('very long tag name with several words'),
      packed: measure('NoSpacesABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')
    }
  })
  check(
    '태그 선택 창이 이전 너비의 80%이고 긴 태그 글이 줄바꿈됨',
    tagDialog.sized &&
      tagDialog.spaced &&
      !tagDialog.spaced.clipped &&
      tagDialog.spaced.lines >= 1.8 &&
      tagDialog.packed &&
      !tagDialog.packed.clipped &&
      tagDialog.packed.lines >= 1.8,
    tagDialog
  )
  await page.keyboard.press('Enter')
  await page.waitForSelector('.tag-dialog', { state: 'detached' })

  const actorStage = await page.locator('.stage').boundingBox()
  await page.mouse.click(actorStage.x + actorStage.width / 2, actorStage.y + actorStage.height / 2, { button: 'right' })
  await page.waitForSelector('.stage-menu-actor', { timeout: 2000 })
  await page.locator('.stage-menu-actor').click()
  await page.waitForSelector('.actor-search-dialog')
  const actorHint = await page.locator('.actor-search-hint').innerText()
  check('재생 화면 우클릭의 배우 검색에 품번 기준 안내', actorHint.includes('Looks up the product code in the file name'), actorHint)
  await page.keyboard.press('Enter')
  await page.waitForSelector('.actor-search-dialog', { state: 'detached' })

  // 10) 재생목록 탭
  const playingTitle = (await state()).title
  await page.locator('.playlist-tab-add').click()
  await page.locator('.playlist-tab', { hasText: 'New tab' }).dblclick()
  await page.waitForSelector('.playlist-tab-name')
  await page.locator('.playlist-tab-name').fill('Drama')
  await page.keyboard.press('Enter')
  await sleep(300)
  const tabNames = await page.evaluate(() => [...document.querySelectorAll('.playlist-tab')].map((el) => el.textContent))
  check('탭을 추가하고 이름을 바꿈', tabNames.includes('Drama') && (await page.locator('.playlist-item').count()) === 0, tabNames)
  check('다른 탭을 봐도 재생은 그대로', (await state()).title === playingTitle && !(await state()).paused, await state())
  await page.locator('.playlist-tab', { hasText: 'Playlist' }).click()
  await page.waitForSelector('.playlist-item')
  check('원래 탭으로 돌아가면 목록이 다시 보임', (await page.locator('.playlist-item').count()) > 0, await page.locator('.playlist-item').count())

  const coded = join(tmpdir(), 'MIFD-627 smoke.mp4')
  copyFileSync(FILES.mp4, coded)
  appendFileSync(coded, 'actor-search-smoke')
  await app.evaluate(({ BrowserWindow }, paths) => {
    BrowserWindow.getAllWindows()[0].webContents.send('event:open-files', paths)
  }, [coded])
  await page.waitForFunction(() => document.querySelector('.titlebar-name')?.textContent === 'MIFD-627 smoke.mp4', null, { timeout: 10000 })
  const codedStage = await page.locator('.stage').boundingBox()
  await page.mouse.click(codedStage.x + codedStage.width / 2, codedStage.y + codedStage.height / 2, { button: 'right' })
  await page.waitForSelector('.stage-menu-actor', { timeout: 2000 })
  await page.locator('.stage-menu-actor').click()
  await page.waitForSelector('.actor-search-profile', { timeout: 25000 })
  const actorProfile = await page.locator('.actor-search-profile').innerText()
  const released = await page.locator('.actor-search-work').innerText()
  check(
    '품번으로 배우 이름과 프로필을 보여 줌',
    actorProfile.includes('혼조 하나') &&
      actorProfile.includes('本城はな') &&
      actorProfile.includes('Hana Honjo') &&
      actorProfile.includes('2000-10-15') &&
      actorProfile.includes('157 cm') &&
      actorProfile.includes('B80 / W59 / H90') &&
      released.includes('2025-06-13') &&
      released.includes('24'),
    { actorProfile, released }
  )
  await page.keyboard.press('Enter')
  await page.waitForSelector('.actor-search-dialog', { state: 'detached' })
  rmSync(coded, { force: true })

  const pptFile = join(tmpdir(), 'PPT-130 smoke.mp4')
  copyFileSync(FILES.mp4, pptFile)
  appendFileSync(pptFile, 'actor-search-ppt')
  await app.evaluate(({ BrowserWindow }, paths) => {
    BrowserWindow.getAllWindows()[0].webContents.send('event:open-files', paths)
  }, [pptFile])
  await page.waitForFunction(() => document.querySelector('.titlebar-name')?.textContent === 'PPT-130 smoke.mp4', null, { timeout: 10000 })
  const searchedStage = await page.locator('.stage').boundingBox()
  await page.mouse.click(searchedStage.x + searchedStage.width / 2, searchedStage.y + searchedStage.height / 2, { button: 'right' })
  await page.waitForSelector('.stage-menu-actor', { timeout: 2000 })
  await page.locator('.stage-menu-actor').click()
  await page.waitForSelector('.actor-search-profile', { timeout: 40000 })
  const searchedProfile = await page.locator('.actor-search-profile').innerText()
  const searchedReleased = await page.locator('.actor-search-work').innerText()
  check(
    'FANZA 주소가 없는 품번도 배우와 출시 일자를 보여 줌',
    searchedProfile.includes('스즈모리 레무') &&
      searchedProfile.includes('涼森れむ') &&
      searchedReleased.includes('2022-10-28') &&
      searchedReleased.includes('24'),
    { searchedProfile, searchedReleased }
  )
  await page.keyboard.press('Enter')
  await page.waitForSelector('.actor-search-dialog', { state: 'detached' })
  rmSync(pptFile, { force: true })

  // H.264+B프레임 AVI. 표시 시각이 없어도 영상 프레임이 나와야 한다
  await app.evaluate(({ BrowserWindow }, paths) => {
    BrowserWindow.getAllWindows()[0].webContents.send('event:open-files', paths)
  }, [FILES.aviH264])
  s = await waitFor((s) => s.title === '06 H264 B프레임.avi' && playing(s) && s.w === 856, 15000)
  let aviStats = null
  for (let i = 0; i < 20; i++) {
    aviStats = await page.evaluate(() => window.api.getPlaybackStats())
    if (aviStats.fps > 10) break
    await sleep(250)
  }
  check('H.264 AVI도 영상 프레임이 나옴', playing(s) && s.w === 856 && aviStats && aviStats.fps > 10, { s, aviStats })
  await shot('12-avi-h264')

  await app.evaluate(({ BrowserWindow }, paths) => {
    BrowserWindow.getAllWindows()[0].webContents.send('event:open-files', paths)
  }, [FILES.mp4])
  s = await waitFor((s) => s.src === FILES.mp4 && playing(s), 15000)
  let mp4Stats = null
  for (let i = 0; i < 20; i++) {
    mp4Stats = await page.evaluate(() => window.api.getPlaybackStats())
    if (mp4Stats.fps > 10) break
    await sleep(250)
  }
  check('AVI 다음에 연 MP4도 영상 프레임이 나옴', playing(s) && mp4Stats && mp4Stats.fps > 10, { s, mp4Stats })

  await sleep(700)
  await app.close()
  app = await electron.launch({
    cwd: join(import.meta.dirname, '..'),
    args: ['.', '--no-sandbox'],
    env: { ...process.env, VP_USER_DATA: userData }
  })
  page = await app.firstWindow()
  await page.waitForSelector('.playlist-tab')
  const savedTabs = await page.evaluate(() => [...document.querySelectorAll('.playlist-tab')].map((el) => el.textContent))
  check('다시 켜도 탭이 남아 있음', savedTabs.includes('Drama') && savedTabs.includes('Playlist'), savedTabs)
} finally {
  await app.close()
  rmSync(userData, { recursive: true, force: true })
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)

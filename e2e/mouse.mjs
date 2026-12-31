// 영상 화면의 마우스 동작(클릭/더블클릭/끌기로 창 이동, 휠 음량, Ctrl+휠 확대와 확대 화면 이동)을 실제 마우스로 확인한다.
// 창 이동은 main 프로세스가 실제 커서 위치를 따라가므로 Playwright 가상 마우스가 아닌 xdotool을 쓴다.
// 필요: X11 데스크톱(창 관리자 포함) + xdotool
// 사용법: npm run build && npm run test:e2e:mouse
import { _electron as electron } from 'playwright'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FILES, makeMedia } from './make-media.mjs'

makeMedia()
const userData = mkdtempSync(join(tmpdir(), 'sage-drag-e2e-'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const xdo = (...args) => execFileSync('xdotool', args.map(String))

const results = []
const check = (name, ok, detail) => {
  results.push({ name, ok })
  console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(detail))
}

const app = await electron.launch({
  cwd: join(import.meta.dirname, '..'),
  args: ['.', '--no-sandbox', FILES.mp4],
  env: { ...process.env, VP_USER_DATA: userData }
})
const page = await app.firstWindow()
page.on('pageerror', (e) => console.log('[pageerror]', e))
await page.waitForSelector('.video')

const win = () =>
  app.evaluate(({ BrowserWindow, screen }) => {
    const w = BrowserWindow.getAllWindows()[0]
    const d = screen.getPrimaryDisplay()
    return {
      bounds: w.getBounds(),
      fullscreen: w.isFullScreen(),
      maximized: w.isMaximized(),
      workArea: d.workArea,
      screen: d.bounds
    }
  })
const paused = () => page.evaluate(() => window.__player.paused)
const setBounds = (b) =>
  app.evaluate(({ BrowserWindow }, b) => BrowserWindow.getAllWindows()[0].setBounds(b), b)

/** 영상 화면 한가운데의 화면 좌표 */
async function stageCenter() {
  const box = await page.evaluate(() => {
    const r = document.querySelector('.stage').getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  })
  const { bounds } = await win()
  return { x: Math.round(bounds.x + box.x), y: Math.round(bounds.y + box.y) }
}

async function clickAt(p) {
  xdo('mousemove', '--sync', p.x, p.y)
  xdo('click', 1)
}

async function dblAt(p) {
  xdo('mousemove', '--sync', p.x, p.y)
  xdo('click', '--repeat', 2, '--delay', 80, 1)
}

async function drag(from, to, steps = 20) {
  xdo('mousemove', '--sync', from.x, from.y)
  xdo('mousedown', 1)
  await sleep(50)
  for (let i = 1; i <= steps; i++) {
    const x = Math.round(from.x + ((to.x - from.x) * i) / steps)
    const y = Math.round(from.y + ((to.y - from.y) * i) / steps)
    xdo('mousemove', x, y)
    await sleep(30)
  }
  await sleep(150)
  xdo('mouseup', 1)
  await sleep(600)
}

const near = (a, b, tol = 12) => Math.abs(a - b) <= tol

await page.waitForFunction(() => {
  const v = window.__player
  return !v.paused && v.currentTime > 0.3
}, null, { timeout: 20000 })

const NORMAL = { x: 200, y: 150, width: 1000, height: 600 }
await setBounds(NORMAL)
await sleep(500)

// 1. 한 번 클릭: 아무 일도 없음
let c = await stageCenter()
await clickAt(c)
await sleep(700)
check('한 번 클릭 → 아무 일도 없음(재생 유지, 전체화면 아님)', !(await paused()) && !(await win()).fullscreen, {})

// 2. 더블클릭: 일시정지 / 다시 더블클릭: 재생. 전체화면은 되지 않음
await dblAt(c)
await sleep(700)
check('더블클릭 → 일시정지', (await paused()) && !(await win()).fullscreen, {})
await dblAt(c)
await sleep(700)
check('다시 더블클릭 → 재생', !(await paused()) && !(await win()).fullscreen, {})

// Enter: 전체화면
await page.keyboard.press('Enter')
await sleep(1200)
let w = await win()
check('Enter → 전체화면, 재생 유지', w.fullscreen && !(await paused()), w)

// 3. 전체화면에서 끌기 → 전체화면과 창 위치가 그대로
c = { x: Math.round(w.screen.width / 2), y: Math.round(w.screen.height / 2) }
let to = { x: c.x + 150, y: c.y + 80 }
const fsBefore = w.bounds
await drag(c, to)
w = await win()
check(
  '전체화면에서 끌기 → 전체화면 유지, 창 이동 없음',
  w.fullscreen &&
    w.bounds.x === fsBefore.x &&
    w.bounds.y === fsBefore.y &&
    w.bounds.width === fsBefore.width &&
    w.bounds.height === fsBefore.height &&
    !(await paused()),
  { before: fsBefore, after: w.bounds, fullscreen: w.fullscreen }
)
await page.keyboard.press('Enter')
await sleep(1200)
check('Enter → 전체화면 종료', !(await win()).fullscreen)

// 4. 보통 창 끌기 → 같은 거리만큼 이동, 크기 그대로, 재생 상태 그대로
await setBounds(NORMAL)
await sleep(400)
const start = (await win()).bounds
c = await stageCenter()
await drag(c, { x: c.x - 120, y: c.y + 60 })
w = await win()
check(
  '끌기 → 창 이동, 크기·재생 유지',
  near(w.bounds.x, start.x - 120, 4) &&
    near(w.bounds.y, start.y + 60, 4) &&
    w.bounds.width === start.width &&
    w.bounds.height === start.height &&
    !(await paused()),
  { start, end: w.bounds }
)
// 여러 번 끌어도 크기가 조금씩 커지지 않는다
for (let i = 0; i < 3; i++) {
  c = await stageCenter()
  await drag(c, { x: c.x + 40, y: c.y + 20 }, 8)
}
w = await win()
check('여러 번 끌어도 크기 그대로', w.bounds.width === start.width && w.bounds.height === start.height, w.bounds)

// 5. 조금만 움직이고 떼면(5px 미만) 클릭으로 처리
const before = w.bounds
c = await stageCenter()
await drag(c, { x: c.x + 3, y: c.y + 2 }, 3)
await sleep(300)
w = await win()
check('3px 움직임은 클릭 → 아무 일도 없음, 창 그대로', !(await paused()) && w.bounds.x === before.x, w.bounds)

// 6. 왼쪽 끝에 놓기 → 왼쪽 반 화면
c = await stageCenter()
await drag(c, { x: w.screen.x, y: c.y })
w = await win()
const leftHalf = { x: w.workArea.x, width: Math.floor(w.workArea.width / 2) }
check(
  '왼쪽 끝 → 왼쪽 반 화면',
  near(w.bounds.x, leftHalf.x) && near(w.bounds.width, leftHalf.width) && near(w.bounds.height, w.workArea.height),
  { bounds: w.bounds, workArea: w.workArea }
)

// 7. 반 화면에서 끌기 → 원래 크기로
c = await stageCenter()
await drag(c, { x: c.x + 300, y: c.y })
w = await win()
check('반 화면에서 끌기 → 원래 크기', near(w.bounds.width, NORMAL.width) && near(w.bounds.height, NORMAL.height), w.bounds)

// 8. 오른쪽 끝 → 오른쪽 반 화면
c = await stageCenter()
await drag(c, { x: w.screen.x + w.screen.width - 1, y: c.y })
w = await win()
check(
  '오른쪽 끝 → 오른쪽 반 화면',
  near(w.bounds.x + w.bounds.width, w.workArea.x + w.workArea.width) &&
    near(w.bounds.width, w.workArea.width - Math.floor(w.workArea.width / 2)),
  w.bounds
)

// 9. 위쪽 끝 → 최대화
c = await stageCenter()
await drag(c, { x: c.x - 200, y: w.screen.y })
w = await win()
check('위쪽 끝 → 최대화', w.maximized, w)

// 10. 최대화 상태에서 영상을 끌어도 창이 움직이지 않는다
c = await stageCenter()
to = { x: c.x - 100, y: c.y + 100 }
const maxBefore = (await win()).bounds
await drag(c, to)
w = await win()
check(
  '최대화에서 영상 끌기 → 최대화 유지, 창 이동 없음',
  w.maximized &&
    w.bounds.x === maxBefore.x &&
    w.bounds.y === maxBefore.y &&
    w.bounds.width === maxBefore.width &&
    w.bounds.height === maxBefore.height,
  { before: maxBefore, after: w.bounds, maximized: w.maximized }
)
const title = await page.evaluate(() => {
  const r = document.querySelector('.titlebar').getBoundingClientRect()
  return { x: r.x + 80, y: r.y + r.height / 2 }
})
w = await win()
await drag(
  { x: Math.round(w.bounds.x + title.x), y: Math.round(w.bounds.y + title.y) },
  { x: Math.round(w.bounds.x + title.x + 140), y: Math.round(w.bounds.y + title.y + 80) }
)
w = await win()
check('최대화에서 제목 줄 끌기 → 창 이동', !w.maximized, w)
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].unmaximize())
await setBounds(NORMAL)
await sleep(400)
// 제목 줄 끌기 동안에는 화면이 마우스 이동을 받지 않아 조작 줄이 숨을 수 있다
c = await stageCenter()
xdo('mousemove', '--sync', c.x, c.y)
await sleep(300)

// 11. 버튼 위에서 끌면 창이 움직이지 않는다
const btn = await page.evaluate(() => {
  const r = document.querySelector('.controls button').getBoundingClientRect()
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
})
w = await win()
const btnPoint = { x: Math.round(w.bounds.x + btn.x), y: Math.round(w.bounds.y + btn.y) }
const beforeBtn = w.bounds
await drag(btnPoint, { x: btnPoint.x + 100, y: btnPoint.y - 100 })
w = await win()
check('조작 버튼에서 끌기 → 창 이동 안 함', w.bounds.x === beforeBtn.x && w.bounds.y === beforeBtn.y, { beforeBtn, after: w.bounds, btnPoint })

// 12. 탐색 바를 끌면 탐색만 하고 창은 움직이지 않으며 일시정지되지도 않는다
const bar = await page.evaluate(() => {
  const r = document.querySelector('.seekbar').getBoundingClientRect()
  return { x: r.x + r.width * 0.2, y: r.y + r.height / 2, w: r.width }
})
w = await win()
const barPoint = { x: Math.round(w.bounds.x + bar.x), y: Math.round(w.bounds.y + bar.y) }
const beforeBar = w.bounds
await drag(barPoint, { x: barPoint.x + Math.round(bar.w * 0.3), y: barPoint.y - 40 })
await sleep(300)
w = await win()
check(
  '탐색 바 끌기 → 창 이동·일시정지 없음',
  w.bounds.x === beforeBar.x && w.bounds.y === beforeBar.y && !(await paused()),
  w.bounds
)

// ---------- 화면 확대 ----------
const zoomState = () =>
  page.evaluate(() => ({ ...window.__player.zoom }))
const osdText = () => page.evaluate(() => document.querySelector('.osd')?.textContent ?? null)
const volume = () => page.evaluate(() => window.__player.volume)

// 13. 휠을 올리면 음량
await setBounds(NORMAL)
await page.evaluate(() => {
  const v = window.__player
  v.currentTime = 0
  void v.play()
  // 화면 배율 때문에 xdotool 좌표와 앱 좌표가 조금 다르므로 앱이 받은 마우스 좌표를 쓴다
  window.addEventListener('mousemove', (e) => (window.__mouse = { x: e.clientX, y: e.clientY }), true)
})
await sleep(400)
await page.keyboard.press('ArrowDown')
await page.keyboard.press('ArrowDown')
await sleep(200)
const vol0 = await volume()
c = await stageCenter()
const point = { x: c.x + 150, y: c.y }
xdo('mousemove', '--sync', point.x, point.y)
xdo('click', '--repeat', 5, '--delay', 60, 4)
await sleep(300)
let z = await zoomState()
const local = await page.evaluate(() => {
  const r = document.querySelector('.stage').getBoundingClientRect()
  return { x: window.__mouse.x - r.x, y: window.__mouse.y - r.y }
})
check('휠 올리기 → 음량, 확대 없음', (await volume()) > vol0 && z.scale === 1, { vol: await volume(), z })

// 14. Ctrl+휠은 마우스가 있는 곳을 기준으로 확대
xdo('keydown', 'ctrl')
xdo('click', '--repeat', 5, '--delay', 60, 4)
xdo('keyup', 'ctrl')
await sleep(300)
z = await zoomState()
// 확대 전 이 지점 아래에 있던 영상 위치(local)가 확대 후에도 같은 화면 위치에 있어야 한다
const underCursor = { x: (local.x - z.x) / z.scale, y: (local.y - z.y) / z.scale }
check(
  'Ctrl+휠 → 마우스 위치 기준 확대',
  z.scale > 1.2 &&
    near(underCursor.x, local.x, 4) &&
    near(underCursor.y, local.y, 4) &&
    /(확대|Zoom) \d+%/.test((await osdText()) ?? ''),
  { z, underCursor, local, osd: await osdText() }
)

// 15. 확대 중 끌기 → 창은 그대로, 화면만 끈 만큼 이동
const beforePan = (await win()).bounds
const z0 = await zoomState()
await drag(point, { x: point.x - 60, y: point.y + 40 }, 10)
z = await zoomState()
w = await win()
check(
  '확대 중 끌기 → 확대 화면 이동, 창 이동 없음, 재생 유지',
  w.bounds.x === beforePan.x &&
    w.bounds.y === beforePan.y &&
    near(z.x - z0.x, -60, 3) &&
    near(z.y - z0.y, 40, 3) &&
    !(await paused()),
  { z0, z }
)

// 16. 아무리 끌어도 영상 바깥(검은 여백)은 드러나지 않는다
for (let i = 0; i < 4; i++) await drag(point, { x: point.x + 400, y: point.y + 250 }, 10)
z = await zoomState()
const dims = await page.evaluate(() => {
  const v = window.__player
  const s = document.querySelector('.stage')
  return { vw: v.videoWidth, vh: v.videoHeight, sw: s.clientWidth, sh: s.clientHeight }
})
const fit = Math.min(dims.sw / dims.vw, dims.sh / dims.vh)
const cx = (dims.sw - dims.vw * fit) / 2
check(
  '끝까지 끌어도 영상 왼쪽 끝이 화면 왼쪽에 맞춰짐',
  near(z.x + cx * z.scale, 0, 1) && z.y <= 0.5,
  { z, cx }
)

// 17. 확대 중에도 더블클릭은 재생/일시정지
await dblAt(point)
await sleep(700)
const pausedZoomed = await paused()
await dblAt(point)
await sleep(700)
check('확대 중 더블클릭 → 일시정지/재생', pausedZoomed && !(await paused()), {})

// 18. 휠 버튼 클릭 → 원래 크기
xdo('mousemove', '--sync', point.x, point.y)
xdo('click', 2)
await sleep(300)
check('휠 버튼 클릭 → 원래 크기', (await zoomState()).scale === 1, await zoomState())

// 19. 원래 크기에서는 다시 끌면 창 이동
const beforeWin = (await win()).bounds
await drag(point, { x: point.x + 50, y: point.y + 30 }, 10)
w = await win()
check('원래 크기에서 끌기 → 창 이동', near(w.bounds.x, beforeWin.x + 50, 4) && near(w.bounds.y, beforeWin.y + 30, 4), {
  beforeWin,
  after: w.bounds
})

// 20. + / - / 0 키
await page.keyboard.press('Equal')
await sleep(150)
const plus = (await zoomState()).scale
await page.keyboard.press('NumpadAdd')
await sleep(150)
const plus2 = (await zoomState()).scale
await page.keyboard.press('Minus')
await sleep(150)
const minus = (await zoomState()).scale
await page.keyboard.press('Digit0')
await sleep(150)
check(
  '+ / - / 0 키 → 확대 125%, 156%, 축소 125%, 원래 크기',
  near(plus, 1.25, 0.001) && near(plus2, 1.5625, 0.001) && near(minus, 1.25, 0.001) && (await zoomState()).scale === 1,
  { plus, plus2, minus }
)

// 21. 조작 막대 위에서 휠은 볼륨
const ctl = await page.evaluate(() => {
  const r = document.querySelector('.controls').getBoundingClientRect()
  return { x: r.x + r.width / 2, y: r.y + r.height - 12 }
})
w = await win()
await page.keyboard.press('ArrowDown')
await page.keyboard.press('ArrowDown')
await sleep(200)
const vol1 = await volume()
xdo('mousemove', '--sync', Math.round(w.bounds.x + ctl.x), Math.round(w.bounds.y + ctl.y))
xdo('click', 4)
await sleep(300)
check('조작 막대 위 휠 → 볼륨, 확대 없음', (await volume()) > vol1 && (await zoomState()).scale === 1, {
  vol: await volume()
})

// 22. 다른 파일을 열면 원래 크기로
xdo('mousemove', '--sync', point.x, point.y)
xdo('keydown', 'ctrl')
xdo('click', '--repeat', 3, '--delay', 60, 4)
xdo('keyup', 'ctrl')
await sleep(300)
const zoomedBefore = (await zoomState()).scale
await app.evaluate(({ BrowserWindow }, paths) => {
  BrowserWindow.getAllWindows()[0].webContents.send('event:open-files', paths)
}, [FILES.mkv])
await page.waitForFunction(() => document.querySelector('.titlebar-name')?.textContent?.includes('MKV'), null, {
  timeout: 15000
})
await sleep(500)
check('다른 파일 열기 → 원래 크기', zoomedBefore > 1 && (await zoomState()).scale === 1, { zoomedBefore })

// 23. 최대화에서는 클릭하기 전에 마우스를 움직여도 조작 줄이 나오지 않음
const chrome = () =>
  page.evaluate(() => {
    const controls = document.querySelector('.controls')
    return {
      idle: !!document.querySelector('.app')?.classList.contains('idle'),
      opacity: controls ? getComputedStyle(controls).opacity : null,
      info: !!document.querySelector('.playback-info')
    }
  })
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].maximize())
await sleep(800)
w = await win()
check('최대화', w.maximized, w)
let p = await stageCenter()
xdo('mousemove', '--sync', p.x - 40, p.y)
await sleep(200)
xdo('mousemove', '--sync', p.x + 40, p.y)
await sleep(2800)
let quiet = await chrome()
check('최대화에서 마우스를 움직여도 조작 줄이 안 나옴', quiet.idle && quiet.opacity === '0', quiet)
await clickAt(p)
await sleep(300)
quiet = await chrome()
check('최대화에서 한 번 클릭하면 조작 줄과 재생 정보가 나옴', !quiet.idle && quiet.opacity !== '0' && quiet.info, quiet)
xdo('mousemove', '--sync', p.x + 20, p.y + 10)
await sleep(200)
quiet = await chrome()
check('최대화에서 클릭 뒤 마우스 이동은 조작 줄을 유지', !quiet.idle && quiet.opacity !== '0', quiet)
await sleep(2800)
quiet = await chrome()
check('최대화에서 마우스를 멈추면 조작 줄이 다시 숨음', quiet.idle && quiet.opacity === '0', quiet)
xdo('key', 'space')
await sleep(2800)
quiet = await chrome()
check(
  '최대화에서 일시정지해도 조작 줄이 계속 보이지 않음',
  (await paused()) && quiet.idle && quiet.opacity === '0',
  { paused: await paused(), ...quiet }
)
xdo('key', 'space')
await sleep(300)
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].unmaximize())
await sleep(600)
check('최대화 해제', !(await win()).maximized)

await app.close()
rmSync(userData, { recursive: true, force: true })
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)

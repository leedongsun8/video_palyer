// Windows에서 패키징된 앱을 띄워 mpv 영상이 조작 화면 뒤에 실제로 그려지는지 확인한다.
// 사용법: node e2e/windows.mjs <Sage.exe 경로>
import { _electron as electron } from 'playwright'
import { execFile, execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const require = createRequire(import.meta.url)
const ffmpeg = require('ffmpeg-static')
const exe = process.argv[2]
const OUT = join(import.meta.dirname, 'output', 'windows')
mkdirSync(OUT, { recursive: true })
const work = mkdtempSync(join(tmpdir(), 'sage-win-e2e-'))
const userData = join(work, 'data')
mkdirSync(userData)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const results = []
const check = (name, ok, detail) => {
  results.push({ name, ok })
  console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(detail))
}

const make = (name, color, codec) => {
  const file = join(work, name)
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=${color}:s=640x360:r=30:d=60`,
    '-f', 'lavfi', '-i', 'sine=frequency=440:d=60', '-c:v', codec, '-pix_fmt', 'yuv420p', '-c:a', 'aac', file])
  return file
}
const green = make('초록.mp4', '0x00ff00', 'libx264')
const red = make('빨강.mkv', '0xff0000', 'mpeg4')

const app = await electron.launch({
  executablePath: exe,
  args: [green],
  env: { ...process.env, VP_USER_DATA: userData }
})
const page = await app.firstWindow()
page.on('pageerror', (e) => console.log('[pageerror]', e))

const isGreen = ([r, g, b]) => g > 150 && r < 100 && b < 100
const isRed = ([r, g, b]) => r > 150 && g < 100 && b < 100

/** 화면 전체를 찍어 창 안의 몇 지점 색을 읽는다 */
async function capture(name, points) {
  const shot = await app.evaluate(async ({ BrowserWindow, desktopCapturer, screen }, points) => {
    const win = BrowserWindow.getAllWindows()[0]
    const d = screen.getPrimaryDisplay()
    const size = { width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) }
    const [src] = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size })
    const img = src.thumbnail
    const bmp = img.toBitmap()
    const { width } = img.getSize()
    const b = win.getContentBounds()
    const k = width / d.size.width
    const colors = points.map(([x, y]) => {
      const i = (Math.round((b.y + y) * k) * width + Math.round((b.x + x) * k)) * 4
      return [bmp[i + 2], bmp[i + 1], bmp[i]]
    })
    return { colors, png: img.toPNG().toString('base64'), bounds: b }
  }, points)
  writeFileSync(join(OUT, `${name}.png`), Buffer.from(shot.png, 'base64'))
  return shot
}

const layout = () =>
  page.evaluate(() => {
    const box = (sel) => {
      const r = document.querySelector(sel)?.getBoundingClientRect()
      return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null
    }
    return { stage: box('.stage'), filter: box('.filter-slot'), playlist: box('.playlist-slot'), w: innerWidth, h: innerHeight }
  })

async function expectVideo(name, test) {
  const l = await layout()
  const center = [l.stage.x + l.stage.w / 2, l.stage.y + l.stage.h / 2]
  const points = [center]
  if (l.filter) points.push([l.filter.x + l.filter.w / 2, l.filter.y + l.filter.h - 20])
  if (l.playlist) points.push([l.playlist.x + l.playlist.w / 2, l.playlist.y + l.playlist.h - 20])
  let shot
  for (let i = 0; i < 10; i++) {
    shot = await capture(name, points)
    if (test(shot.colors[0])) break
    await sleep(700)
  }
  check(`${name}: 영상 영역에 mpv 화면`, test(shot.colors[0]), shot.colors)
  check(`${name}: 패널이 영상을 가림`, shot.colors.slice(1).every((c) => !test(c)), shot.colors)
  return shot
}

const winCall = (fn, arg) => app.evaluate(fn, arg)

/** 창 가장자리가 크기 조절 영역으로 잡히는지 */
async function hitTest(x, y) {
  const ps = `Add-Type @"
using System; using System.Runtime.InteropServices;
public struct P { public int x; public int y; }
public class W {
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(P p);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetClassName(IntPtr h, System.Text.StringBuilder s, int n);
}
"@
$p = New-Object P; $p.x=${x}; $p.y=${y}
$h=[W]::WindowFromPoint($p); $r=[W]::GetAncestor($h,2)
$s=New-Object System.Text.StringBuilder 256; [W]::GetClassName($h,$s,256)|Out-Null
$l=[IntPtr](($p.y -shl 16) -bor ($p.x -band 0xffff))
$hit=[W]::SendMessage($r,0x84,[IntPtr]::Zero,$l)
"$($r.ToInt64()) $($s.ToString()) $($hit.ToInt64())"`
  const { stdout } = await promisify(execFile)('powershell', ['-NoProfile', '-Command', ps])
  const [root, cls, hit] = stdout.trim().split(' ')
  return { root, cls, hit: Number(hit) }
}

try {
  await page.waitForSelector('.video')
  await page.waitForFunction(() => window.__player && !window.__player.paused && window.__player.currentTime > 0.3, null, { timeout: 30000 })
  check('패키징된 앱에서 mpv 재생 시작', true, await page.evaluate(() => window.__player.src))
  const stackLog = join(userData, 'startup.log')
  let stacked = ''
  for (let i = 0; i < 20; i++) {
    stacked = existsSync(stackLog) ? readFileSync(stackLog, 'utf8') : ''
    if (/\[stack\].*mpv=1/.test(stacked)) break
    await sleep(250)
  }
  check('영상 창을 조작 화면 아래에 둠', /\[stack\].*mpv=1/.test(stacked), stacked.trim().split('\n').slice(-4))
  await winCall(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0]
    w.unmaximize()
    w.setBounds({ x: 40, y: 40, width: 900, height: 600 })
  })
  await sleep(1500)
  const normal = await expectVideo('normal', isGreen)

  const hwnd = await winCall(({ BrowserWindow }) => String(BrowserWindow.getAllWindows()[0].getNativeWindowHandle().readUInt32LE(0)))
  const outer = await winCall(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds())
  const l = await layout()
  const stageHit = await hitTest(Math.round(normal.bounds.x + l.stage.x + l.stage.w / 2), Math.round(normal.bounds.y + l.stage.y + l.stage.h / 2))
  check('영상 영역 클릭이 조작 화면으로 감', stageHit.root === hwnd && stageHit.cls.startsWith('Chrome'), { hwnd, stageHit })
  const edge = await hitTest(outer.x + outer.width - 2, outer.y + Math.round(outer.height / 2))
  const corner = await hitTest(outer.x + outer.width - 2, outer.y + outer.height - 2)
  check('창 가장자리로 크기 조절 가능', edge.hit === 11 || corner.hit === 17, { edge, corner })

  // 조작 화면이 영상 위에 그려지는지: 도움말 창이 영상 가운데를 덮는다
  await page.keyboard.press('F1')
  await sleep(700)
  const overlay = await capture('overlay', [[l.stage.x + l.stage.w / 2, l.stage.y + l.stage.h / 2]])
  check('조작 화면이 영상 위에 보임', !isGreen(overlay.colors[0]), overlay.colors)
  await page.keyboard.press('F1')
  await sleep(400)

  await page.keyboard.press('+')
  await page.keyboard.press('+')
  await sleep(800)
  await expectVideo('zoomed', isGreen)
  await page.keyboard.press('0')

  await winCall(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setBounds({ x: 20, y: 20, width: 960, height: 680 }))
  await sleep(1200)
  await expectVideo('resized', isGreen)

  const maxButton = page.locator('.window-buttons button').nth(1)
  await maxButton.click()
  await sleep(1500)
  check('창 버튼으로 최대화', await winCall(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMaximized()), null)
  await expectVideo('maximized', isGreen)
  await maxButton.click()
  await sleep(1000)
  check('창 버튼으로 이전 크기', !(await winCall(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMaximized())), null)

  await page.keyboard.press('f')
  await sleep(2000)
  const fs = await winCall(({ BrowserWindow, screen }) => ({
    win: BrowserWindow.getAllWindows()[0].getBounds(),
    screen: screen.getPrimaryDisplay().bounds
  }))
  check('전체화면', (await page.evaluate(() => window.api.isFullscreen())) && fs.win.width === fs.screen.width && fs.win.height === fs.screen.height, fs)
  await expectVideo('fullscreen', isGreen)
  // 창 버튼 자리(오른쪽 위)에 밝은 점이 없어야 한다
  await page.waitForSelector('.playback-info', { state: 'detached', timeout: 10000 }).catch(() => undefined)
  const fl = await layout()
  const captionPoints = []
  for (let x = fl.w - 130; x < fl.w - 5; x += 2) for (let y = 8; y < 30; y += 2) captionPoints.push([x, y])
  const caption = await capture('fullscreen-caption', captionPoints)
  const bright = caption.colors.filter(([r, g, b]) => r > 120 && g > 120 && b > 120).length
  check('전체화면에서 창 버튼 숨김', bright === 0, { bright })
  await page.keyboard.press('f')
  await sleep(1500)
  check('전체화면 종료', !(await page.evaluate(() => window.api.isFullscreen())), null)
  await expectVideo('windowed', isGreen)
  const wl = await layout()
  const back = []
  for (let x = wl.w - 130; x < wl.w - 5; x += 2) for (let y = 8; y < 30; y += 2) back.push([x, y])
  const captionBack = await capture('windowed-caption', back)
  const brightBack = captionBack.colors.filter(([r, g, b]) => r > 120 && g > 120 && b > 120).length
  check('창 모드에서 창 버튼 다시 보임', brightBack > 0, { brightBack })

  await winCall(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].minimize())
  await sleep(1000)
  await winCall(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].restore())
  await sleep(1500)
  await expectVideo('restored', isGreen)

  await winCall(({ BrowserWindow }, p) => BrowserWindow.getAllWindows()[0].webContents.send('event:open-files', p), [red])
  await page.waitForFunction((p) => window.__player.src === p && window.__player.currentTime > 0.3, red, { timeout: 20000 })
  await expectVideo('mkv', isRed)
  const stats = await page.evaluate(() => window.api.getPlaybackStats())
  check('재생 정보', typeof stats.cpu === 'number', stats)

  // 재생 중인 줄이 재생목록 가운데로 오는지. Linux E2E와 같은 동작을 Windows 설치본에서도 확인한다.
  await winCall(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setBounds({ x: 20, y: 20, width: 960, height: 680 }))
  const many = join(work, 'many')
  mkdirSync(many)
  for (let i = 1; i <= 30; i++) copyFileSync(green, join(many, `${String(i).padStart(2, '0')}.mp4`))
  await winCall(({ BrowserWindow }, p) => BrowserWindow.getAllWindows()[0].webContents.send('event:open-files', p), [many])
  await page.waitForFunction(() => document.querySelectorAll('.playlist-item').length >= 30, null, { timeout: 20000 })
  const target = await page.locator('.playlist-item').nth(16).locator('.playlist-name').textContent()
  await page.locator('.playlist-item').nth(16).dblclick()
  await page.waitForFunction(
    (name) => document.querySelector('.playlist-item.active .playlist-name')?.textContent === name,
    target,
    { timeout: 15000 }
  )
  await sleep(500)
  const place = await page.evaluate(() => {
    const list = document.querySelector('.playlist-list')
    const active = document.querySelector('.playlist-item.active')
    if (!list || !active) return null
    const lr = list.getBoundingClientRect()
    const ar = active.getBoundingClientRect()
    return {
      name: active.querySelector('.playlist-name')?.textContent ?? null,
      delta: Math.abs((ar.top + ar.bottom) / 2 - (lr.top + lr.bottom) / 2),
      scrollTop: list.scrollTop,
      clientHeight: list.clientHeight,
      scrollHeight: list.scrollHeight,
      visible: ar.top >= lr.top - 1 && ar.bottom <= lr.bottom + 1,
      scrollable: list.scrollHeight - list.clientHeight > 40
    }
  })
  check('재생 중인 줄이 재생목록 가운데', !!place?.scrollable && place.name === target && place.delta < 20 && place.visible, place)
  const playlistBox = (await layout()).playlist
  await capture('playlist-center', [[playlistBox.x + 20, playlistBox.y + 40]])

  const trashed = await page.evaluate((p) => window.api.trashMedia(p), red)
  check('재생 중인 파일 삭제', trashed.ok, trashed)

  const closed = new Promise((r) => app.once('close', () => r(true)))
  await page.locator('.window-close').click().catch(() => undefined)
  check('창 버튼으로 닫기', await Promise.race([closed, sleep(10000).then(() => false)]), null)
} catch (e) {
  check('예외 없이 실행', false, String(e))
  await capture('error', [[10, 10]]).catch(() => undefined)
} finally {
  await app.close().catch(() => undefined)
  await sleep(1500)
  const left = execFileSync('tasklist', ['/FI', 'IMAGENAME eq mpv.exe', '/NH']).toString()
  check('앱을 닫으면 mpv도 종료', !left.includes('mpv.exe'), left.trim())
  rmSync(work, { recursive: true, force: true })
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)

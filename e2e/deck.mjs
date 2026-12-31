// 책갈피 모아보기, 계속 랜덤(한 바퀴 중복 없음), 밑장빼기 동영상
import { _electron as electron } from 'playwright'
import { appendFileSync, copyFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FILES, makeMedia } from './make-media.mjs'

makeMedia()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const userData = mkdtempSync(join(tmpdir(), 'sage-deck-e2e-'))
const folder = mkdtempSync(join(tmpdir(), 'sage-deck-media-'))
const names = ['가.mp4', '나.mp4', '다.mp4', '라.mp4']
for (const n of names) {
  copyFileSync(FILES.mp4, join(folder, n))
  appendFileSync(join(folder, n), n)
}
const deckFile = join(folder, '밑장.mp4')
copyFileSync(FILES.mp4, deckFile)
appendFileSync(deckFile, 'deck')

const results = []
const check = (name, ok, detail) => {
  results.push({ name, ok })
  console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail))
}
let app, page
async function launch() {
  app = await electron.launch({ cwd: join(import.meta.dirname, '..'), args: ['.', '--no-sandbox'], env: { ...process.env, VP_USER_DATA: userData } })
  page = await app.firstWindow()
  page.on('pageerror', (e) => console.log('[pageerror]', e))
  await page.waitForSelector('#root > *')
}
const title = () => page.evaluate(() => document.querySelector('.titlebar-name')?.textContent)
const collapsedAll = () =>
  page.evaluate(() => document.querySelectorAll('.filter-slot.collapsed, .playlist-slot.collapsed, .bookmarks-slot.collapsed').length)

await launch()
await page.evaluate(() => window.api.setSettings({ language: 'ko', resumePlayback: true }))
await page.reload()
await page.waitForSelector('#root > *')
await app.evaluate(({ BrowserWindow }, p) => BrowserWindow.getAllWindows()[0].webContents.send('event:open-files', p), names.map((n) => join(folder, n)))
await page.waitForFunction(() => document.querySelectorAll('.playlist-item').length === 4, null, { timeout: 15000 })
await sleep(1500)

// ---------- 책갈피: 두 영상에 하나씩 ----------
await page.evaluate(() => window.__player.pause())
await page.keyboard.press('b')
await sleep(300)
await page.locator('.playlist-item').nth(1).dblclick()
await sleep(1500)
await page.evaluate(() => window.__player.pause())
await page.keyboard.press('b')
await sleep(300)
check('현재 영상 책갈피만 보임', (await page.locator('.bookmark-card').count()) === 1, null)
await page.click('.bookmark-scope button:has-text("전체 보기")')
await sleep(800)
const flat = await page.evaluate(() => ({
  groups: document.querySelectorAll('.bookmark-group').length,
  times: document.querySelectorAll('.bookmark-time').length,
  paths: [...new Set([...document.querySelectorAll('.bookmark-card')].map((c) => c.dataset.path?.split(/[\\/]/).pop()))],
  tops: [...document.querySelectorAll('.bookmark-card')].map((c) => Math.round(c.getBoundingClientRect().top))
}))
check('전체 보기: 파일명 구분 없이 가로로 나열', flat.groups === 0 && flat.times === 0 && flat.paths.length === 2 && new Set(flat.tops).size === 1, flat)
await page.click('.bookmark-sort button:has-text("파일명")')
await sleep(200)
const byName = await page.evaluate(() => [...document.querySelectorAll('.bookmark-card')].map((c) => c.dataset.path?.split(/[\\/]/).pop()))
check('전체 보기에서도 파일명순 정렬', byName.length === 2 && byName[0].localeCompare(byName[1], 'ko') <= 0, byName)
await page.click('.bookmark-sort button:has-text("시간순")')
await sleep(200)
await page.screenshot({ path: '/tmp/bm-all.png' })
const nowTitle = await title()
const other = flat.paths.find((g) => g !== nowTitle)
await page.locator(`.bookmark-card[data-path$="${other}"] .bookmark-jump`).click()
await sleep(1500)
check('다른 영상 책갈피를 누르면 그 영상으로 이동', (await title()) === other, { title: await title(), other })
await page.click('.bookmark-scope button:has-text("현재 영상")')
await sleep(300)

// ---------- 계속 랜덤: 한 바퀴 동안 중복 없음 ----------
const seenOrder = []
await page.evaluate(() => window.api.setSettings({ shuffle: 'random' }))
await page.reload()
await sleep(1500)
await sleep(1500)
for (let i = 0; i < 5; i++) {
  seenOrder.push(await title())
  await page.keyboard.press('PageDown')
  await sleep(1200)
}
check('계속 랜덤: 5번 넘기는 동안 같은 영상이 연달아 나오지 않음', seenOrder.every((v, i) => i === 0 || v !== seenOrder[i - 1]), seenOrder)
check('계속 랜덤: 네 편을 한 바퀴 도는 동안 서로 다른 영상', new Set(seenOrder.slice(0, 4)).size === 4, seenOrder)

// ---------- 밑장빼기 ----------
await page.evaluate((v) => window.api.setSettings({ deckVideo: v, shuffle: 'off' }), deckFile)
await page.reload()
await sleep(1500)
await sleep(1500)
const before = await title()
await page.keyboard.press('Escape')
await sleep(100)
await page.keyboard.press('Escape')
await sleep(1500)
check('ESC 두 번 → 밑장빼기 영상 재생', (await title()) === '밑장.mp4', await title())
check('밑장빼기 중 필터·재생목록·책갈피 모두 접힘', (await collapsedAll()) === 3, await collapsedAll())
await page.evaluate(() => {
  const v = window.__player
  v.currentTime = 20
})
await sleep(400)
await page.evaluate(() => window.__player.pause())
await sleep(400)
const deckTime = await page.evaluate(() => window.__player.currentTime)
await app.close()

// 재시작 → 밑장빼기 그대로
await launch()
await sleep(2500)
check('재시작 후에도 밑장빼기 영상', (await title()) === '밑장.mp4', await title())
check('재시작 후에도 패널 접힘', (await collapsedAll()) === 3, await collapsedAll())
const resumed = await page.evaluate(() => window.__player.currentTime)
check('밑장빼기 영상 이어보기', deckTime > 10 && resumed >= deckTime - 1.5, { deckTime, resumed })

// 마우스 좌+우 동시 → 원래 영상으로
const stage = await page.locator('.stage').boundingBox()
await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2 - 60)
await page.mouse.down({ button: 'left' })
await page.mouse.down({ button: 'right' })
await page.mouse.up({ button: 'right' })
await page.mouse.up({ button: 'left' })
await sleep(1500)
check('좌+우 클릭 → 원래 영상으로 복귀', (await title()) !== '밑장.mp4' && names.includes(await title()), { before, now: await title() })
check('복귀 후 패널 다시 펼쳐짐', (await collapsedAll()) === 0, await collapsedAll())

// 추가 지정 키
await page.evaluate(() => window.api.setSettings({ deckKey: 'F8' }))
await page.reload()
await sleep(1500)
await sleep(1200)
await page.keyboard.press('F8')
await sleep(1200)
check('추가 지정 키로 밑장빼기', (await title()) === '밑장.mp4', await title())
await page.keyboard.press('F8')
await sleep(1200)
check('추가 지정 키 다시 → 복귀', (await title()) !== '밑장.mp4', await title())

// 좌+우를 같이 누르면 우클릭 메뉴가 나오지 않고, 오른쪽만 누르면 나온다
const stage2 = await page.locator('.stage').boundingBox()
const mid = { x: stage2.x + stage2.width / 2, y: stage2.y + stage2.height / 2 - 60 }
await page.mouse.move(mid.x, mid.y)
await page.mouse.down({ button: 'right' })
await page.mouse.down({ button: 'left' })
await page.mouse.up({ button: 'left' })
await page.mouse.up({ button: 'right' })
await sleep(500)
check('우+좌로 밑장빼기해도 우클릭 메뉴 없음', (await title()) === '밑장.mp4' && (await page.locator('.menu').count()) === 0, { title: await title(), menus: await page.locator('.menu').count() })
await page.mouse.down({ button: 'left' })
await page.mouse.down({ button: 'right' })
await page.mouse.up({ button: 'right' })
await page.mouse.up({ button: 'left' })
await sleep(500)
check('좌+우로 돌아와도 우클릭 메뉴 없음', (await title()) !== '밑장.mp4' && (await page.locator('.menu').count()) === 0, { title: await title(), menus: await page.locator('.menu').count() })
await page.mouse.click(mid.x, mid.y, { button: 'right' })
await sleep(450)
check('오른쪽만 누르면 우클릭 메뉴', (await page.locator('.menu').count()) === 1, await page.locator('.menu').count())
await page.mouse.click(mid.x, mid.y)
await sleep(300)

const markPath = await page.evaluate(() => document.querySelector('.playlist-item.active, .playlist-item')?.getAttribute('title') || '')
const marksBefore = await page.evaluate(async () => {
  const saved = await window.api.getPlaylist()
  const tab = saved.tabs.find((item) => item.id === saved.playingId) ?? saved.tabs[0]
  const path = tab?.paths[tab.current]
  return { path, count: path ? (await window.api.getBookmarks(path)).length : -1 }
})
const bar = await page.locator('.seekbar').boundingBox()
await page.mouse.move(bar.x + bar.width * 0.4, bar.y + bar.height / 2)
await page.mouse.down({ button: 'left' })
await page.mouse.down({ button: 'right' })
await page.mouse.up({ button: 'right' })
await page.mouse.up({ button: 'left' })
await sleep(600)
if ((await title()) === '밑장.mp4') {
  await page.keyboard.press('F8')
  await sleep(800)
}
const marksAfter = marksBefore.path ? await page.evaluate((p) => window.api.getBookmarks(p).then((list) => list.length), marksBefore.path) : -1
check('진행바에서 좌+우를 눌러도 책갈피가 늘지 않음', marksBefore.count >= 0 && marksAfter === marksBefore.count, { marksBefore, marksAfter, markPath, title: await title() })

// 밑장빼기 전체화면에서는 가장자리 창이 나오지 않음
await page.keyboard.press('f')
await sleep(600)
await page.mouse.click(400, 200)
await sleep(200)
await page.mouse.click(8, 200)
await sleep(400)
check('전체화면 왼쪽 끝 클릭 → 필터 창', (await page.locator('.filter-slot').count()) === 1, await page.locator('.filter-slot').count())
await page.mouse.move(400, 200)
await sleep(300)
await page.keyboard.press('F8')
await sleep(1000)
await page.mouse.click(400, 200)
await sleep(200)
await page.mouse.click(8, 200)
await sleep(400)
await page.mouse.click((await page.evaluate(() => window.innerWidth)) - 8, 200)
await sleep(400)
await page.mouse.click(400, (await page.evaluate(() => window.innerHeight)) - 8)
await sleep(400)
const edgeHidden = await page.evaluate(() => ({
  filter: document.querySelectorAll('.filter-slot').length,
  playlist: document.querySelectorAll('.playlist-slot').length,
  bookmarks: document.querySelectorAll('.bookmarks-slot').length
}))
check('밑장빼기 전체화면에서는 가장자리 창이 안 나옴', edgeHidden.filter + edgeHidden.playlist + edgeHidden.bookmarks === 0, edgeHidden)
await page.keyboard.press('F8')
await sleep(1000)
await page.mouse.click(400, 200)
await sleep(200)
await page.mouse.click(8, 200)
await sleep(400)
check('밑장빼기에서 나오면 가장자리 클릭으로 창이 다시 나옴', (await page.locator('.filter-slot').count()) === 1, await page.locator('.filter-slot').count())
await page.keyboard.press('f')
await sleep(500)

// 영상 미지정이면 최소화(잠금)
await page.evaluate(() => window.api.setSettings({ deckVideo: null }))
await page.reload()
await sleep(1500)
await sleep(1000)
await page.keyboard.press('F8')
await sleep(800)
check('영상 미지정 시 원래 영상 유지', (await title()) !== '밑장.mp4', await title())
await app.close()

const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)

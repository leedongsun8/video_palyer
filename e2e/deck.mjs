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
await page.evaluate(() => document.querySelector('video').pause())
await page.keyboard.press('b')
await sleep(300)
await page.locator('.playlist-item').nth(1).dblclick()
await sleep(1500)
await page.evaluate(() => document.querySelector('video').pause())
await page.keyboard.press('b')
await sleep(300)
check('현재 영상 책갈피만 보임', (await page.locator('.bookmark-card').count()) === 1, null)
await page.click('.bookmark-scope button:has-text("전체 보기")')
await sleep(800)
const groups = await page.evaluate(() => [...document.querySelectorAll('.bookmark-group')].map((g) => g.dataset.name))
check('전체 보기: 영상별로 묶어서 표시', groups.length === 2, groups)
const stacked = await page.evaluate(() => {
  const groups = [...document.querySelectorAll('.bookmark-group')]
  if (groups.length < 2) return null
  const a = groups[0].getBoundingClientRect()
  const b = groups[1].getBoundingClientRect()
  return { firstBottom: Math.round(a.bottom), secondTop: Math.round(b.top) }
})
check('전체 보기: 영상 묶음이 위에서 아래로', !!stacked && stacked.secondTop >= stacked.firstBottom - 1, stacked)
await page.screenshot({ path: '/tmp/bm-all.png' })
const nowTitle = await title()
const other = groups.find((g) => g !== nowTitle)
await page.locator(`.bookmark-group[data-name="${other}"] .bookmark-jump`).click()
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
  const v = document.querySelector('video')
  v.currentTime = 20
})
await sleep(400)
await page.evaluate(() => document.querySelector('video').pause())
await sleep(400)
const deckTime = await page.evaluate(() => document.querySelector('video').currentTime)
await app.close()

// 재시작 → 밑장빼기 그대로
await launch()
await sleep(2500)
check('재시작 후에도 밑장빼기 영상', (await title()) === '밑장.mp4', await title())
check('재시작 후에도 패널 접힘', (await collapsedAll()) === 3, await collapsedAll())
const resumed = await page.evaluate(() => document.querySelector('video').currentTime)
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

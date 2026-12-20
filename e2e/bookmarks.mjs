// 책갈피: B 키 / 진행바 우클릭으로 추가, 진행바 표시, 눌러서 이동, 삭제, 파일 이름을 바꿔도 유지
import { _electron as electron } from 'playwright'
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, renameSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FILES, makeMedia } from './make-media.mjs'

makeMedia()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const userData = mkdtempSync(join(tmpdir(), 'sage-bm-e2e-'))
const folder = mkdtempSync(join(tmpdir(), 'sage-bm-media-'))
mkdirSync(folder, { recursive: true })
const video = join(folder, '책갈피.mp4')
copyFileSync(FILES.mp4, video)
appendFileSync(video, 'bookmark-test')

const results = []
const check = (name, ok, detail) => {
  results.push({ name, ok })
  console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail))
}

const app = await electron.launch({
  cwd: join(import.meta.dirname, '..'),
  args: ['.', '--no-sandbox'],
  env: { ...process.env, VP_USER_DATA: userData }
})
const page = await app.firstWindow()
page.on('pageerror', (e) => console.log('[pageerror]', e))
await page.waitForSelector('#root > *')
await page.evaluate(() => window.api.setSettings({ language: 'ko', resumePlayback: false }))
const open = (p) =>
  app.evaluate(({ BrowserWindow }, paths) => {
    BrowserWindow.getAllWindows()[0].webContents.send('event:open-files', paths)
  }, [p])
const cards = () => page.evaluate(() => [...document.querySelectorAll('.bookmark-card')].map((c) => c.querySelector('.bookmark-time')?.textContent))
const currentTime = () => page.evaluate(() => document.querySelector('video').currentTime)

await open(video)
await page.waitForSelector('video')
for (let i = 0; i < 40 && !((await currentTime()) > 0.5); i++) await sleep(250)

// 1) B 키로 현재 위치 추가
await page.evaluate(() => document.querySelector('video').pause())
await page.keyboard.press('b')
await sleep(400)
let list = await cards()
check('B 키로 책갈피 추가', list.length === 1, list)
check('진행바에 책갈피 표시', (await page.locator('.seekbar-bookmark').count()) === 1, null)

// 2) 진행바 우클릭으로 그 위치에 추가
const bar = await page.locator('.seekbar').boundingBox()
await page.mouse.click(bar.x + bar.width * 0.75, bar.y + bar.height / 2, { button: 'right' })
await sleep(400)
list = await cards()
check('진행바 우클릭으로 책갈피 추가', list.length === 2, list)

// 3) 거의 같은 위치는 중복 추가하지 않음
await page.evaluate(() => document.querySelector('video').pause())
await page.keyboard.press('b')
await sleep(150)
await page.keyboard.press('b')
await sleep(300)
check('같은 근처는 중복 추가 안 함', (await cards()).length === 2, await cards())

// 4) 미리보기 그림이 보임
await page.waitForFunction(() => !!document.querySelector('.bookmark-thumb img'), null, { timeout: 10000 }).catch(() => undefined)
check('책갈피에 미리보기 그림', (await page.locator('.bookmark-thumb img').count()) >= 1, null)

// 5) 눌러서 그 위치로 이동
const second = await page.locator('.bookmark-card').nth(1).getAttribute('data-time')
await page.locator('.bookmark-card').nth(0).locator('.bookmark-jump').click()
await sleep(800)
const first = Number(await page.locator('.bookmark-card').nth(0).getAttribute('data-time'))
const now = await currentTime()
check('책갈피를 누르면 그 위치로 이동', Math.abs(now - first) < 3 && Number(second) > first, { now, first, second })

// 6) 파일을 옮기고 이름을 바꿔도 책갈피 유지
const moved = join(folder, '이름바꿈.mp4')
await page.evaluate(() => window.api.setSettings({ language: 'ko' }))
await app.close()
renameSync(video, moved)
const app2 = await electron.launch({ cwd: join(import.meta.dirname, '..'), args: ['.', '--no-sandbox'], env: { ...process.env, VP_USER_DATA: userData } })
const page2 = await app2.firstWindow()
await page2.waitForSelector('#root > *')
await app2.evaluate(({ BrowserWindow }, paths) => {
  BrowserWindow.getAllWindows()[0].webContents.send('event:open-files', paths)
}, [moved])
for (let i = 0; i < 40 && (await page2.locator('.bookmark-card').count()) < 2; i++) await sleep(250)
check('이름을 바꿔도 책갈피 유지(영상 지문)', (await page2.locator('.bookmark-card').count()) === 2, await page2.locator('.bookmark-card').count())

// 7) 마우스를 올리면 나오는 X로 삭제
await page2.locator('.bookmark-card').nth(0).hover()
await page2.locator('.bookmark-card').nth(0).locator('.bookmark-remove').click()
await sleep(400)
check('X 버튼으로 책갈피 삭제', (await page2.locator('.bookmark-card').count()) === 1, await page2.locator('.bookmark-card').count())
await app2.close()

const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)

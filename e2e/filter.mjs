// 필터 / 태그 / 5영역 레이아웃
import { _electron as electron } from 'playwright'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FILES, makeMedia } from './make-media.mjs'

makeMedia()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const userData = mkdtempSync(join(tmpdir(), 'sage-filter-e2e-'))
const folder = mkdtempSync(join(tmpdir(), 'sage-filter-media-'))
const NAMES = ['가.mp4', '나.mp4', '다.mp4']
for (const n of NAMES) copyFileSync(FILES.mp4, join(folder, n))

const results = []
const check = (name, ok, detail) => {
  results.push({ name, ok })
  console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail))
}

let app, page
async function launch() {
  app = await electron.launch({
    cwd: join(import.meta.dirname, '..'),
    args: ['.', '--no-sandbox'],
    env: { ...process.env, VP_USER_DATA: userData }
  })
  page = await app.firstWindow()
  page.on('pageerror', (e) => console.log('[pageerror]', e))
  await page.waitForSelector('.filter-slot')
  await page.evaluate(() => window.api.setSettings({ language: 'ko' }))
  await page.reload()
  await page.waitForSelector('.filter-slot')
}
const openFolder = () =>
  app.evaluate(({ BrowserWindow }, paths) => {
    BrowserWindow.getAllWindows()[0].webContents.send('event:open-files', paths)
  }, [folder])
const state = () =>
  page.evaluate(() => ({
    title: document.querySelector('.titlebar-name')?.textContent ?? null,
    items: [...document.querySelectorAll('.playlist-item .playlist-name')].map((e) => e.textContent),
    filterOpen: !!document.querySelector('.filter-slot:not(.collapsed) .filter-body'),
    bookmarksOpen: !!document.querySelector('.bookmarks-slot:not(.collapsed) .bookmarks-placeholder'),
    playlistOpen: !!document.querySelector('.playlist-slot:not(.collapsed) .playlist-list, .playlist-slot:not(.collapsed) .playlist-empty'),
    tags: [...document.querySelectorAll('.video-tags .tag-chip.on')].map((e) => e.textContent),
    empty: document.querySelector('.playlist-empty')?.textContent ?? null
  }))

await launch()
let s = await state()
check('왼쪽 필터 / 아래 책갈피 영역이 보임', s.filterOpen && s.bookmarksOpen, s)

// 패널 접어도 슬롯(자리)은 남는다
const widths = await page.evaluate(() => {
  const filter = document.querySelector('.filter-slot').getBoundingClientRect()
  const stage = document.querySelector('.stage').getBoundingClientRect()
  return { filterW: filter.width, stageW: stage.width }
})
await page.click('.filter-slot .text-btn')
await sleep(300)
const widths2 = await page.evaluate(() => {
  const filter = document.querySelector('.filter-slot').getBoundingClientRect()
  const stage = document.querySelector('.stage').getBoundingClientRect()
  return { filterW: filter.width, stageW: stage.width, collapsed: document.querySelector('.filter-slot').classList.contains('collapsed') }
})
check(
  '필터 접어도 너비·재생화면 크기 유지',
  widths2.collapsed && Math.abs(widths2.filterW - widths.filterW) < 2 && Math.abs(widths2.stageW - widths.stageW) < 2,
  { widths, widths2 }
)
await page.click('.slot-reopen.vertical')
await sleep(200)

await openFolder()
await page.waitForSelector('.playlist-item')
await page.waitForFunction(() => !!document.querySelector('video')?.src)
await sleep(500)

// 태그/필터 만들기
await page.fill('input[placeholder="태그 이름"]', '선호')
await page.click('button[title="태그 추가"]')
await page.fill('input[placeholder="태그 이름"]', '액션')
await page.click('button[title="태그 추가"]')
await page.fill('input[placeholder="필터 이름"]', '선호만')
await page.click('button[title="필터 추가"]')
await sleep(300)
// 필터 추가 직후 태그 고르는 칸이 열린다
await page.locator('.filter-tag-pick .tag-chip', { hasText: '선호' }).click()
await sleep(200)

s = await state()
const playing = s.title
check('영상 재생 중', !!playing && NAMES.includes(playing), s)

// 현재 영상에 태그 (버튼은 항상 보임). 필터 패널과 겹칠 수 있어 JS로 클릭한다.
await page.waitForSelector('.video-tags .tag-edit-btn', { timeout: 5000 })
await page.evaluate(() => document.querySelector('.video-tags .tag-edit-btn').click())
await sleep(200)
await page.evaluate(() => {
  const chip = [...document.querySelectorAll('.video-tags-picker .tag-chip')].find((e) =>
    e.textContent.includes('선호')
  )
  chip?.click()
})
await sleep(400)
s = await state()
check('재생 화면에 태그 칩이 보임', s.tags.includes('선호'), s)

const sidecar = join(folder, `${playing}.sage-tags.json`)
check('사이드카 파일에 태그 저장', existsSync(sidecar) && readFileSync(sidecar, 'utf8').includes('선호'), sidecar)

// 필터 적용 → 태그 없는 영상은 목록에서 빠짐
await page.locator('.filter-item', { hasText: '선호만' }).locator('input[type="checkbox"]').check()
await sleep(400)
s = await state()
check('필터 적용 시 태그 있는 영상만 목록에', s.items.length === 1 && s.items[0] === playing, s)

await page.click('.filter-chip', { hasText: '전체' })
await sleep(300)
s = await state()
check('전체 → 목록 복구', s.items.length === 3, s)

// 재생목록 오른쪽 클릭으로 태그
await page.locator('.playlist-item', { hasText: '나.mp4' }).click({ button: 'right' })
await sleep(200)
await page.locator('.menu-item', { hasText: '액션' }).click()
await sleep(400)
check('재생목록 메뉴로 태그 → 사이드카', existsSync(join(folder, '나.mp4.sage-tags.json')), null)

// AND/OR 모드 버튼 존재
check(
  '하나라도/전부 모드 전환 가능',
  (await page.locator('.filter-mode button', { hasText: '하나라도' }).count()) === 1 &&
    (await page.locator('.filter-mode button', { hasText: '전부' }).count()) === 1,
  null
)

await app.close()
rmSync(userData, { recursive: true, force: true })
rmSync(folder, { recursive: true, force: true })
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)

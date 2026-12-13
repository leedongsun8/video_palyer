// 재생목록 위쪽 겹침 / 비밀번호 잠금 / ESC 최소화 / 태그 저장(영상 지문, 사이드카 이전)
import { _electron as electron } from 'playwright'
import {
  appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FILES, makeMedia } from './make-media.mjs'

makeMedia()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const userData = mkdtempSync(join(tmpdir(), 'sage-sec-e2e-'))
const folder = mkdtempSync(join(tmpdir(), 'sage-sec-media-'))
const other = mkdtempSync(join(tmpdir(), 'sage-sec-other-'))
const OUT = join(import.meta.dirname, 'output')
mkdirSync(OUT, { recursive: true })
for (const n of ['가.mp4', '나.mp4']) {
  copyFileSync(FILES.mp4, join(folder, n))
  appendFileSync(join(folder, n), n)
}

// 예전 버전이 만든 영상 옆 태그 파일 (가.mp4)
writeFileSync(
  join(folder, '가.mp4.sage-tags.json'),
  JSON.stringify({ version: 2, tags: [{ filter: '국적', name: '일본' }] })
)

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
  await page.waitForSelector('#root > *')
}
const openFolder = () =>
  app.evaluate(({ BrowserWindow }, paths) => {
    BrowserWindow.getAllWindows()[0].webContents.send('event:open-files', paths)
  }, [folder])
const tagsOf = () =>
  page.evaluate(() => ({
    chips: [...document.querySelectorAll('.filter-row .tag-chip')].map((e) => e.textContent)
  }))

// ---------- 1. 재생목록 머리글이 제목 줄(창 버튼)과 겹치지 않음 ----------
await launch()
await page.waitForSelector('.playlist-slot')
await page.evaluate(() => window.api.setSettings({ language: 'ko' }))
await page.reload()
await page.waitForSelector('.playlist-slot')
const geo = await page.evaluate(() => {
  const header = document.querySelector('.playlist-slot .panel-header, .playlist-slot .playlist-header')
  const filterHeader = document.querySelector('.filter-slot .panel-header')
  const titleH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--titlebar-h')) || 36
  return { playlistTop: header.getBoundingClientRect().top, filterTop: filterHeader.getBoundingClientRect().top, titleH }
})
await page.screenshot({ path: join(OUT, '19-playlist-top.png'), clip: { x: 640, y: 0, width: 640, height: 120 } })
check(
  '재생목록 머리글이 제목 줄 아래에서 시작(겹치지 않음)',
  geo.playlistTop >= geo.titleH - 0.5 && Math.abs(geo.playlistTop - geo.filterTop) < 1,
  geo
)

// ---------- 2. 태그: 영상 옆 파일을 앱으로 옮기고 지움 ----------
await page.evaluate(() => window.api.setFilterCatalog({
  version: 2, filters: [{ id: 'f1', name: '국적', tags: [{ id: 't1', name: '일본' }, { id: 't2', name: '한국' }] }],
  activeTagIds: [], matchMode: 'grouped'
}))
await page.reload()
await page.waitForSelector('.playlist-slot')
await openFolder()
await page.waitForSelector('.playlist-item')
await sleep(1200)
check('예전 영상 옆 태그 파일은 옮긴 뒤 지워짐', !existsSync(join(folder, '가.mp4.sage-tags.json')), readdirSync(folder))
const migrated = await page.evaluate(async (p) => (await window.api.syncTagsForPaths([p])).tagsByPath[p], join(folder, '가.mp4'))
check('옮긴 태그가 앱에 남아 있음', JSON.stringify(migrated) === JSON.stringify(['t1']), migrated)

// 파일을 다른 폴더로 옮기고 이름을 바꿔도 태그가 따라옴
await page.evaluate((p) => window.api.setVideoTags(p, ['t2']), join(folder, '나.mp4'))
renameSync(join(folder, '나.mp4'), join(other, '이동한 파일.mp4'))
const moved = await page.evaluate(async (p) => (await window.api.syncTagsForPaths([p])).tagsByPath[p], join(other, '이동한 파일.mp4'))
check('파일을 옮기고 이름을 바꿔도 태그 유지', JSON.stringify(moved) === JSON.stringify(['t2']), moved)

// ---------- 3. 비밀번호 설정(설정 메뉴) ----------
await page.waitForSelector('.controls')
await page.click('.controls button[title="설정"]')
await page.locator('.menu-item', { hasText: '비밀번호 설정' }).click()
await page.waitForSelector('.password-dialog')
const fields = page.locator('.password-dialog input')
await fields.nth(0).fill('abc')
await fields.nth(1).fill('abc')
await page.click('.password-dialog button[type=submit]')
check('너무 짧은 비밀번호 거부', (await page.locator('.password-error').textContent()).includes('4자'), null)
await fields.nth(0).fill('sage1234')
await fields.nth(1).fill('sage1235')
await page.click('.password-dialog button[type=submit]')
check('확인 칸이 다르면 거부', (await page.locator('.password-error').textContent()).includes('다릅니다'), null)
await fields.nth(1).fill('sage1234')
await page.click('.password-dialog button[type=submit]')
await sleep(500)
check('비밀번호 설정됨', (await page.evaluate(() => window.api.getLockStatus())).enabled === true, null)
check('설정 직후에는 잠기지 않음', (await page.locator('.lock-screen').count()) === 0, null)
const stored = readFileSync(join(userData, 'lock.json'), 'utf8')
check('비밀번호 평문은 저장되지 않음', !stored.includes('sage1234'), stored)
await sleep(700)

// ---------- 4. 다시 실행하면 비밀번호부터 ----------
await app.close()
await launch()
await page.waitForSelector('.lock-screen')
const hidden = await page.evaluate(() => ({
  hasPlaylist: !!document.querySelector('.playlist-slot'),
  hasStage: !!document.querySelector('.stage')
}))
check('실행 시 잠금 화면만 보이고 재생목록/영상은 없음', !hidden.hasPlaylist && !hidden.hasStage, hidden)
await page.screenshot({ path: join(OUT, '20-lock-screen.png') })
await page.fill('.lock-input', 'wrong-one')
await page.keyboard.press('Enter')
await page.waitForSelector('.lock-error:not(:empty)')
check('틀린 비밀번호 거부', (await page.locator('.lock-error').textContent()).includes('틀렸'), null)
check('틀리면 여전히 잠김', (await page.locator('.playlist-slot').count()) === 0, null)
await page.fill('.lock-input', 'sage1234')
await page.keyboard.press('Enter')
await page.waitForSelector('.playlist-slot')
check('맞는 비밀번호로 열림', (await page.locator('.lock-screen').count()) === 0, null)
await sleep(1000)

// ---------- 5. ESC → 일시정지 + 최소화 + 다시 잠김 ----------
await openFolder()
await page.waitForSelector('.playlist-item')
await page.locator('.playlist-item').first().dblclick()
await page.waitForFunction(() => {
  const v = document.querySelector('video')
  return v && !v.paused && v.currentTime > 0.2
}, null, { timeout: 15000 })
await page.keyboard.press('Escape')
await page.waitForSelector('.lock-screen')
const afterEsc = await page.evaluate(() => ({ paused: document.querySelector('video').paused }))
check('ESC → 재생 일시정지', afterEsc.paused === true, afterEsc)
check('ESC → 다시 잠금 화면', (await page.locator('.lock-screen').count()) === 1, null)
const minimized = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMinimized())
console.log('info: isMinimized =', minimized, '(창 관리자가 없는 가상 화면에서는 false일 수 있음)')
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].restore())
await page.waitForSelector('.lock-input')
await page.keyboard.press('Space')
await sleep(300)
check('잠긴 동안 스페이스로 재생되지 않음', (await page.evaluate(() => document.querySelector('video').paused)) === true, null)
await page.fill('.lock-input', 'sage1234')
await page.keyboard.press('Enter')
await page.waitForSelector('.lock-screen', { state: 'detached' })
check('다시 열면 같은 화면(재생 목록 유지)', (await page.locator('.playlist-item').count()) >= 1, null)

// ESC는 전체화면/팝업 중에도 최소화
await page.locator('.playlist-item').first().click({ button: 'right' })
await page.locator('.menu-item', { hasText: '태그 추가' }).click()
await page.waitForSelector('.tag-dialog')
await page.keyboard.press('Escape')
await page.waitForSelector('.lock-screen')
check('팝업이 떠 있어도 ESC로 최소화(잠김)', true, null)
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].restore())
await page.fill('.lock-input', 'sage1234')
await page.keyboard.press('Enter')
await page.waitForSelector('.lock-screen', { state: 'detached' })
await page.keyboard.press('Enter')
await sleep(200)

// ---------- 6. 비밀번호 변경 / 해제 ----------
await page.click('.controls button[title="설정"]')
await page.locator('.menu-item', { hasText: '비밀번호 해제' }).click()
await page.waitForSelector('.password-dialog')
await page.locator('.password-dialog input').first().fill('nope-nope')
await page.click('.password-dialog button[type=submit]')
await page.waitForSelector('.password-error:not(:empty)')
check('해제할 때 현재 비밀번호가 틀리면 거부', (await page.evaluate(() => window.api.getLockStatus())).enabled === true, null)
await page.locator('.password-dialog input').first().fill('sage1234')
await page.click('.password-dialog button[type=submit]')
await sleep(500)
check('비밀번호 해제됨', (await page.evaluate(() => window.api.getLockStatus())).enabled === false, null)
await page.screenshot({ path: join(OUT, '21-security-menu.png') })

// 비밀번호 없을 때 ESC는 일시정지 후 최소화만 (잠금 화면 없음)
await page.keyboard.press('Escape')
await sleep(500)
check('비밀번호가 없으면 ESC 후에도 잠금 화면 없음', (await page.locator('.lock-screen').count()) === 0, null)

// ---------- 7. 자동 백업 ----------
await app.close()
await launch()
await page.waitForSelector('.playlist-slot')
await sleep(500)
const backups = existsSync(join(userData, 'backups')) ? readdirSync(join(userData, 'backups')) : []
check('실행 시 자동 백업 파일 생성', backups.some((n) => /^sage-auto-\d{4}-\d{2}-\d{2}\.json$/.test(n)), backups)
const backup = JSON.parse(readFileSync(join(userData, 'backups', backups[0]), 'utf8'))
check('백업에 필터와 영상 태그가 들어 있음', backup.catalog.filters.length === 1 && Object.keys(backup.tags).length === 2, backup)

await app.close()
for (const d of [userData, folder, other]) rmSync(d, { recursive: true, force: true })
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)

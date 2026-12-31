// 랜덤 재생(안 본 것만 / 계속 랜덤)과 영상 삭제(휴지통)를 실제 앱으로 확인한다.
// 사용법: npm run build && npm run test:e2e:playlist
//   DEMO_DELAY=1500 → 녹화해서 보여줄 때 단계마다 잠깐 멈춤(ms)
import { _electron as electron } from 'playwright'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { FILES, makeMedia } from './make-media.mjs'

makeMedia()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const DEMO_DELAY = Number(process.env.DEMO_DELAY ?? 0)
const demoPause = () => (DEMO_DELAY ? sleep(DEMO_DELAY) : undefined)
const userData = mkdtempSync(join(tmpdir(), 'sage-playlist-e2e-'))
const folder = mkdtempSync(join(tmpdir(), 'sage-playlist-media-'))
const NAMES = ['가.mp4', '나.mp4', '다.mp4', '라.mp4']
for (const n of NAMES) copyFileSync(FILES.mp4, join(folder, n))
writeFileSync(join(folder, '다.srt'), '1\n00:00:00,000 --> 00:00:05,000\n자막\n')

const results = []
const check = (name, ok, detail) => {
  results.push({ name, ok })
  console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail))
}

let app
let page
async function launch() {
  app = await electron.launch({
    cwd: join(import.meta.dirname, '..'),
    args: ['.', '--no-sandbox'],
    env: { ...process.env, VP_USER_DATA: userData }
  })
  page = await app.firstWindow()
  page.on('pageerror', (e) => console.log('[pageerror]', e))
  await page.waitForSelector('.playlist')
}
const setSettings = async (patch) => {
  await page.evaluate((p) => window.api.setSettings(p), patch)
  await page.reload()
  await page.waitForSelector('.playlist')
}
const openFolder = () =>
  app.evaluate(({ BrowserWindow }, paths) => {
    BrowserWindow.getAllWindows()[0].webContents.send('event:open-files', paths)
  }, [folder])
const state = () =>
  page.evaluate(() => ({
    title: document.querySelector('.titlebar-name')?.textContent ?? null,
    items: [...document.querySelectorAll('.playlist-item .playlist-name')].map((e) => e.textContent),
    seen: [...document.querySelectorAll('.playlist-item.seen .playlist-name')].map((e) => e.textContent),
    osd: document.querySelector('.osd')?.textContent ?? null,
    dialog: document.querySelector('.delete-dialog')?.textContent ?? null,
    paused: window.__player.paused,
    t: window.__player.currentTime
  }))
async function waitTitle(pred, timeout = 10000) {
  const start = Date.now()
  let s
  while (Date.now() - start < timeout) {
    s = await state()
    if (s.title && NAMES.includes(s.title) && pred(s)) return s
    await sleep(150)
  }
  return s
}
async function next() {
  await demoPause()
  const before = (await state()).title
  await page.keyboard.press('PageDown')
  return waitTitle((s) => s.title !== before)
}

await launch()
await setSettings({ language: 'ko', shuffle: 'unseen' })

// 1. 안 본 것만: 폴더를 열면 랜덤으로 시작하고, 4개를 한 번씩 다 본다
await openFolder()
let s = await waitTitle(() => true)
await page.waitForFunction(() => document.querySelectorAll('.playlist-duration').length === 4, null, { timeout: 15000 }).catch(() => undefined)
const durations = await page.evaluate(() => [...document.querySelectorAll('.playlist-item')].map((row) => ({
  name: row.querySelector('.playlist-name')?.textContent,
  duration: row.querySelector('.playlist-duration')?.textContent
})))
check('재생목록 파일명 뒤에 영상 시간', durations.length === 4 && durations.every((row) => row.duration === '01:00'), durations)
const sizes = await page.evaluate(() => [...document.querySelectorAll('.playlist-item')].map((row) => ({
  name: row.querySelector('.playlist-name')?.textContent,
  size: row.querySelector('.playlist-size')?.textContent,
  duration: row.querySelector('.playlist-duration')?.textContent
})))
check(
  '시간 앞에 파일 용량',
  sizes.length === 4 && sizes.every((row) => /^\d+(\.\d+)? (B|KB|MB|GB)$/.test(row.size ?? '') && row.duration === '01:00'),
  sizes
)
const nowPlaying = await page.evaluate(() => {
  const active = document.querySelector('.playlist-item.active')
  const others = [...document.querySelectorAll('.playlist-item:not(.active)')]
  return {
    name: active?.querySelector('.playlist-name')?.textContent ?? null,
    icon: !!active?.querySelector('.playlist-now-icon'),
    bg: active ? getComputedStyle(active).backgroundColor : null,
    otherIcons: others.filter((row) => row.querySelector('.playlist-now-icon')).length
  }
})
check(
  '재생 중인 줄에 재생 표시와 진한 배경',
  nowPlaying.name === (await state()).title && nowPlaying.icon && nowPlaying.otherIcons === 0 && nowPlaying.bg !== 'rgba(0, 0, 0, 0)',
  nowPlaying
)
const order = [s.title]
for (let i = 0; i < 3; i++) order.push((await next()).title)
check('안 본 것만 → 4개를 겹치지 않고 한 번씩', new Set(order).size === 4, order)
s = await state()
check('본 항목은 흐리게 표시', s.seen.length === 3 && !s.seen.includes(s.title), s.seen)

// 2. 다 보면 알림 후 처음부터 다시
await page.keyboard.press('PageDown')
s = await waitTitle((s) => s.title !== order[3])
const osd = s.osd
check('다 보면 "모두 봤습니다" 알림 후 다시 시작', !!osd?.includes('모두 봤습니다') && s.seen.length === 0, s)

// 3. 이전 버튼은 직전에 본 영상으로
const afterRestart = s.title
const third = (await next()).title
await page.keyboard.press('PageUp')
s = await waitTitle((s) => s.title !== third)
check('랜덤 중 이전(PageUp) → 직전에 본 영상', s.title === afterRestart, { afterRestart, third, now: s.title })

// 4. 본 기록은 앱을 다시 켜도 남는다
const seenBefore = new Set([afterRestart, third])
await app.close()
await launch()
await openFolder()
s = await waitTitle((s) => !s.paused)
const firstAfterRelaunch = s.title
s = await state()
check(
  '앱을 다시 켜도 본 기록 유지 → 안 본 것부터',
  !seenBefore.has(firstAfterRelaunch) && seenBefore.size === 2 && [...seenBefore].every((n) => s.seen.includes(n)),
  { seenBefore: [...seenBefore], first: firstAfterRelaunch, seen: s.seen }
)

// 5. 계속 랜덤: 본 것과 상관없이 계속, 같은 영상이 연달아 나오지 않는다
await setSettings({ shuffle: 'random' })
await openFolder()
s = await waitTitle(() => true)
let prev = s.title
let ok = true
const randomOrder = [prev]
for (let i = 0; i < 6; i++) {
  s = await next()
  if (!s.title || s.title === prev) ok = false
  prev = s.title
  randomOrder.push(prev)
}
check('계속 랜덤 → 멈추지 않고, 같은 영상 연달아 없음', ok && randomOrder.length === 7, randomOrder)

// 6. Delete → 확인 창, Esc로 취소하면 그대로
await setSettings({ shuffle: 'off' })
await openFolder()
await waitTitle(() => true)
// 다.mp4(자막 있음)를 재생
await page.locator('.playlist-item', { hasText: '다.mp4' }).first().dblclick()
s = await waitTitle((s) => s.title === '다.mp4')
await sleep(800)
await page.keyboard.press('Delete')
await page.waitForSelector('.delete-dialog')
s = await state()
check('Delete → 파일 이름과 자막 개수가 있는 확인 창', !!s.dialog?.includes('다.mp4') && !!s.dialog?.includes('자막 1개'), s.dialog)
await demoPause()
await page.click('.delete-dialog .text-btn')
await sleep(300)
s = await state()
check('취소 → 취소, 파일 그대로', !s.dialog && existsSync(join(folder, '다.mp4')) && s.title === '다.mp4', s)

await page.locator('.playlist-item', { hasText: '다.mp4' }).first().click({ button: 'right' })
await page.locator('.menu-item', { hasText: '이름 바꾸기' }).click()
await page.waitForSelector('.playlist-file-name')
await page.locator('.playlist-file-name').fill('가')
await page.keyboard.press('Enter')
await sleep(400)
check(
  '이미 있는 이름으로는 바꾸지 않음',
  existsSync(join(folder, '다.mp4')) && existsSync(join(folder, '가.mp4')) && (await state()).title === '다.mp4',
  await state()
)
await page.locator('.playlist-item', { hasText: '다.mp4' }).first().click({ button: 'right' })
await page.locator('.menu-item', { hasText: '이름 바꾸기' }).click()
await page.waitForSelector('.playlist-file-name')
await page.locator('.playlist-file-name').fill('다-새이름')
await page.keyboard.press('Enter')
await page.waitForFunction(() => document.querySelector('.titlebar-name')?.textContent === '다-새이름.mp4', null, { timeout: 10000 }).catch(() => undefined)
check(
  '재생목록에서 이름을 바꾸면 파일과 자막이 따라감',
  existsSync(join(folder, '다-새이름.mp4')) &&
    existsSync(join(folder, '다-새이름.srt')) &&
    !existsSync(join(folder, '다.mp4')) &&
    !existsSync(join(folder, '다.srt')) &&
    (await state()).title === '다-새이름.mp4' &&
    (await state()).items.includes('다-새이름.mp4'),
  await state()
)
await page.locator('.playlist-item', { hasText: '다-새이름.mp4' }).first().click({ button: 'right' })
await page.locator('.menu-item', { hasText: '이름 바꾸기' }).click()
await page.waitForSelector('.playlist-file-name')
await page.locator('.playlist-file-name').fill('다')
await page.keyboard.press('Enter')
await page.waitForFunction(() => document.querySelector('.titlebar-name')?.textContent === '다.mp4', null, { timeout: 10000 }).catch(() => undefined)
check('이름을 원래대로 되돌림', existsSync(join(folder, '다.mp4')) && existsSync(join(folder, '다.srt')), await state())

// 7. Delete → Enter: 휴지통으로, 자막도 함께, 다음 영상 재생
const countBefore = (await state()).items.length
await page.keyboard.press('Delete')
await page.waitForSelector('.delete-dialog')
await demoPause()
await page.keyboard.press('Enter')
s = await waitTitle((s) => s.title !== '다.mp4' && !s.dialog, 15000)
const trash = join(homedir(), '.local/share/Trash/files')
const inTrash = existsSync(trash) ? readdirSync(trash) : []
check(
  'Enter → 영상과 자막을 휴지통으로, 목록에서 빠지고 다음 영상 재생',
  !existsSync(join(folder, '다.mp4')) &&
    !existsSync(join(folder, '다.srt')) &&
    inTrash.some((n) => n.startsWith('다') && n.endsWith('.mp4')) &&
    inTrash.some((n) => n.startsWith('다') && n.endsWith('.srt')) &&
    s.items.length === countBefore - 1 &&
    !s.items.includes('다.mp4') &&
    s.title === '라.mp4' &&
    !!s.osd?.includes('휴지통으로 보냈습니다'),
  { s, inTrash: inTrash.filter((n) => n.startsWith('다')) }
)

// 8. 재생목록 오른쪽 클릭 → 파일 삭제 (지금 보는 영상은 계속 재생)
const playing = (await state()).title
await page.locator('.playlist-item', { hasText: '가.mp4' }).first().click({ button: 'right' })
await demoPause()
await page.locator('.menu-item', { hasText: '파일 삭제' }).click()
await page.waitForSelector('.delete-dialog')
await demoPause()
await page.locator('.danger-btn').click()
await demoPause()
await sleep(1200)
s = await state()
check(
  '오른쪽 클릭 → 파일 삭제 → 다른 영상은 계속 재생',
  !existsSync(join(folder, '가.mp4')) && !s.items.includes('가.mp4') && s.title === playing && !s.paused,
  s
)

// 9. 껐다 켜도 재생목록 유지. 보던 영상은 보던 곳에서 일시정지로 열리고, 그사이 지운 파일은 빠진다
await page.evaluate(() => (window.__player.currentTime = 20))
await sleep(500)
s = await state()
const listBefore = s.items
const playingBefore = s.title
const goneOutside = listBefore.find((n) => n !== playingBefore)
await app.close()
rmSync(join(folder, goneOutside))
await launch()
s = await waitTitle((s) => s.title === playingBefore && s.t >= 19)
await sleep(500)
s = await state()
check(
  '다시 켜면 재생목록 유지, 보던 영상은 보던 곳에서 일시정지, 밖에서 지운 파일은 빠짐',
  JSON.stringify(s.items) === JSON.stringify(listBefore.filter((n) => n !== goneOutside)) &&
    s.title === playingBefore &&
    s.paused &&
    s.t >= 19,
  { listBefore, goneOutside, s }
)

// 10. 이미 목록에 있는 파일을 다시 열어도 겹쳐 들어가지 않는다
const countRestored = s.items.length
await openFolder()
await sleep(1000)
s = await state()
check('같은 폴더를 다시 열어도 목록이 겹치지 않음', s.items.length === countRestored && !s.paused, s)

// 11. 폴더 추가 시 하위 폴더 영상까지 포함
const nestedRoot = mkdtempSync(join(tmpdir(), 'sage-nested-'))
mkdirSync(join(nestedRoot, '하위'), { recursive: true })
copyFileSync(FILES.mp4, join(nestedRoot, '상위.mp4'))
copyFileSync(FILES.mp4, join(nestedRoot, '하위', '깊은.mp4'))
await app.evaluate(({ BrowserWindow }, paths) => {
  BrowserWindow.getAllWindows()[0].webContents.send('event:open-files', paths)
}, [nestedRoot])
await sleep(1200)
s = await state()
check(
  '폴더(하위 포함) 추가 → 상위·하위 영상 모두 목록에',
  s.items.includes('상위.mp4') && s.items.includes('깊은.mp4'),
  s.items
)

// 필터로 지금 영상이 목록에서 빠지면 목록 위에 파일명을 보여 준다
const playingPath = await page.evaluate(() => document.querySelector('.playlist-item.active')?.getAttribute('title'))
const playingName = await page.evaluate(() => document.querySelector('.playlist-item.active .playlist-name')?.textContent)
await page.evaluate(async (path) => {
  await window.api.setFilterCatalog({
    version: 2,
    filters: [{ id: 'f1', name: '구분', tags: [{ id: 't1', name: '표시' }] }],
    activeTagIds: [],
    matchMode: 'grouped',
    untaggedOnly: true
  })
  await window.api.setVideoTags(path, ['t1'])
}, playingPath)
await page.reload()
await page.waitForSelector('.playlist')
await sleep(800)
const hidden = await page.evaluate(() => ({
  note: document.querySelector('.playlist-now-name')?.textContent ?? null,
  active: document.querySelectorAll('.playlist-item.active').length,
  names: [...document.querySelectorAll('.playlist-item .playlist-name')].map((e) => e.textContent)
}))
check('필터로 빠진 지금 영상은 목록 위에 표시', hidden.note === playingName && hidden.active === 0 && !hidden.names.includes(playingName), hidden)

// 재생 중인 줄은 목록 가운데. 직접 스크롤한 위치는 영상이 바뀔 때까지 유지
await page.evaluate(async () => {
  await window.api.setFilterCatalog({
    version: 2,
    filters: [],
    activeTagIds: [],
    matchMode: 'grouped',
    untaggedOnly: false
  })
})
await setSettings({ shuffle: 'off', playlistOpen: true })
const longFolder = mkdtempSync(join(tmpdir(), 'sage-playlist-long-'))
const LONG = 36
for (let i = 1; i <= LONG; i++) copyFileSync(FILES.mp4, join(longFolder, `${String(i).padStart(2, '0')}.mp4`))
await page.click('.playlist-actions .text-btn:has-text("비우기")')
await sleep(300)
await app.evaluate(({ BrowserWindow }, paths) => {
  BrowserWindow.getAllWindows()[0].webContents.send('event:open-files', paths)
}, [longFolder])
await page.waitForFunction((n) => document.querySelectorAll('.playlist-item').length === n, LONG, { timeout: 15000 })
const longNames = await page.evaluate(() =>
  [...document.querySelectorAll('.playlist-item .playlist-name')].map((e) => e.textContent)
)
const waitName = async (name, timeout = 10000) => {
  const start = Date.now()
  let s
  while (Date.now() - start < timeout) {
    s = await state()
    if (s.title === name) return s
    await sleep(150)
  }
  return s
}
await page.locator('.playlist-item').nth(17).dblclick()
await waitName(longNames[17])
await sleep(200)

const place = () =>
  page.evaluate(() => {
    const list = document.querySelector('.playlist-list')
    const active = document.querySelector('.playlist-item.active')
    if (!list || !active) return null
    const lr = list.getBoundingClientRect()
    const ar = active.getBoundingClientRect()
    const maxScroll = list.scrollHeight - list.clientHeight
    return {
      name: active.querySelector('.playlist-name')?.textContent ?? null,
      delta: Math.abs((ar.top + ar.bottom) / 2 - (lr.top + lr.bottom) / 2),
      scrollTop: list.scrollTop,
      maxScroll,
      visible: ar.top >= lr.top - 1 && ar.bottom <= lr.bottom + 1,
      scrollable: maxScroll > 40
    }
  })

let mid = await place()
check('가운데 영상을 재생하면 그 줄이 목록 가운데', !!mid?.scrollable && mid.name === longNames[17] && mid.delta < 16 && mid.visible, mid)

await page.evaluate(() => {
  document.querySelector('.playlist-list').scrollTop = 0
})
await sleep(250)
const parked = await place()
check('직접 스크롤하면 그 위치를 유지', parked?.scrollTop === 0 && parked.name === longNames[17], parked)

await page.keyboard.press('PageDown')
await waitName(longNames[18])
await sleep(200)
mid = await place()
check('영상이 바뀌면 새 줄이 다시 목록 가운데', mid?.name === longNames[18] && mid.delta < 16 && mid.visible, mid)

await page.click('.playlist-slot .text-btn:has-text("접기")')
await page.waitForSelector('.playlist-slot.collapsed')
await page.click('.playlist-slot .slot-reopen')
await page.waitForSelector('.playlist-item.active')
await sleep(200)
mid = await place()
check('재생목록을 다시 열면 현재 줄이 가운데', mid?.name === longNames[18] && mid.delta < 16 && mid.visible, mid)

await page.locator('.playlist-item').nth(0).dblclick()
await waitName(longNames[0])
await sleep(200)
const first = await place()
check('첫 영상은 목록 맨 위에 맞춰 보임', first?.name === longNames[0] && first.scrollTop < 2 && first.visible, first)

await page.locator('.playlist-item').nth(LONG - 1).dblclick()
await waitName(longNames[LONG - 1])
await sleep(200)
const last = await place()
check(
  '마지막 영상은 목록 맨 아래에 맞춰 보임',
  last?.name === longNames[LONG - 1] && last.maxScroll - last.scrollTop < 2 && last.visible,
  last
)

await app.close()
rmSync(userData, { recursive: true, force: true })
rmSync(folder, { recursive: true, force: true })
rmSync(nestedRoot, { recursive: true, force: true })
rmSync(longFolder, { recursive: true, force: true })
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)

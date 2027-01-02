// 책갈피: B 키 / 진행바 우클릭으로 추가, 진행바 표시, 눌러서 이동, 삭제, 파일 이름을 바꿔도 유지
import { _electron as electron } from 'playwright'
import { execFileSync } from 'node:child_process'
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, renameSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { FILES, makeMedia } from './make-media.mjs'

const ffmpeg = createRequire(import.meta.url)('ffmpeg-static')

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
const cards = () => page.evaluate(() => [...document.querySelectorAll('.bookmark-card')].map((c) => c.getAttribute('data-time')))
const currentTime = () => page.evaluate(() => window.__player.currentTime)

await open(video)
await page.waitForSelector('.video')
for (let i = 0; i < 40 && !((await currentTime()) > 0.5); i++) await sleep(250)

// 1) B 키로 현재 위치 추가
await page.evaluate(() => window.__player.pause())
await page.keyboard.press('b')
await sleep(400)
let list = await cards()
check('B 키로 책갈피 추가', list.length === 1, list)
check('진행바에 책갈피 표시', (await page.locator('.seekbar-bookmark').count()) === 1, null)

// 2) 진행바 우클릭으로 그 위치에 추가
const bar = await page.locator('.seekbar').boundingBox()
await page.mouse.click(bar.x + bar.width * 0.75, bar.y + bar.height / 2, { button: 'right' })
await sleep(600)
list = await cards()
check('진행바 우클릭으로 책갈피 추가', list.length === 2, list)

// 3) 거의 같은 위치는 중복 추가하지 않음
await page.evaluate(() => window.__player.pause())
await page.keyboard.press('b')
await sleep(150)
await page.keyboard.press('b')
await sleep(300)
check('같은 근처는 중복 추가 안 함', (await cards()).length === 2, await cards())

// 4) 미리보기 그림이 보임
await page.waitForFunction(() => !!document.querySelector('.bookmark-thumb img'), null, { timeout: 10000 }).catch(() => undefined)
check('책갈피에 미리보기 그림', (await page.locator('.bookmark-thumb img').count()) >= 1, null)

// 4a) 긴 영상 뒤쪽 책갈피 그림이 제한 시간 안에 나오고, 다른 영상으로 바꾸면 새 책갈피부터 처리
const longVideo = join(folder, '긴영상.mp4')
execFileSync(ffmpeg, [
  '-y', '-loglevel', 'error',
  '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30',
  '-t', '210', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-g', '60',
  longVideo
], { stdio: 'inherit' })
await open(longVideo)
await page.waitForFunction(() => document.querySelector('.titlebar-name')?.textContent === '긴영상.mp4', null, { timeout: 15000 })
await page.evaluate((p) => window.api.addBookmark(p, 200), longVideo)
await page.reload()
await page.waitForSelector('.bookmark-card')
const lateStarted = Date.now()
await page.waitForFunction(() => !!document.querySelector('.bookmark-thumb img'), null, { timeout: 8000 }).catch(() => undefined)
const lateMs = Date.now() - lateStarted
check('긴 영상 뒤쪽 책갈피 그림이 제한 시간 안에 나옴', (await page.locator('.bookmark-thumb img').count()) >= 1 && lateMs < 8000, {
  lateMs,
  thumbs: await page.locator('.bookmark-thumb img').count()
})
await open(video)
await page.waitForFunction(() => document.querySelector('.titlebar-name')?.textContent === '책갈피.mp4', null, { timeout: 10000 })
await page.waitForSelector('.bookmark-card')
const switchStarted = Date.now()
await page.waitForFunction(() => !!document.querySelector('.bookmark-thumb img'), null, { timeout: 8000 }).catch(() => undefined)
const switchMs = Date.now() - switchStarted
check('다른 영상으로 바꿔도 지금 책갈피 그림이 바로 나옴', (await page.locator('.bookmark-thumb img').count()) >= 1 && switchMs < 8000, {
  switchMs,
  thumbs: await page.locator('.bookmark-thumb img').count()
})

// 4b) 책갈피가 많으면 다음 줄로 넘어가고 위아래로 스크롤. 창을 키우면 여러 줄이 보임
const openedPath = video
for (let t = 2; t <= 40; t += 2) await page.evaluate(([p, time]) => window.api.addBookmark(p, time), [openedPath, t])
await page.evaluate(() => window.api.setSettings({ bookmarksHeight: 120 }))
await page.reload()
await page.waitForSelector('.bookmark-card')
await sleep(400)
const layout = await page.evaluate(() => {
  const list = document.querySelector('.bookmarks-list')
  const cards = [...document.querySelectorAll('.bookmark-card')]
  const tops = cards.map((c) => Math.round(c.getBoundingClientRect().top))
  return {
    count: cards.length,
    rows: new Set(tops).size,
    overflowY: getComputedStyle(list).overflowY,
    canScroll: list.scrollHeight > list.clientHeight + 4,
    scrollLeft: list.scrollLeft,
    cardW: Math.round(cards[0].getBoundingClientRect().width)
  }
})
check('책갈피가 많으면 다음 줄로 넘어감', layout.count >= 15 && layout.rows >= 2, layout)
check('책갈피 목록은 위아래로 스크롤', layout.overflowY === 'auto' && layout.canScroll && layout.scrollLeft === 0, layout)
check('책갈피 카드 크기는 고정', layout.cardW === 112, layout)
check('책갈피에는 시간 글자가 없음', (await page.locator('.bookmark-time').count()) === 0, null)
const hover = await page.locator('.bookmark-card').first().getAttribute('title')
check('마우스를 올리면 파일명과 시간', !!hover && hover.includes('책갈피.mp4') && /\d\d:\d\d/.test(hover), hover)
const cardBox = await page.locator('.bookmark-card').first().boundingBox()
await page.mouse.move(cardBox.x + 10, cardBox.y + 10)
await page.keyboard.down('Control')
await page.mouse.wheel(0, -120)
await page.keyboard.up('Control')
await sleep(300)
const wider = await page.evaluate(() => Math.round(document.querySelector('.bookmark-card').getBoundingClientRect().width))
check('책갈피 창 Ctrl+휠 → 썸네일 확대', wider > 112, wider)
await page.reload()
await page.waitForSelector('.bookmark-card')
await sleep(300)
const keptWidth = await page.evaluate(() => Math.round(document.querySelector('.bookmark-card').getBoundingClientRect().width))
check('썸네일 크기는 다시 열어도 유지', keptWidth === wider, { wider, keptWidth })
const timesNow = () => page.evaluate(() => [...document.querySelectorAll('.bookmark-card')].map((c) => Number(c.dataset.time)))
await page.click('.bookmark-sort button:has-text("시간순")')
await sleep(200)
const byTime = await timesNow()
check('시간순 정렬', byTime.every((t, i) => i === 0 || byTime[i - 1] <= t), byTime.slice(0, 5))
const timeIds = await page.evaluate(() => [...document.querySelectorAll('.bookmark-card')].map((c) => c.dataset.id))
await page.click('.bookmark-sort button:has-text("랜덤")')
await sleep(200)
const randomOnce = await page.evaluate(() => [...document.querySelectorAll('.bookmark-card')].map((c) => c.dataset.id))
await page.reload()
await page.waitForSelector('.bookmark-card')
await sleep(300)
const randomKept = await page.evaluate(() => [...document.querySelectorAll('.bookmark-card')].map((c) => c.dataset.id))
check('랜덤 순서는 다시 열어도 유지', randomOnce.join() === randomKept.join() && randomOnce.join() !== timeIds.join(), {
  randomOnce: randomOnce.slice(0, 4),
  randomKept: randomKept.slice(0, 4)
})
await page.click('.bookmark-sort button:has-text("랜덤")')
await sleep(200)
const randomAgain = await page.evaluate(() => [...document.querySelectorAll('.bookmark-card')].map((c) => c.dataset.id))
check('랜덤을 다시 누르면 순서를 다시 섞음', randomAgain.join() !== randomOnce.join(), { randomAgain: randomAgain.slice(0, 4) })
await page.click('.bookmark-sort button:has-text("시간순")')
await page.evaluate(() => window.api.setSettings({ bookmarkCardWidth: 112 }))
await page.reload()
await page.waitForSelector('.bookmark-card')
await sleep(300)
await page.evaluate(() => {
  const list = document.querySelector('.bookmarks-list')
  list.scrollTop = list.scrollHeight
})
const scrolled = await page.evaluate(() => document.querySelector('.bookmarks-list').scrollTop)
check('책갈피 목록을 아래로 스크롤', scrolled > 0, scrolled)
await page.evaluate(() => window.api.setSettings({ bookmarksHeight: 280 }))
await page.reload()
await page.waitForSelector('.bookmark-card')
await sleep(400)
const tall = await page.evaluate(() => {
  const list = document.querySelector('.bookmarks-list')
  const listTop = list.getBoundingClientRect().top
  const listBottom = list.getBoundingClientRect().bottom
  const visibleTops = [...document.querySelectorAll('.bookmark-card')]
    .map((c) => c.getBoundingClientRect())
    .filter((r) => r.bottom > listTop && r.top < listBottom)
    .map((r) => Math.round(r.top))
  return { rows: new Set(visibleTops).size, height: Math.round(list.getBoundingClientRect().height) }
})
check('책갈피 창을 키우면 여러 줄이 보임', tall.rows >= 2, tall)
const kept = await page.evaluate(async (p) => {
  const list = await window.api.getBookmarks(p)
  for (const b of list.slice(2)) await window.api.removeBookmark(p, b.id)
  await window.api.setSettings({ bookmarksHeight: 120 })
  return (await window.api.getBookmarks(p)).length
}, openedPath)
await page.reload()
await page.waitForSelector('.bookmark-card')
check('배치 확인 뒤 책갈피를 원래 개수로', kept === 2 && (await page.locator('.bookmark-card').count()) === 2, kept)

// 5) 눌러서 그 위치로 이동
const second = await page.locator('.bookmark-card').nth(1).getAttribute('data-time')
await page.locator('.bookmark-card').nth(0).locator('.bookmark-jump').click()
await sleep(800)
const first = Number(await page.locator('.bookmark-card').nth(0).getAttribute('data-time'))
const now = await currentTime()
check('책갈피를 누르면 그 위치로 이동', Math.abs(now - first) < 3 && Number(second) > first, { now, first, second })

const headerGap = await page.evaluate(() => {
  const scope = document.querySelector('.bookmark-scope').getBoundingClientRect()
  const sort = document.querySelector('.bookmark-sort').getBoundingClientRect()
  return Math.round(sort.left - scope.right)
})
check('범위와 정렬 사이에 간격', headerGap >= 12, headerGap)

await page.evaluate(() => {
  window.__player.currentTime = 20
  window.__player.pause()
})
await sleep(300)
const stage = await page.locator('.stage').boundingBox()
await page.mouse.click(stage.x + stage.width / 2, stage.y + stage.height / 2, { button: 'right' })
await page.waitForSelector('.stage-menu-bookmark', { timeout: 2000 })
const menuHeights = await page.evaluate(() => {
  const tag = document.querySelector('.stage-menu-tag')
  const mark = document.querySelector('.stage-menu-bookmark')
  return {
    tag: Math.round(tag.getBoundingClientRect().height),
    mark: Math.round(mark.getBoundingClientRect().height),
    tagText: tag.textContent,
    markText: mark.textContent
  }
})
check(
  '재생 화면 우클릭에 책갈피 추가가 있고 태그 버튼이 두 배 높이',
  menuHeights.tagText.includes('태그 추가') &&
    menuHeights.markText.includes('책갈피 추가') &&
    menuHeights.tag >= menuHeights.mark * 1.8 &&
    menuHeights.tag <= menuHeights.mark * 2.2,
  menuHeights
)
const coded = join(folder, 'MIFD-627 확인.mp4')
copyFileSync(FILES.mp4, coded)
appendFileSync(coded, 'actor-search')
await page.mouse.click(8, 8)
await sleep(200)
await open(coded)
await page.waitForFunction(() => document.querySelector('.titlebar-name')?.textContent === 'MIFD-627 확인.mp4', null, { timeout: 10000 })
await page.mouse.click(stage.x + stage.width / 2, stage.y + stage.height / 2, { button: 'right' })
await page.waitForSelector('.stage-menu-actor', { timeout: 2000 })
await page.locator('.stage-menu-actor').click()
await page.waitForSelector('.actor-search-dialog')
const actorPopup = await page.evaluate(() => {
  const hint = document.querySelector('.actor-search-hint')
  const code = document.querySelector('.actor-search-code')
  const hintColor = hint ? getComputedStyle(hint).color : ''
  const codeColor = code ? getComputedStyle(code).color : ''
  return {
    title: document.querySelector('.actor-search-dialog h2')?.textContent ?? '',
    hint: hint?.textContent ?? '',
    code: code?.textContent ?? '',
    dimmer: hintColor !== codeColor
  }
})
check(
  '배우 검색 팝업에 품번 기준 안내가 흐리게 보임',
  actorPopup.title.includes('배우 검색') &&
    actorPopup.hint.includes('파일명의 품번을 기준으로 조회') &&
    actorPopup.code.includes('MIFD-627') &&
    actorPopup.dimmer,
  actorPopup
)
await page.waitForSelector('.actor-search-profile', { timeout: 25000 })
const actorProfile = await page.locator('.actor-search-profile').innerText()
const actorReleased = await page.locator('.actor-search-work').innerText()
check(
  '품번으로 배우 정보를 보여 줌',
  actorProfile.includes('혼조 하나') &&
    actorProfile.includes('本城はな') &&
    actorProfile.includes('Hana Honjo') &&
    actorProfile.includes('2000-10-15') &&
    actorProfile.includes('157 cm') &&
    actorProfile.includes('B80 / W59 / H90') &&
    actorProfile.includes('D 컵') &&
    actorProfile.includes('25년 06월') &&
    actorReleased.includes('2025-06-13') &&
    actorReleased.includes('24세'),
  { actorProfile, actorReleased }
)
await page.keyboard.press('Enter')
await sleep(200)
check('Enter로 배우 검색 팝업이 닫힘', (await page.locator('.actor-search-dialog').count()) === 0, null)
await open(video)
await page.waitForFunction(() => document.querySelector('.titlebar-name')?.textContent === '책갈피.mp4', null, { timeout: 10000 })
await page.evaluate(() => {
  window.__player.currentTime = 20
  window.__player.pause()
})
await sleep(300)
await page.mouse.click(stage.x + stage.width / 2, stage.y + stage.height / 2, { button: 'right' })
await page.waitForSelector('.stage-menu-bookmark', { timeout: 2000 })
await page.evaluate(() => window.__player.pause())
const beforeMenu = (await cards()).length
await page.locator('.stage-menu-bookmark').click()
await sleep(400)
check('재생 화면 메뉴로 책갈피 추가', (await cards()).length === beforeMenu + 1, await cards())
await page.evaluate(() => {
  const card = [...document.querySelectorAll('.bookmark-card')].find((c) => Math.abs(Number(c.dataset.time) - 20) < 1)
  card?.querySelector('.bookmark-remove')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
})
await sleep(300)
check('메뉴로 넣은 책갈피를 지워 원래 개수로', (await cards()).length === beforeMenu, await cards())

// 5b) 좌우로 끌면 프레임 단위로 시간을 고치고, 조금만 움직여도 클릭으로 보지 않음
await page.evaluate(() => window.__player.pause())
const dragCard = page.locator('.bookmark-card').first()
const dragBefore = Number(await dragCard.getAttribute('data-time'))
const dragId = await dragCard.getAttribute('data-id')
const dragBox = await dragCard.locator('.bookmark-jump').boundingBox()
await page.mouse.move(dragBox.x + dragBox.width / 2, dragBox.y + dragBox.height / 2)
await page.mouse.down()
await page.mouse.move(dragBox.x + dragBox.width / 2 + 48, dragBox.y + dragBox.height / 2, { steps: 8 })
await sleep(200)
const dragging = await page.evaluate((id) => {
  const card = document.querySelector(`.bookmark-card[data-id="${id}"]`)
  return {
    time: Number(card.getAttribute('data-time')),
    label: card.querySelector('.bookmark-drag-time')?.textContent ?? '',
    paused: window.__player.paused
  }
}, dragId)
check('끄는 동안 시간이 보이고 영상이 그 프레임을 따라감', dragging.time > dragBefore && dragging.label.length > 0 && dragging.paused, {
  dragBefore,
  dragging
})
await page.mouse.up()
await sleep(400)
const dragAfter = Number(await page.locator(`.bookmark-card[data-id="${dragId}"]`).getAttribute('data-time'))
const dragNow = await currentTime()
check('손을 떼면 고친 시간이 저장되고 그 자리에 멈춤', dragAfter > dragBefore && Math.abs(dragNow - dragAfter) < 0.2 && (await page.evaluate(() => window.__player.paused)), {
  dragBefore,
  dragAfter,
  dragNow
})
await page.locator(`.bookmark-card[data-id="${dragId}"] .bookmark-jump`).click()
await sleep(250)
await page.evaluate(() => window.__player.pause())
check('끈 뒤에도 누르면 그 위치로 이동', Math.abs((await currentTime()) - dragAfter) < 0.4, {
  now: await currentTime(),
  dragAfter
})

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

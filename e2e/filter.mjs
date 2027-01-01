// 필터 / 태그 / 5영역 레이아웃
import { _electron as electron } from 'playwright'
import { appendFileSync, copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FILES, makeMedia } from './make-media.mjs'

makeMedia()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const userData = mkdtempSync(join(tmpdir(), 'sage-filter-e2e-'))
const folder = mkdtempSync(join(tmpdir(), 'sage-filter-media-'))
const NAMES = ['가.mp4', '나.mp4', '다.mp4']
for (const n of NAMES) {
  copyFileSync(FILES.mp4, join(folder, n))
  // 내용이 완전히 같으면 같은 영상으로 보므로 서로 다르게 만든다
  appendFileSync(join(folder, n), n)
}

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
await page.click('.filter-slot .text-btn:has-text("접기")')
await sleep(300)
const widths2 = await page.evaluate(() => {
  const filter = document.querySelector('.filter-slot').getBoundingClientRect()
  const stage = document.querySelector('.stage').getBoundingClientRect()
  return { filterW: filter.width, stageW: stage.width, collapsed: document.querySelector('.filter-slot').classList.contains('collapsed') }
})
check(
  '필터를 접으면 제목줄만 남고 재생 화면이 넓어짐',
  widths2.collapsed && widths2.filterW <= 32 && widths2.stageW > widths.stageW + 100,
  { widths, widths2 }
)
await page.dblclick('.filter-slot .slot-reopen')
await sleep(200)
check('접힌 제목줄 더블클릭으로 펴기', await page.evaluate(() => !document.querySelector('.filter-slot').classList.contains('collapsed')), null)
await page.dblclick('.filter-slot .panel-header', { position: { x: 20, y: 10 } })
await sleep(200)
check('제목줄 더블클릭으로 접기', await page.evaluate(() => document.querySelector('.filter-slot').classList.contains('collapsed')), null)
await page.click('.playlist-slot .text-btn:has-text("접기")')
await page.click('.bookmarks-slot .text-btn:has-text("접기")')
await sleep(200)
const all = await page.evaluate(() => ({
  f: document.querySelector('.filter-slot').getBoundingClientRect().width,
  p: document.querySelector('.playlist-slot').getBoundingClientRect().width,
  b: document.querySelector('.bookmarks-slot').getBoundingClientRect().height,
  stage: document.querySelector('.stage').getBoundingClientRect().width
}))
check('셋 다 접으면 제목줄만 남음', all.f <= 32 && all.p <= 32 && all.b <= 32, all)
await page.screenshot({ path: '/tmp/collapsed.png' })
await page.click('.playlist-slot .slot-reopen')
await page.click('.bookmarks-slot .slot-reopen')
await page.click('.filter-slot .slot-reopen')
await sleep(200)

await openFolder()
await page.waitForSelector('.playlist-item')
await page.waitForFunction(() => !!window.__player?.src)
await sleep(500)

// 필터(줄) / 태그(칩) 만들기 — 표에서 바로 편집
await page.click('.filter-slot .panel-header .text-btn:has-text("편집")')
const addFilter = async (name, tags) => {
  await page.fill('input[placeholder^="새 필터 이름"]', name)
  await page.keyboard.press('Enter')
  const row = page.locator(`.filter-row[data-filter="${name}"]`)
  await row.waitFor()
  for (const tag of tags) {
    await row.locator('.tag-add-input').fill(tag)
    await page.keyboard.press('Enter')
  }
}
await addFilter('국적', ['일본', '한국', '서양'])
await addFilter('나이', ['로리', '숙녀'])
await sleep(300)
await page.click('.filter-slot .panel-header .text-btn:has-text("완료")')
await sleep(200)
const rows = await page.evaluate(() =>
  [...document.querySelectorAll('.filter-row')].map((r) => [
    r.querySelector('.filter-row-name')?.textContent,
    [...r.querySelectorAll('.tag-chip')].map((c) => c.textContent)
  ])
)
check(
  '필터 줄마다 태그 칩이 보임',
  JSON.stringify(rows) === JSON.stringify([['국적', ['일본', '한국', '서양']], ['나이', ['로리', '숙녀']]]),
  rows
)

// 태그 칩을 끌어서 순서 바꾸기
const chipNames = (filter) =>
  page.evaluate(
    (f) => [...document.querySelectorAll(`.filter-row[data-filter="${f}"] .tag-chip`)].map((e) => e.textContent),
    filter
  )
const chipBox = (filter, name) =>
  page.locator(`.filter-row[data-filter="${filter}"] .tag-chip`, { hasText: name })
await chipBox('국적', '서양').dragTo(chipBox('국적', '일본'), { targetPosition: { x: 3, y: 5 } })
await sleep(500)
let order = await chipNames('국적')
check('태그를 끌어서 맨 앞으로', JSON.stringify(order) === JSON.stringify(['서양', '일본', '한국']), order)
await chipBox('국적', '서양').dragTo(chipBox('국적', '한국'), { targetPosition: { x: 40, y: 5 } })
await sleep(500)
order = await chipNames('국적')
check('태그를 끌어서 맨 뒤로(오른쪽 절반에 놓기)', JSON.stringify(order) === JSON.stringify(['일본', '한국', '서양']), order)
await chipBox('나이', '숙녀').dragTo(chipBox('국적', '한국'), { targetPosition: { x: 3, y: 5 } })
await sleep(500)
check(
  '다른 필터 줄로도 옮길 수 있음',
  JSON.stringify(await chipNames('국적')) === JSON.stringify(['일본', '숙녀', '한국', '서양']) &&
    JSON.stringify(await chipNames('나이')) === JSON.stringify(['로리']),
  [await chipNames('국적'), await chipNames('나이')]
)
await chipBox('국적', '숙녀').dragTo(chipBox('나이', '로리'), { targetPosition: { x: 40, y: 5 } })
await sleep(500)
check('원래 줄로 되돌림', JSON.stringify(await chipNames('나이')) === JSON.stringify(['로리', '숙녀']), await chipNames('나이'))
await page.reload()
await page.waitForSelector('.filter-slot')
await sleep(500)
order = await chipNames('국적')
check('바꾼 순서가 저장됨', JSON.stringify(order) === JSON.stringify(['일본', '한국', '서양']), order)

// 편집 모드가 아니어도 필터 줄의 + 로 태그를 바로 추가
await page.click('.filter-row[data-filter="국적"] .tag-add-btn')
await page.locator('.filter-row[data-filter="국적"] .tag-add-input').fill('기타')
await page.keyboard.press('Enter')
await sleep(200)
check('편집 없이 + 로 태그 추가', (await chipNames('국적')).includes('기타'), await chipNames('국적'))

await openFolder()
await page.waitForSelector('.playlist-item')
await sleep(1200)

s = await state()
const playing = s.title
check('영상 재생 중', !!playing && NAMES.includes(playing), s)

// 재생 화면 오른쪽 클릭 → 태그 추가 → 팝업에서 여러 개 체크
const stageBox = await page.locator('.stage').boundingBox()
await page.mouse.click(stageBox.x + stageBox.width / 2, stageBox.y + stageBox.height / 2 - 60, { button: 'right' })
await page.locator('.menu-item', { hasText: '태그 추가' }).click()
await page.waitForSelector('.tag-dialog')
const dlg = await page.evaluate(() => {
  const d = document.querySelector('.tag-dialog')
  const r = d.getBoundingClientRect()
  return {
    w: r.width,
    win: window.innerWidth,
    left: r.left,
    right: window.innerWidth - r.right,
    noScroll: d.scrollHeight <= d.clientHeight
  }
})
check(
  '태그 팝업이 이전 너비의 80%이고 가운데에 있음',
  Math.abs(dlg.w - (dlg.win - 16) * 0.8) <= 2 &&
    Math.abs(dlg.left - dlg.right) <= 2 &&
    dlg.noScroll,
  dlg
)
await page.screenshot({ path: '/tmp/tagdialog.png' })
const tagText = (name) =>
  page.evaluate((label) => {
    const span = [...document.querySelectorAll('.tag-check span')].find((el) => el.textContent === label)
    if (!span) return null
    const style = getComputedStyle(span)
    const line = parseFloat(style.lineHeight) || span.getBoundingClientRect().height
    return {
      clipped: span.scrollWidth > span.clientWidth + 1 || span.scrollHeight > span.clientHeight + 1,
      lines: span.clientHeight / line,
      whiteSpace: style.whiteSpace,
      overflowWrap: style.overflowWrap
    }
  }, name)
const shortTag = await tagText('일본')
check('짧은 태그 글이 가려지지 않음', shortTag && !shortTag.clipped && shortTag.lines < 1.6, shortTag)
await page.locator('.tag-dialog-group[data-filter="나이"] .tag-add-btn').click()
await page.locator('.tag-dialog .tag-add-input').fill('아주 긴 태그 이름 여러 단어로 이어짐')
await page.keyboard.press('Enter')
await sleep(200)
await page.locator('.tag-dialog-group[data-filter="나이"] .tag-add-btn').click()
await page.locator('.tag-dialog .tag-add-input').fill('공백없는긴태그ABCDEFGHIJKLMNOPQRSTUVWXYZ가나다라마')
await page.keyboard.press('Enter')
await sleep(200)
const spacedTag = await tagText('아주 긴 태그 이름 여러 단어로 이어짐')
const packedTag = await tagText('공백없는긴태그ABCDEFGHIJKLMNOPQRSTUVWXYZ가나다라마')
check('띄어 쓴 긴 태그는 줄이 바뀌고 글이 가려지지 않음', spacedTag && !spacedTag.clipped && spacedTag.lines >= 1.8, spacedTag)
check('공백 없는 긴 태그는 글자 단위로 줄이 바뀌고 글이 가려지지 않음', packedTag && !packedTag.clipped && packedTag.lines >= 1.8, packedTag)
await page.locator('.tag-check', { hasText: '아주 긴 태그 이름 여러 단어로 이어짐' }).locator('input').uncheck()
await page.locator('.tag-check', { hasText: '공백없는긴태그ABCDEFGHIJKLMNOPQRSTUVWXYZ가나다라마' }).locator('input').uncheck()
const dialogGroups = await page.evaluate(() =>
  [...document.querySelectorAll('.tag-dialog-group')].map((g) => [
    g.querySelector('.tag-dialog-filter')?.textContent,
    [...g.querySelectorAll('.tag-check span')].map((x) => x.textContent)
  ])
)
check('팝업에 등록된 필터/태그가 모두 나옴', dialogGroups.length === 2 && dialogGroups[0][1].length === 4, dialogGroups)
const tagGrid = await page.evaluate(() => {
  const groups = [...document.querySelectorAll('.tag-dialog-tags')]
  return groups.map((group) => {
    const cells = [...group.querySelectorAll('.tag-check')].map((cell) => {
      const r = cell.getBoundingClientRect()
      return { w: Math.round(r.width), top: Math.round(r.top), left: Math.round(r.left) }
    })
    const widths = new Set(cells.map((c) => c.w))
    const rows = new Map()
    for (const cell of cells) {
      const row = rows.get(cell.top) ?? []
      row.push(cell.left)
      rows.set(cell.top, row)
    }
    return { widths: [...widths], tops: [...rows.keys()], count: cells.length }
  })
})
check(
  '태그 칸 너비가 같고 세로로 맞춰짐',
  tagGrid.length > 0 && tagGrid.every((g) => g.count > 0 && g.widths.length === 1),
  tagGrid
)
const cellBox = await page.locator('.tag-check', { hasText: '일본' }).boundingBox()
await page.mouse.click(cellBox.x + cellBox.width - 6, cellBox.y + cellBox.height / 2)
await sleep(200)
check('태그 칸의 빈 곳을 눌러도 선택됨', await page.locator('.tag-check', { hasText: '일본' }).locator('input').isChecked(), null)
await page.locator('.tag-dialog-group[data-filter="나이"] .tag-add-btn').click()
await page.locator('.tag-dialog .tag-add-input').fill('중년')
await page.keyboard.press('Enter')
await sleep(200)
const addedChecked = await page.locator('.tag-check', { hasText: '중년' }).locator('input').isChecked()
check('태그 팝업 + 로 만든 태그가 바로 체크됨', addedChecked && (await page.locator('.tag-dialog').count()) === 1, { addedChecked })
await page.locator('.tag-check', { hasText: '일본' }).locator('input').check()
await page.locator('.tag-check', { hasText: '숙녀' }).locator('input').check()
await sleep(400)
await page.keyboard.press('Enter')
await sleep(200)
check('Enter로 팝업 닫힘', (await page.locator('.tag-dialog').count()) === 0, null)

const storedTags = () => {
  const f = join(userData, 'video-tags.json')
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {}
}
check(
  '앱 데이터에 영상 지문별로 태그 저장',
  Object.values(storedTags()).some((ids) => ids.length === 3),
  storedTags()
)
check('영상 옆에 json 파일을 만들지 않음', !existsSync(join(folder, `${playing}.sage-tags.json`)), null)

// 재생목록 오른쪽 클릭 → 태그 추가
await page.locator('.playlist-item', { hasText: '나.mp4' }).click({ button: 'right' })
await page.locator('.menu-item', { hasText: '태그 추가' }).click()
await page.waitForSelector('.tag-dialog')
await page.locator('.tag-check', { hasText: '한국' }).locator('input').check()
await sleep(400)
await page.click('.tag-dialog .dialog-actions .text-btn')
await sleep(200)
await sleep(700)
check(
  '재생목록 메뉴로 태그 → 앱 데이터에 저장',
  Object.keys(storedTags()).length === 2 && !existsSync(join(folder, '나.mp4.sage-tags.json')),
  storedTags()
)

// 재생 화면을 한 번 클릭하면 태그가 5초 동안 다시 보임(재생 상태는 그대로)
await page.waitForFunction(() => !document.querySelector('.video-tags'), null, { timeout: 8000 })
const pausedBefore = await page.evaluate(() => window.__player.paused)
await page.mouse.click(stageBox.x + stageBox.width / 2, stageBox.y + stageBox.height / 2 - 60)
await sleep(300)
const tagsShown = await page.evaluate(() => [...document.querySelectorAll('.video-tags .tag-chip')].map((e) => e.textContent))
check('화면 클릭 → 영상의 태그가 보임', tagsShown.includes('일본') && tagsShown.includes('숙녀') && tagsShown.includes('중년'), tagsShown)
const infoOnClick = await page.evaluate(() => document.querySelector('.playback-info')?.textContent ?? '')
const playingName = await page.evaluate(() => document.querySelector('.titlebar-name')?.textContent ?? '')
check(
  '화면 클릭 → 오른쪽 위에 재생 정보(파일명/형식/코덱/해상도)도 보임',
  !!playingName && infoOnClick.includes(playingName) && /mpv 재생/.test(infoOnClick) && /\d+×\d+/.test(infoOnClick),
  { infoOnClick, playingName }
)
check('클릭해도 재생/일시정지는 그대로', (await page.evaluate(() => window.__player.paused)) === pausedBefore, null)
await page.waitForFunction(() => !document.querySelector('.video-tags'), null, { timeout: 8000 })
check('5초 뒤 태그가 사라짐', true, null)

// 필터 걸기. 일본 → 재생 중인 영상만
const chip = (name) => page.locator('.filter-row .tag-chip', { hasText: name })
await chip('일본').click()
await sleep(300)
s = await state()
check('태그 칩 → 그 태그 가진 영상만', s.items.length === 1 && s.items[0] === playing, s)

// 필터별: 국적(일본|한국) + 나이(숙녀) → 같은 줄은 OR, 줄끼리 AND
await chip('한국').click()
await sleep(200)
s = await state()
check('같은 필터 안은 하나라도(일본+한국)', s.items.length === 2, s)
await chip('숙녀').click()
await sleep(300)
s = await state()
check('다른 필터끼리는 모두(국적 AND 숙녀)', s.items.length === 1 && s.items[0] === playing, s)

await page.locator('.filter-mode button', { hasText: '전부' }).click()
await sleep(300)
s = await state()
check('전부 모드: 일본+한국+숙녀 모두 가진 영상 없음', s.items.length === 0, s)
await page.locator('.filter-mode button', { hasText: '하나라도' }).click()
await sleep(300)
s = await state()
check('하나라도 모드: 고른 태그 중 하나라도', s.items.length === 2, s)

await page.click('.filter-chip', { hasText: '전체' })
await sleep(300)
s = await state()
check('전체 → 목록 복구', s.items.length === 3, s)

await page.locator('.filter-chip', { hasText: '태그 없음' }).click()
await sleep(300)
s = await state()
check('태그 없음 → 태그 없는 영상만', s.items.length === 1 && s.items[0] === '다.mp4', s)
await page.locator('.filter-chip', { hasText: '전체' }).click()
await sleep(300)
s = await state()
check('태그 없음 다음 전체 → 목록 복구', s.items.length === 3, s)

// 필터가 많으면 필터 패널 안에서 스크롤
await page.click('.filter-slot .panel-header .text-btn:has-text("편집")')
const editNames = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.filter-row[data-filter="국적"] .tag-edit-input')].map((e) => e.value)
  )
await page
  .locator('.filter-row[data-filter="국적"] .tag-edit-chip', { hasText: '' })
  .nth(2)
  .locator('.tag-grip')
  .dragTo(page.locator('.filter-row[data-filter="국적"] .tag-edit-chip').nth(0), { targetPosition: { x: 4, y: 8 } })
await sleep(500)
check('편집 중에도 끌어서 순서 바꾸기', JSON.stringify(await editNames()) === JSON.stringify(['서양', '일본', '한국', '기타']), await editNames())
for (let i = 1; i <= 14; i++) {
  await page.fill('input[placeholder^="새 필터 이름"]', `분류${i}`)
  await page.keyboard.press('Enter')
  const row = page.locator(`.filter-row[data-filter="분류${i}"]`)
  await row.locator('.tag-add-input').fill(`값${i}`)
  await page.keyboard.press('Enter')
}
await page.click('.filter-slot .panel-header .text-btn:has-text("완료")')
await sleep(300)
const scroll1 = await page.evaluate(() => {
  const b = document.querySelector('.filter-body')
  const slot = document.querySelector('.filter-slot').getBoundingClientRect()
  b.scrollTop = 0
  const before = b.scrollTop
  b.scrollTop = b.scrollHeight
  const last = [...document.querySelectorAll('.filter-row')].at(-1).getBoundingClientRect()
  return {
    scrollable: b.scrollHeight > b.clientHeight + 50,
    scrolled: b.scrollTop > before,
    lastVisible: last.bottom <= slot.bottom + 1 && last.top >= slot.top,
    rowH: document.querySelector('.filter-row').getBoundingClientRect().height
  }
})
check('필터가 많으면 스크롤 가능, 끝까지 내리면 마지막 줄이 보임', scroll1.scrollable && scroll1.scrolled && scroll1.lastVisible && scroll1.rowH > 30, scroll1)

// 패널 크기 조절
const size = () =>
  page.evaluate(() => ({
    filter: document.querySelector('.filter-slot').getBoundingClientRect().width,
    playlist: document.querySelector('.playlist-slot').getBoundingClientRect().width,
    bookmarks: document.querySelector('.bookmarks-slot').getBoundingClientRect().height,
    stage: document.querySelector('.stage').getBoundingClientRect().width
  }))
const dragHandle = async (sel, dx, dy) => {
  const b = await page.locator(sel).boundingBox()
  const x = b.x + b.width / 2
  const y = b.y + b.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 })
  await page.mouse.move(x + dx, y + dy, { steps: 4 })
  await page.mouse.up()
  await sleep(300)
}
const near = (a, b) => Math.abs(a - b) <= 2
const sz0 = await size()
await dragHandle('.panel-resizer-filter', 80, 0)
const sz1 = await size()
check('필터 창 너비 조절(+80)', near(sz1.filter, sz0.filter + 80) && sz1.stage < sz0.stage - 70, { sz0, sz1 })
await dragHandle('.panel-resizer-playlist', -60, 0)
const sz2 = await size()
check('재생목록 너비 조절(+60)', near(sz2.playlist, sz1.playlist + 60), { sz1, sz2 })
await dragHandle('.panel-resizer-bookmarks', 0, -50)
const sz3 = await size()
check('책갈피 높이 조절(+50)', near(sz3.bookmarks, sz2.bookmarks + 50), { sz2, sz3 })
await dragHandle('.panel-resizer-filter', -1000, 0)
const sz4 = await size()
check('너무 줄여도 최소 너비 유지', near(sz4.filter, 160), sz4)
await dragHandle('.panel-resizer-filter', 3000, 0)
const sz5 = await size()
check('너무 키워도 재생 화면 최소 너비 유지', sz5.stage >= 318 && sz5.filter <= 520, sz5)
await page.locator('.panel-resizer-filter').dblclick()
await sleep(300)
check('더블클릭 → 기본 너비', near((await size()).filter, 240), await size())
await dragHandle('.panel-resizer-filter', 40, 0)
const sz6 = await size()

// 다시 시작해도 필터/태그가 남는다
await app.close()
await launch()
await page.waitForSelector('.playlist-item')
await sleep(800)
const rows2 = await page.evaluate(() => document.querySelectorAll('.filter-row .tag-chip').length)
check('재시작 후 필터/태그 유지', rows2 === 23, rows2)
const szR = await size()
check(
  '재시작 후 패널 크기 유지',
  near(szR.filter, sz6.filter) && near(szR.playlist, sz6.playlist) && near(szR.bookmarks, sz6.bookmarks),
  { szR, sz6 }
)
await chip('한국').click()
await sleep(300)
s = await state()
check('재시작 후에도 영상 태그 유지', s.items.length === 1 && s.items[0] === '나.mp4', s)
await page.click('.filter-chip', { hasText: '전체' })
await sleep(300)

// 태그 탭: 탭마다 필터가 따로 있고, 거르기도 그 탭만 본다
const tabNames = () => page.evaluate(() => [...document.querySelectorAll('.filter-tabs .filter-tab')].map((e) => e.textContent))
check('처음에는 기본 태그 탭 하나', JSON.stringify(await tabNames()) === JSON.stringify(['기본']), await tabNames())
await page.click('.filter-tabs .filter-tab-add')
await sleep(200)
check('태그 탭을 추가하면 새 탭이 열림', JSON.stringify(await tabNames()) === JSON.stringify(['기본', '새 탭']), await tabNames())
await page.click('.filter-slot .panel-header .text-btn:has-text("편집")')
await addFilter('장르', ['액션'])
await page.click('.filter-slot .panel-header .text-btn:has-text("완료")')
await sleep(200)
s = await state()
check('새 탭의 필터는 그 탭에서만 보임', (await page.locator('.filter-row[data-filter="장르"]').count()) === 1 && (await page.locator('.filter-row[data-filter="국적"]').count()) === 0, await page.evaluate(() => [...document.querySelectorAll('.filter-row-name')].map((e) => e.textContent)))

await page.locator('.playlist-item', { hasText: '다.mp4' }).click({ button: 'right' })
await page.locator('.menu-item', { hasText: '태그 추가' }).click()
await page.waitForSelector('.tag-dialog')
const dialogOnNew = await page.evaluate(() => [...document.querySelectorAll('.tag-dialog-group')].map((g) => g.querySelector('.tag-dialog-filter')?.textContent))
check('태그 창은 지금 연 탭의 태그만 보여 줌', JSON.stringify(dialogOnNew) === JSON.stringify(['장르']), dialogOnNew)
await page.locator('.tag-check', { hasText: '액션' }).locator('input').check()
await sleep(300)
await page.keyboard.press('Enter')
await sleep(200)

await page.locator('.filter-row .tag-chip', { hasText: '액션' }).click()
await sleep(300)
s = await state()
check('새 탭에서 켠 태그로 거름', s.items.length === 1 && s.items[0] === '다.mp4', s)

await page.locator('.filter-tabs .filter-tab', { hasText: '기본' }).click()
await sleep(300)
s = await state()
check('기본 탭으로 돌아가면 그 탭의 필터로 거름', s.items.length === 3 && (await page.locator('.filter-row[data-filter="국적"]').count()) === 1, s)
await page.locator('.filter-chip', { hasText: '태그 없음' }).click()
await sleep(300)
s = await state()
check('태그 없음은 지금 탭 기준', s.items.length === 1 && s.items[0] === '다.mp4', s)
await page.locator('.filter-chip', { hasText: '전체' }).click()
await sleep(200)

const stageBox2 = await page.locator('.stage').boundingBox()
await page.locator('.playlist-item', { hasText: '다.mp4' }).dblclick()
await page.waitForFunction(() => window.__player?.src && document.querySelector('.titlebar-name')?.textContent === '다.mp4')
await page.waitForFunction(() => !document.querySelector('.video-tags'), null, { timeout: 8000 })
await page.mouse.click(stageBox2.x + stageBox2.width / 2, stageBox2.y + stageBox2.height / 2 - 60)
await sleep(300)
const bothTags = await page.evaluate(() => [...document.querySelectorAll('.video-tags .tag-chip')].map((e) => e.textContent))
check('화면 클릭 → 모든 탭의 태그가 보임', bothTags.includes('액션'), bothTags)

page.once('dialog', (d) => d.accept())
await page.locator('.filter-tabs .filter-tab', { hasText: '새 탭' }).click({ button: 'right' })
await page.locator('.menu-item', { hasText: '탭 삭제' }).click()
await sleep(300)
check('태그 탭 삭제', JSON.stringify(await tabNames()) === JSON.stringify(['기본']), await tabNames())
await page.waitForFunction(() => !document.querySelector('.video-tags'), null, { timeout: 8000 })
await page.mouse.click(stageBox2.x + stageBox2.width / 2, stageBox2.y + stageBox2.height / 2 - 60)
await sleep(300)
const afterDelete = await page.evaluate(() => [...document.querySelectorAll('.video-tags .tag-chip')].map((e) => e.textContent))
check('탭을 지우면 그 탭 태그가 영상에서 빠짐', !afterDelete.includes('액션'), afterDelete)

await page.reload()
await page.waitForSelector('.filter-tabs .filter-tab')
await sleep(400)
check('재시작 후 태그 탭 유지', JSON.stringify(await tabNames()) === JSON.stringify(['기본']), await tabNames())

await app.close()
rmSync(userData, { recursive: true, force: true })
rmSync(folder, { recursive: true, force: true })
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)

import { catalogIds, isProductCode, sameProductCode, type ActorProfile, type ActorSearchResult } from '@shared/actorSearch'
import {
  parseAvdbsActorList,
  parseAvdbsProfile,
  parseAvWikiActors,
  parseKonomitagActors,
  parseKonomitagCode,
  parseKonomitagReleased,
  parseKonomitagWorkLinks,
  parseShukanoshiActors,
  pickAvdbsHit
} from '@shared/actorParse'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const avdbsCookies = new Map<string, string>()
const konomiCookies = new Map<string, string>([
  ['kt_age', '1'],
  ['kt_lens', 'male'],
  ['kt_floor', 'male_video']
])
const cache = new Map<string, ActorSearchResult>()

function rememberCookies(jar: Map<string, string>, res: Response): void {
  const lines = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : []
  for (const line of lines) {
    const pair = line.split(';', 1)[0]
    const eq = pair.indexOf('=')
    if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim())
  }
}

function cookieHeader(jar: Map<string, string>): string {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
}

async function getPage(url: string): Promise<{ status: number; text: string; url: string }> {
  const headers: Record<string, string> = {
    'User-Agent': UA,
    Accept: 'text/html,application/xhtml+xml',
    'Accept-Language': 'ko,ja;q=0.8,en;q=0.6'
  }
  if (url.includes('avdbs.com') && avdbsCookies.size) headers.Cookie = cookieHeader(avdbsCookies)
  if (url.includes('konomitag.com')) headers.Cookie = cookieHeader(konomiCookies)
  const res = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(15000) })
  if (url.includes('avdbs.com')) rememberCookies(avdbsCookies, res)
  if (url.includes('konomitag.com')) rememberCookies(konomiCookies, res)
  return { status: res.status, text: await res.text(), url: res.url }
}

async function getText(url: string): Promise<{ status: number; text: string }> {
  const page = await getPage(url)
  return { status: page.status, text: page.text }
}

/** AVDBS는 첫 요청에 쿠키 확인 페이지만 준다 */
async function getAvdbs(path: string): Promise<string> {
  const url = `https://www.avdbs.com${path}`
  let page = await getText(url)
  if (page.text.includes('check_cookie.php')) {
    page = await getText(`https://www.avdbs.com/check_cookie.php?cb_url=${encodeURIComponent(path)}`)
    if (page.text.includes('check_cookie.php')) page = await getText(url)
  }
  if (page.status >= 400 || page.text.includes('로그인을 하셔야')) throw new Error('avdbs')
  return page.text
}

async function namesFrom(url: string, parse: (html: string) => string[]): Promise<string[]> {
  try {
    const page = await getText(url)
    if (page.status !== 200) return []
    return parse(page.text)
  } catch {
    return []
  }
}

interface WorkHit {
  names: string[]
  released: string
}

function workHit(html: string, code: string): WorkHit | null {
  if (!sameProductCode(parseKonomitagCode(html), code)) return null
  const names = parseKonomitagActors(html)
  if (!names.length) return null
  return { names, released: parseKonomitagReleased(html) }
}

/** 품번 검색이 작품 페이지로 바로 가거나, 결과 목록에서 품번이 같은 작품을 고른다 */
async function konomitagSearch(code: string): Promise<WorkHit | null> {
  try {
    const page = await getPage(`https://konomitag.com/search?q=${encodeURIComponent(code)}`)
    if (page.status !== 200 || page.url.includes('/age-check')) return null
    if (page.url.includes('/works/')) return workHit(page.text, code)
    for (const path of parseKonomitagWorkLinks(page.text).slice(0, 8)) {
      const work = await getPage(`https://konomitag.com${path}`)
      if (work.status !== 200) continue
      const hit = workHit(work.text, code)
      if (hit) return hit
    }
    return null
  } catch {
    return null
  }
}

/** 로그인 없이 열리는 공개 작품 페이지에서 배우 이름과 출시일을 찾는다 */
async function findActorWork(code: string): Promise<WorkHit> {
  for (const id of catalogIds(code)) {
    try {
      const page = await getPage(`https://konomitag.com/works/fanza-${id}`)
      if (page.status === 200) {
        const names = parseKonomitagActors(page.text)
        if (names.length) return { names, released: parseKonomitagReleased(page.text) }
      }
    } catch {
      // 다음 주소나 검색으로 넘어간다
    }
    const wiki = await namesFrom(`https://av-wiki.net/${id}/`, parseAvWikiActors)
    if (wiki.length) {
      const found = await konomitagSearch(code)
      return { names: wiki, released: found?.released ?? '' }
    }
  }
  const searched = await konomitagSearch(code)
  if (searched) return searched
  const shukan = await namesFrom(
    `https://shukanoshi.com/releases/${code.toLowerCase()}/`,
    parseShukanoshiActors
  )
  if (!shukan.length) return { names: [], released: '' }
  const found = await konomitagSearch(code)
  return { names: shukan, released: found?.released ?? '' }
}

async function profileForName(name: string): Promise<ActorProfile | null> {
  const list = await getAvdbs(`/menu/actor_list.php?_kwd=${encodeURIComponent(name)}`)
  const hit = pickAvdbsHit(parseAvdbsActorList(list), name)
  if (!hit) return null
  const page = await getAvdbs(`/menu/actor.php?actor_idx=${hit.id}`)
  return parseAvdbsProfile(page)
}

export async function searchActorsByCode(code: string): Promise<ActorSearchResult> {
  if (!isProductCode(code)) return { ok: false, reason: 'not-found' }
  const cached = cache.get(code)
  if (cached) return cached
  try {
    const work = await findActorWork(code)
    if (!work.names.length) {
      const miss = { ok: false, reason: 'not-found' } as const
      cache.set(code, miss)
      return miss
    }
    const actors: ActorProfile[] = []
    for (const name of work.names.slice(0, 6)) {
      const profile = await profileForName(name)
      if (profile) actors.push(profile)
    }
    const result: ActorSearchResult = actors.length
      ? { ok: true, actors, released: work.released }
      : { ok: false, reason: 'not-found' }
    cache.set(code, result)
    return result
  } catch {
    return { ok: false, reason: 'failed' }
  }
}

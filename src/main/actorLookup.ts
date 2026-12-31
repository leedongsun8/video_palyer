import { catalogIds, isProductCode, type ActorProfile, type ActorSearchResult } from '@shared/actorSearch'
import {
  parseAvdbsActorList,
  parseAvdbsProfile,
  parseAvWikiActors,
  parseKonomitagActors,
  parseShukanoshiActors,
  pickAvdbsHit
} from '@shared/actorParse'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const cookies = new Map<string, string>()
const cache = new Map<string, ActorSearchResult>()

function rememberCookies(res: Response): void {
  const lines = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : []
  for (const line of lines) {
    const pair = line.split(';', 1)[0]
    const eq = pair.indexOf('=')
    if (eq > 0) cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim())
  }
}

async function getText(url: string): Promise<{ status: number; text: string }> {
  const headers: Record<string, string> = {
    'User-Agent': UA,
    Accept: 'text/html,application/xhtml+xml',
    'Accept-Language': 'ko,ja;q=0.8,en;q=0.6'
  }
  if (cookies.size && url.includes('avdbs.com')) {
    headers.Cookie = [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
  }
  const res = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(15000) })
  rememberCookies(res)
  return { status: res.status, text: await res.text() }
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

/** 로그인 없이 열리는 공개 작품 페이지에서 배우 이름을 찾는다 */
async function findActorNames(code: string): Promise<string[]> {
  for (const id of catalogIds(code)) {
    const konomi = await namesFrom(`https://konomitag.com/works/fanza-${id}`, parseKonomitagActors)
    if (konomi.length) return konomi
    const wiki = await namesFrom(`https://av-wiki.net/${id}/`, parseAvWikiActors)
    if (wiki.length) return wiki
  }
  const shukan = await namesFrom(
    `https://shukanoshi.com/releases/${code.toLowerCase()}/`,
    parseShukanoshiActors
  )
  return shukan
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
    const names = await findActorNames(code)
    if (!names.length) {
      const miss = { ok: false, reason: 'not-found' } as const
      cache.set(code, miss)
      return miss
    }
    const actors: ActorProfile[] = []
    for (const name of names.slice(0, 6)) {
      const profile = await profileForName(name)
      if (profile) actors.push(profile)
    }
    const result: ActorSearchResult = actors.length ? { ok: true, actors } : { ok: false, reason: 'not-found' }
    cache.set(code, result)
    return result
  } catch {
    return { ok: false, reason: 'failed' }
  }
}

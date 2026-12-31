import type { ActorProfile } from './actorSearch'

const JA = /[\u3040-\u30ff\u3400-\u9fff]/

function decode(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

function classText(html: string, className: string): string {
  const re = new RegExp(`class="[^"]*${className}[^"]*"[^>]*>([\\s\\S]*?)<`, 'i')
  const m = html.match(re)
  return m ? decode(m[1].replace(/<[^>]+>/g, ' ')) : ''
}

function stripLabel(text: string): string {
  return text.replace(/^[^:：]+[:：]\s*/, '').trim()
}

function unique(names: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const name of names) {
    const clean = decode(name)
    if (!clean || seen.has(clean)) continue
    seen.add(clean)
    out.push(clean)
  }
  return out
}

function konomitagMovie(html: string): { actor?: { name?: string }[]; datePublished?: string } | null {
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1]) as { '@type'?: string; actor?: { name?: string }[]; datePublished?: string }
      if (data['@type'] === 'Movie') return data
    } catch {
      // 페이지 스크립트가 JSON이 아니면 다음 블록을 본다
    }
  }
  return null
}

/** コノミタグ 작품 페이지의 품번 */
export function parseKonomitagCode(html: string): string {
  const m = html.match(/品番<\/th>\s*<td[^>]*>\s*(?:<span[^>]*>)?\s*([A-Za-z0-9][A-Za-z0-9-]{1,24})/)
  return m ? m[1].toUpperCase() : ''
}

/** コノミタグ 작품 페이지의 출시일. JSON의 날짜를 먼저 본다 */
export function parseKonomitagReleased(html: string): string {
  const published = konomitagMovie(html)?.datePublished ?? ''
  const fromJson = published.match(/^(\d{4}-\d{2}-\d{2})/)
  if (fromJson) return fromJson[1]
  const row = html.match(/発売日<\/th>[\s\S]{0,180}?(\d{4}-\d{2}-\d{2})/)
  return row ? row[1] : ''
}

/** コノミタグ 검색 결과의 작품 주소. 관련 작품보다 앞에 나온 것을 먼저 본다 */
export function parseKonomitagWorkLinks(html: string): string[] {
  const links: string[] = []
  const seen = new Set<string>()
  for (const m of html.matchAll(/href="(\/works\/[^"?#]+)"/g)) {
    if (seen.has(m[1])) continue
    seen.add(m[1])
    links.push(m[1])
  }
  return links
}

/** コノミタグ 작품 페이지의 Movie JSON에서 배우 이름을 읽는다 */
export function parseKonomitagActors(html: string): string[] {
  const names: string[] = []
  const movie = konomitagMovie(html)
  if (movie && Array.isArray(movie.actor)) {
    for (const actor of movie.actor) if (actor?.name) names.push(actor.name)
  }
  if (names.length) return unique(names)
  for (const m of html.matchAll(/href="\/performer\/[^"]+"[^>]*>([^<]+)</g)) names.push(m[1])
  return unique(names)
}

/** AV위키 작품 페이지의 배우 태그 */
export function parseAvWikiActors(html: string): string[] {
  const names: string[] = []
  for (const m of html.matchAll(/href="https:\/\/av-wiki\.net\/av-actress\/[^"]+"\s+rel="tag">([^<]+)</g)) {
    names.push(m[1])
  }
  return unique(names)
}

/** 週間推し 작품 JSON에서 일본어 이름이 있는 출연자만 읽는다. 감독은 일본어 이름이 없다 */
export function parseShukanoshiActors(html: string): string[] {
  const names: string[] = []
  for (const m of html.matchAll(/"alternateName"\s*:\s*"([^"]+)"/g)) {
    if (JA.test(m[1])) names.push(m[1])
  }
  return unique(names)
}

export interface AvdbsHit {
  id: string
  nameKo: string
  nameJa: string
}

/** AVDBS 배우 검색 목록 */
export function parseAvdbsActorList(html: string): AvdbsHit[] {
  const hits: AvdbsHit[] = []
  for (const m of html.matchAll(/<li data-idx="(\d+)">([\s\S]*?)<\/li>/g)) {
    const block = m[2]
    const nameKo = decode(block.match(/class="k_name[^"]*">([\s\S]*?)<\/span>/)?.[1] ?? '')
    const nameJa = decode(block.match(/<span class='red'>([^<]+)<\/span>/)?.[1] ?? '')
    if (nameKo || nameJa) hits.push({ id: m[1], nameKo, nameJa })
  }
  return hits
}

/** 검색어와 일본어 이름이 같은 배우. 없으면 결과가 하나일 때만 그 배우 */
export function pickAvdbsHit(hits: AvdbsHit[], query: string): AvdbsHit | null {
  const exact = hits.filter((hit) => hit.nameJa === query || hit.nameKo === query)
  if (exact.length === 1) return exact[0]
  if (exact.length > 1) return exact[0]
  return hits.length === 1 ? hits[0] : null
}

/** AVDBS 배우 페이지. 로그인 없이 보이는 프로필만 읽는다 */
export function parseAvdbsProfile(html: string): ActorProfile | null {
  if (!html.includes('profile_birth') && !html.includes('inner_name_kr')) return null
  const nameKo = classText(html, 'inner_name_kr')
  const nameEn = classText(html, 'inner_name_en')
  const nameJa = classText(html, 'inner_name_cn')
  if (!nameKo && !nameJa) return null
  return {
    nameKo,
    nameJa,
    nameEn,
    birth: stripLabel(classText(html, 'profile_birth')),
    height: stripLabel(classText(html, 'profile_height')),
    size: stripLabel(classText(html, 'profile_size')),
    cup: stripLabel(classText(html, 'profile_bra_size')),
    debut: stripLabel(classText(html, 'profile_debut_date'))
  }
}

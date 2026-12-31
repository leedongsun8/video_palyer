import { describe, expect, it } from 'vitest'
import { ageOnDate, catalogIds, sameProductCode } from './actorSearch'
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
} from './actorParse'

describe('ageOnDate', () => {
  it('출시일에 생일이 지났는지로 만 나이를 센다', () => {
    expect(ageOnDate('2000-10-15 (26세)', '2025-06-13')).toBe(24)
    expect(ageOnDate('1997-12-03 (29세)', '2022-10-28')).toBe(24)
    expect(ageOnDate('2000-10-15', '2025-10-15')).toBe(25)
    expect(ageOnDate('2000-10-15', '1999-01-01')).toBeNull()
    expect(ageOnDate('모름', '2025-06-13')).toBeNull()
  })
})

describe('catalogIds', () => {
  it('품번을 작품 페이지 번호로 바꾼다', () => {
    expect(catalogIds('MIFD-627')).toEqual(['mifd00627', 'mifd-627', 'mifd627'])
    expect(catalogIds('FC2-PPV-1234567')).toEqual(['fc2-ppv-1234567', 'fc2ppv1234567'])
  })
})

describe('actor parsers', () => {
  it('공개 작품 페이지에서 배우 이름을 읽는다', () => {
    const konomi =
      '<script type="application/ld+json">{"@type":"Movie","actor":[{"@type":"Person","name":"本城はな"}]}</script>'
    expect(parseKonomitagActors(konomi)).toEqual(['本城はな'])
    const work = `
      <script type="application/ld+json">{"@type":"Movie","datePublished":"2022-10-28","actor":[{"@type":"Person","name":"涼森れむ"}]}</script>
      <tr><th>品番</th><td class="num px-3 py-2"><span class="flex">PPT-130<a href="/code/ppt">PPT</a></span></td></tr>
      <tr><th>発売日</th><td>2022-10-28</td></tr>
    `
    expect(parseKonomitagCode(work)).toBe('PPT-130')
    expect(parseKonomitagReleased(work)).toBe('2022-10-28')
    expect(parseKonomitagActors(work)).toEqual(['涼森れむ'])
    expect(sameProductCode('PPT-130', 'ppt130')).toBe(true)
    expect(sameProductCode('PPT-130', 'PPT-131')).toBe(false)
    expect(
      parseKonomitagWorkLinks('<a href="/works/sokmil-401815">a</a><a href="/works/sokmil-401815">b</a><a href="/works/duga-1">c</a>')
    ).toEqual(['/works/sokmil-401815', '/works/duga-1'])
    expect(
      parseAvWikiActors(
        '<a href="https://av-wiki.net/av-actress/honzyou-hana/" rel="tag">本城はな</a><a href="https://av-wiki.net/av-actress/honzyou-hana/" rel="tag">本城はな</a>'
      )
    ).toEqual(['本城はな'])
    expect(
      parseShukanoshiActors(
        '{"contributor":[{"@type":"Person","name":"Honjo Hana","alternateName":"本城はな"},{"@type":"Person","name":"ボンバーマン"}]}'
      )
    ).toEqual(['本城はな'])
  })

  it('AVDBS 검색 결과와 프로필을 읽는다', () => {
    const list = `<li data-idx="11379"><span class="k_name ovf-hide">혼조 하나</span><span class='red'>本城はな</span></li>`
    const hits = parseAvdbsActorList(list)
    expect(hits).toEqual([{ id: '11379', nameKo: '혼조 하나', nameJa: '本城はな' }])
    expect(pickAvdbsHit(hits, '本城はな')?.id).toBe('11379')

    const profile = parseAvdbsProfile(`
      <span class="inner_name_kr">혼조 하나</span>
      <span class="inner_name_en">Hana Honjo</span>
      <span class="inner_name_cn">本城はな</span>
      <span class="profile_birth">생년월일 : 2000-10-15 (26세)</span>
      <span class="profile_height">신장 : 157 cm</span>
      <span class="profile_size">신체사이즈 : B80 / W59 / H90</span>
      <span class="profile_bra_size">컵사이즈 : D 컵</span>
      <span class="profile_debut_date">데뷔 : 25년 06월 데뷔</span>
    `)
    expect(profile).toEqual({
      nameKo: '혼조 하나',
      nameJa: '本城はな',
      nameEn: 'Hana Honjo',
      birth: '2000-10-15 (26세)',
      height: '157 cm',
      size: 'B80 / W59 / H90',
      cup: 'D 컵',
      debut: '25년 06월 데뷔'
    })
  })
})

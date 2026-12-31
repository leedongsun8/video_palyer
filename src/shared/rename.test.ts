import { describe, expect, it } from 'vitest'
import { fileExt, fileStem, normalizeStem, renamedSubtitleName } from './rename'

describe('normalizeStem', () => {
  it('확장자는 빼고 이름만 남긴다', () => {
    expect(fileStem('movie.mp4')).toBe('movie')
    expect(fileExt('movie.mp4')).toBe('.mp4')
    expect(normalizeStem('  새 이름  ', '.mp4')).toBe('새 이름')
    expect(normalizeStem('새 이름.mp4', '.mp4')).toBe('새 이름')
  })

  it('빈 이름과 쓸 수 없는 글자는 거절한다', () => {
    expect(normalizeStem('   ', '.mp4')).toBeNull()
    expect(normalizeStem('a/b', '.mp4')).toBeNull()
    expect(normalizeStem('con', '.mp4')).toBeNull()
    expect(normalizeStem('끝.', '.mp4')).toBeNull()
  })
})

describe('renamedSubtitleName', () => {
  it('같은 이름과 언어가 붙은 자막만 새 이름으로 바꾼다', () => {
    expect(renamedSubtitleName('movie', 'film', 'movie.smi')).toBe('film.smi')
    expect(renamedSubtitleName('movie', 'film', 'movie.ko.srt')).toBe('film.ko.srt')
    expect(renamedSubtitleName('movie', 'film', 'movie trailer.srt')).toBeNull()
  })
})

import { useState } from 'react'
import { useT } from '../lib/i18n'
import { CloseIcon, SearchIcon } from './Icons'

interface Props {
  /** 지금 목록에 적용된 검색어가 있는지. 입력만 바뀐 상태와 구분한다 */
  active: boolean
  onSearch: (query: string) => void
}

/** 파일명 검색. 입력만으로는 목록을 바꾸지 않고, Enter·돋보기·지우기로만 바꾼다 */
export function NameSearch({ active, onSearch }: Props) {
  const t = useT()
  const [draft, setDraft] = useState('')

  const clear = (): void => {
    setDraft('')
    onSearch('')
  }

  return (
    <form
      className="name-search-row"
      onSubmit={(e) => {
        e.preventDefault()
        onSearch(draft)
      }}
    >
      <input
        className="name-search"
        type="text"
        value={draft}
        placeholder={t('nameSearchPlaceholder')}
        aria-label={t('nameSearchPlaceholder')}
        onChange={(e) => setDraft(e.target.value)}
      />
      <button className="icon-btn small name-search-btn" type="submit" title={t('nameSearch')} aria-label={t('nameSearch')}>
        <SearchIcon />
      </button>
      {(draft !== '' || active) && (
        <button
          className="icon-btn small name-search-clear"
          type="button"
          title={t('nameSearchClear')}
          aria-label={t('nameSearchClear')}
          onClick={clear}
        >
          <CloseIcon size={14} />
        </button>
      )}
    </form>
  )
}

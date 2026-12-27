import { useT } from '../lib/i18n'
import { SearchIcon } from './Icons'

interface Props {
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
}

/** 파일명 검색. 입력만으로는 목록을 바꾸지 않고, Enter나 돋보기를 눌러야 찾는다 */
export function NameSearch({ value, onChange, onSubmit }: Props) {
  const t = useT()
  return (
    <form
      className="name-search-row"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      <input
        className="name-search"
        type="search"
        value={value}
        placeholder={t('nameSearchPlaceholder')}
        aria-label={t('nameSearchPlaceholder')}
        onChange={(e) => onChange(e.target.value)}
      />
      <button className="icon-btn small name-search-btn" type="submit" title={t('nameSearch')} aria-label={t('nameSearch')}>
        <SearchIcon />
      </button>
    </form>
  )
}

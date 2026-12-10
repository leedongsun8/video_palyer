import { useEffect, useState } from 'react'
import type { TagDef } from '@shared/types'
import { useT } from '../lib/i18n'

interface Props {
  /** 영상을 열 때마다 바뀌는 키(경로). 바뀔 때 5초 표시를 다시 시작한다 */
  mediaKey: string | null
  allTags: TagDef[]
  selectedIds: string[]
  onToggle: (tagId: string) => void
}

const SHOW_MS = 5000

/** 상단 태그 표시(열 때 5초) + 태그 선택(필터에 등록된 태그만). 선택 버튼은 항상 누를 수 있다. */
export function VideoTags({ mediaKey, allTags, selectedIds, onToggle }: Props) {
  const t = useT()
  const [chipsVisible, setChipsVisible] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)

  useEffect(() => {
    if (!mediaKey) {
      setChipsVisible(false)
      setPickerOpen(false)
      return
    }
    setChipsVisible(true)
    setPickerOpen(false)
    const id = window.setTimeout(() => setChipsVisible(false), SHOW_MS)
    return () => window.clearTimeout(id)
  }, [mediaKey])

  if (!mediaKey) return null

  const selected = allTags.filter((tag) => selectedIds.includes(tag.id))
  const showChips = chipsVisible || pickerOpen

  return (
    <div
      className="video-tags"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div className="video-tags-row">
        {showChips &&
          (selected.length === 0 ? (
            <span className="video-tags-empty">{t('noVideoTags')}</span>
          ) : (
            selected.map((tag) => (
              <span key={tag.id} className="tag-chip on">
                {tag.name}
              </span>
            ))
          ))}
        <button
          className={`text-btn tiny tag-edit-btn${pickerOpen ? ' on' : ''}`}
          onClick={() => setPickerOpen((v) => !v)}
        >
          {t('editTags')}
        </button>
      </div>
      {pickerOpen && (
        <div className="video-tags-picker">
          {allTags.length === 0 ? (
            <span className="muted">{t('noTagsYet')}</span>
          ) : (
            allTags.map((tag) => (
              <button
                key={tag.id}
                className={`tag-chip${selectedIds.includes(tag.id) ? ' on' : ''}`}
                onClick={() => onToggle(tag.id)}
              >
                {tag.name}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}

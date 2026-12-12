import { useEffect, useState } from 'react'
import type { TagGroup } from '@shared/filters'

interface Props {
  /** 영상을 열 때마다 바뀌는 키(경로). 바뀔 때 5초 표시를 다시 시작한다 */
  mediaKey: string | null
  groups: TagGroup[]
}

const SHOW_MS = 5000

/** 영상을 열면 상단에 붙은 태그를 필터별로 5초 동안 보여 준다 */
export function VideoTags({ mediaKey, groups }: Props) {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!mediaKey) {
      setVisible(false)
      return
    }
    setVisible(true)
    const id = window.setTimeout(() => setVisible(false), SHOW_MS)
    return () => window.clearTimeout(id)
  }, [mediaKey])

  if (!mediaKey || !visible || groups.length === 0) return null

  return (
    <div className="video-tags">
      {groups.map((g) => (
        <div key={g.filter.id} className="video-tags-row">
          <span className="video-tags-filter">{g.filter.name}</span>
          {g.tags.map((tag) => (
            <span key={tag.id} className="tag-chip on">
              {tag.name}
            </span>
          ))}
        </div>
      ))}
    </div>
  )
}

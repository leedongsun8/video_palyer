import type { TagGroup } from '@shared/filters'
import { useTimedShow } from '../hooks/useTimedShow'

interface Props {
  /** 영상을 열 때마다 바뀌는 키(경로). 바뀔 때 5초 표시를 다시 시작한다 */
  mediaKey: string | null
  groups: TagGroup[]
  /** 값이 바뀔 때마다(화면 클릭) 5초 표시를 다시 시작한다 */
  peek?: number
}

const SHOW_MS = 5000

/** 영상을 열거나 화면을 클릭하면 상단에 붙은 태그를 필터별로 5초 동안 보여 준다 */
export function VideoTags({ mediaKey, groups, peek = 0 }: Props) {
  const visible = useTimedShow(mediaKey, peek, SHOW_MS)

  if (!visible || groups.length === 0) return null

  return (
    <div className="video-tags">
      {groups.map((g) => (
        <div key={g.filter.id} className="video-tags-row">
          <span className="video-tags-filter">{g.tabName ? `${g.tabName} · ${g.filter.name}` : g.filter.name}</span>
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

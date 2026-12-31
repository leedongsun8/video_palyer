import type { PlaylistTab, SavedPlaylist } from './types'

export const DEFAULT_TAB_ID = 'default'

export function emptyPlaylist(name = ''): SavedPlaylist {
  return { tabs: [{ id: DEFAULT_TAB_ID, name, paths: [], current: -1 }], activeId: DEFAULT_TAB_ID, playingId: null }
}

const cleanName = (name: unknown): string => (typeof name === 'string' ? name.trim().slice(0, 40) : '')

function cleanTab(raw: unknown, exists: (path: string) => boolean, used: Set<string>): PlaylistTab | null {
  if (!raw || typeof raw !== 'object') return null
  const tab = raw as Partial<PlaylistTab>
  if (typeof tab.id !== 'string' || !tab.id || used.has(tab.id)) return null
  used.add(tab.id)
  const saved = Array.isArray(tab.paths) ? tab.paths.filter((p): p is string => typeof p === 'string') : []
  const currentPath = typeof tab.current === 'number' ? saved[tab.current] : undefined
  const paths = saved.filter(exists)
  return { id: tab.id, name: cleanName(tab.name), paths, current: currentPath ? paths.indexOf(currentPath) : -1 }
}

/**
 * 저장된 재생목록을 읽는다. 예전 파일은 목록 하나뿐이라 기본 탭 하나로 옮긴다.
 * exists가 false인 파일은 목록에서 뺀다.
 */
export function normalizePlaylist(raw: unknown, exists: (path: string) => boolean = () => true): SavedPlaylist {
  const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null
  if (!data) return emptyPlaylist()

  const leftover = Array.isArray(data.paths) ? data.paths : null
  const tabsRaw = Array.isArray(data.tabs) ? data.tabs : null
  // JsonFile이 예전 파일에 기본 탭을 붙이므로, 목록이 남아 있고 탭이 비어 있으면 예전 형식으로 본다
  const legacy =
    leftover !== null &&
    (!tabsRaw ||
      tabsRaw.every((tab) => !tab || typeof tab !== 'object' || !Array.isArray((tab as PlaylistTab).paths) || (tab as PlaylistTab).paths.length === 0))

  if (legacy) {
    const saved = leftover.filter((p): p is string => typeof p === 'string')
    const currentPath = typeof data.current === 'number' ? saved[data.current] : undefined
    const paths = saved.filter(exists)
    const current = currentPath ? paths.indexOf(currentPath) : -1
    return {
      tabs: [{ id: DEFAULT_TAB_ID, name: '', paths, current }],
      activeId: DEFAULT_TAB_ID,
      playingId: current >= 0 ? DEFAULT_TAB_ID : null
    }
  }

  const used = new Set<string>()
  const tabs = (tabsRaw ?? []).map((tab) => cleanTab(tab, exists, used)).filter((tab): tab is PlaylistTab => !!tab)
  if (!tabs.length) return emptyPlaylist()
  const activeId = typeof data.activeId === 'string' && tabs.some((t) => t.id === data.activeId) ? data.activeId : tabs[0].id
  const playing = typeof data.playingId === 'string' ? tabs.find((t) => t.id === data.playingId) : undefined
  return { tabs, activeId, playingId: playing && playing.current >= 0 ? playing.id : null }
}

export function playlistName(tab: PlaylistTab, fallback: string): string {
  return tab.name || fallback
}

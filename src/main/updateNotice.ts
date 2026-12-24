import type { UpdateStatus } from '@shared/types'

export type UpdateEvent =
  | { type: 'checking' }
  | { type: 'available'; version: string }
  | { type: 'not-available' }
  | { type: 'downloading'; percent: number }
  | { type: 'downloaded'; version: string }
  | { type: 'error'; message: string }
  | { type: 'reset' }

/** 받아 둔 업데이트가 있으면, 같은 버전을 다시 확인하는 동안에는 그 상태를 유지한다 */
export function reduceUpdateStatus(
  status: UpdateStatus,
  downloadedVersion: string | null,
  event: UpdateEvent
): { status: UpdateStatus; downloadedVersion: string | null } {
  switch (event.type) {
    case 'checking':
      if (downloadedVersion) return { status: { state: 'downloaded', version: downloadedVersion }, downloadedVersion }
      return { status: { state: 'checking' }, downloadedVersion }
    case 'available':
      if (downloadedVersion === event.version) {
        return { status: { state: 'downloaded', version: downloadedVersion }, downloadedVersion }
      }
      return { status: { state: 'available', version: event.version }, downloadedVersion: null }
    case 'not-available':
      if (downloadedVersion) return { status: { state: 'downloaded', version: downloadedVersion }, downloadedVersion }
      return { status: { state: 'not-available' }, downloadedVersion }
    case 'downloading':
      if (downloadedVersion && status.state === 'downloaded') return { status, downloadedVersion }
      return { status: { state: 'downloading', percent: event.percent }, downloadedVersion }
    case 'downloaded':
      return { status: { state: 'downloaded', version: event.version }, downloadedVersion: event.version }
    case 'error':
      if (downloadedVersion) return { status: { state: 'downloaded', version: downloadedVersion }, downloadedVersion }
      return { status: { state: 'error', message: event.message }, downloadedVersion }
    case 'reset':
      return { status: { state: 'idle' }, downloadedVersion: null }
  }
}

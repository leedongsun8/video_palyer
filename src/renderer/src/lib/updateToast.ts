import type { UpdateStatus } from '@shared/types'

/** 설치 준비 안내는 영상 위를 가리지 않게 짧게만 보여 준다 */
export const UPDATE_TOAST_MS = 5000

/** 받아 둔 버전이 바뀌었을 때만 안내를 다시 띄운다. 같은 버전을 다시 알려 줘도 다시 띄우지 않는다 */
export function nextUpdateToast(
  announced: string | null,
  status: UpdateStatus
): { announced: string | null; show: string | null } {
  if (status.state !== 'downloaded') return { announced, show: null }
  if (status.version === announced) return { announced, show: null }
  return { announced: status.version, show: status.version }
}

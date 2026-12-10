import { shell } from 'electron'
import type { TrashResult } from '@shared/types'
import { releaseFile } from './media'
import { clearResume, clearSeen, clearVideoTags } from './store'
import { findExternalSubtitles } from './subtitles'
import { sidecarIfExists } from './tags'

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** 재생을 막 멈춘 파일은 Windows가 잠시 잠가 두기도 하므로 몇 번 다시 시도한다 */
async function trashWithRetry(path: string, attempts = 8): Promise<void> {
  for (let i = 0; ; i++) {
    try {
      await shell.trashItem(path)
      return
    } catch (e) {
      if (i >= attempts - 1) throw e
      await sleep(150 * (i + 1))
    }
  }
}

/** 영상과 같은 이름의 자막 파일까지 휴지통으로 보낸다 */
export async function trashMedia(path: string): Promise<TrashResult> {
  releaseFile(path)
  const subtitles = await findExternalSubtitles(path)
  const sidecar = sidecarIfExists(path)
  try {
    await trashWithRetry(path)
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) }
  }
  const trashed = [path]
  if (sidecar) {
    try {
      await trashWithRetry(sidecar, 3)
      trashed.push(sidecar)
    } catch {
      /* 영상은 이미 지움 */
    }
  }
  for (const sub of subtitles) {
    try {
      await trashWithRetry(sub, 3)
      trashed.push(sub)
    } catch {
      /* 영상은 이미 지웠으니 자막 하나 못 지운 것으로 실패 처리하지 않는다 */
    }
  }
  clearResume(path)
  clearSeen([path])
  clearVideoTags(path)
  return { ok: true, trashed }
}

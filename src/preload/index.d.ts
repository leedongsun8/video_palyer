import type { PlayerApi } from './index'

declare global {
  interface Window {
    api: PlayerApi
  }
}

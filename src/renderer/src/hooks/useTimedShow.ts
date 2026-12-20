import { useEffect, useState } from 'react'

/** key나 peek가 바뀔 때마다 ms 동안 true를 돌려준다(영상이 없으면 항상 false) */
export function useTimedShow(key: string | null, peek: number, ms: number): boolean {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!key) {
      setVisible(false)
      return
    }
    setVisible(true)
    const id = window.setTimeout(() => setVisible(false), ms)
    return () => window.clearTimeout(id)
  }, [key, peek, ms])

  return !!key && visible
}

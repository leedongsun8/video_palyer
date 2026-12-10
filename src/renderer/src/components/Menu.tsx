import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'

interface MenuProps {
  title?: string
  onClose: () => void
  children: ReactNode
  align?: 'left' | 'right'
  /** 오른쪽 클릭 메뉴처럼 원하는 자리에 띄울 때 */
  style?: CSSProperties
}

/** 컨트롤 버튼 위로 뜨는 팝업 메뉴. 바깥을 누르거나 Esc를 누르면 닫힌다. */
export function Menu({ title, onClose, children, align = 'right', style }: MenuProps) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onDown = (e: MouseEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    // 메뉴를 연 클릭이 바로 닫지 않도록 다음 틱에 등록
    const id = setTimeout(() => document.addEventListener('mousedown', onDown))
    window.addEventListener('keydown', onKey, true)
    return () => {
      clearTimeout(id)
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [onClose])

  return (
    <div
      ref={ref}
      className={`menu menu-${align}`}
      style={style}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {title && <div className="menu-title">{title}</div>}
      {children}
    </div>
  )
}

interface ItemProps {
  selected?: boolean
  disabled?: boolean
  onClick?: () => void
  children: ReactNode
  hint?: ReactNode
}

export function MenuItem({ selected, disabled, onClick, children, hint }: ItemProps) {
  return (
    <button
      className={`menu-item${selected ? ' selected' : ''}`}
      disabled={disabled}
      onClick={onClick}
    >
      <span className="menu-check">{selected ? '✓' : ''}</span>
      <span className="menu-label">{children}</span>
      {hint !== undefined && <span className="menu-hint">{hint}</span>}
    </button>
  )
}

export function MenuDivider() {
  return <div className="menu-divider" />
}

import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'

if (window.api.embeddedVideo) document.documentElement.classList.add('embedded-video')

/** 화면이 그려지다 실패하면 투명한 Windows 창이 빈 화면처럼 보이므로, 오류를 불투명하게 보여 준다 */
class ScreenError extends Component<{ children: ReactNode }, { message: string | null }> {
  state = { message: null as string | null }

  static getDerivedStateFromError(error: unknown): { message: string } {
    return { message: error instanceof Error ? error.message : String(error) }
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('[screen]', error, info.componentStack)
  }

  render(): ReactNode {
    if (this.state.message) {
      const ko = navigator.language.toLowerCase().startsWith('ko')
      return (
        <div className="boot">
          {ko ? '화면을 열지 못했습니다' : 'Could not open the window'}
          <div style={{ marginTop: 8, fontSize: 12, color: '#9a9ca3' }}>{this.state.message}</div>
        </div>
      )
    }
    return this.props.children
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ScreenError>
      <App />
    </ScreenError>
  </StrictMode>
)

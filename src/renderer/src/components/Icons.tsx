import type { ReactNode } from 'react'

function Svg({ children, size = 22 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      {children}
    </svg>
  )
}

export const PlayIcon = () => (
  <Svg>
    <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14z" />
  </Svg>
)

export const PauseIcon = () => (
  <Svg>
    <rect x="6" y="5" width="4" height="14" rx="1" />
    <rect x="14" y="5" width="4" height="14" rx="1" />
  </Svg>
)

export const PrevIcon = () => (
  <Svg>
    <rect x="5" y="5" width="2.5" height="14" rx="1" />
    <path d="M19 6.1v11.8a1 1 0 0 1-1.55.83L9.6 13.66a1 1 0 0 1 0-1.66l7.85-5.07A1 1 0 0 1 19 6.1z" />
  </Svg>
)

export const NextIcon = () => (
  <Svg>
    <rect x="16.5" y="5" width="2.5" height="14" rx="1" />
    <path d="M5 6.1v11.8a1 1 0 0 0 1.55.83l7.85-5.07a1 1 0 0 0 0-1.66L6.55 6.93A1 1 0 0 0 5 6.1z" />
  </Svg>
)

export const VolumeIcon = ({ level, muted }: { level: number; muted: boolean }) => (
  <Svg>
    <path d="M4 9.5v5a1 1 0 0 0 1 1h3l4.3 3.6a1 1 0 0 0 1.7-.77V5.67a1 1 0 0 0-1.7-.77L8 8.5H5a1 1 0 0 0-1 1z" />
    {muted || level === 0 ? (
      <path
        d="M16.5 9.5l5 5m0-5l-5 5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        fill="none"
      />
    ) : (
      <>
        <path
          d="M16 9a4 4 0 0 1 0 6"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          fill="none"
        />
        {level > 0.5 && (
          <path
            d="M18.5 6.5a7.5 7.5 0 0 1 0 11"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            fill="none"
          />
        )}
      </>
    )}
  </Svg>
)

export const FullscreenIcon = ({ active }: { active: boolean }) => (
  <Svg>
    <path
      d={
        active
          ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5'
          : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'
      }
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  </Svg>
)

export const SubtitleIcon = () => (
  <Svg>
    <rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.8" fill="none" />
    <path d="M7 12.5h4M13 12.5h4M7 15.5h7M16 15.5h1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </Svg>
)

export const AudioTrackIcon = () => (
  <Svg>
    <path d="M9 17.5V6l11-2v11.5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinejoin="round" />
    <circle cx="6.5" cy="17.5" r="2.5" />
    <circle cx="17.5" cy="15.5" r="2.5" />
  </Svg>
)

export const FilterIcon = () => (
  <Svg>
    <path d="M4 6.5A1.5 1.5 0 0 1 5.5 5h13a1.5 1.5 0 0 1 1.06 2.56l-5.06 5.06V18a1.5 1.5 0 0 1-2.4 1.2l-2-1.5A1.5 1.5 0 0 1 9.5 16.5v-3.88L4.44 7.56A1.5 1.5 0 0 1 4 6.5z" />
  </Svg>
)

export const BookmarkIcon = () => (
  <Svg>
    <path d="M7 4.5A1.5 1.5 0 0 1 8.5 3h7A1.5 1.5 0 0 1 17 4.5v15.1a1 1 0 0 1-1.55.83L12 17.6l-3.45 2.83A1 1 0 0 1 7 19.6V4.5z" />
  </Svg>
)

export const PlaylistIcon = () => (
  <Svg>
    <path d="M4 6h12M4 11h12M4 16h7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M15 14.2v5.6a.6.6 0 0 0 .9.5l4.5-2.8a.6.6 0 0 0 0-1l-4.5-2.8a.6.6 0 0 0-.9.5z" />
  </Svg>
)

export const SettingsIcon = () => (
  <Svg>
    <path
      d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z"
      stroke="currentColor"
      strokeWidth="1.8"
      fill="none"
    />
    <path
      d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.5-2-3.4-2.3.9a7.5 7.5 0 0 0-2.6-1.5L14 2.5h-4l-.5 2.5a7.5 7.5 0 0 0-2.6 1.5l-2.3-.9-2 3.4 2 1.5a7.6 7.6 0 0 0 0 3l-2 1.5 2 3.4 2.3-.9a7.5 7.5 0 0 0 2.6 1.5l.5 2.5h4l.5-2.5a7.5 7.5 0 0 0 2.6-1.5l2.3.9 2-3.4-2-1.5z"
      stroke="currentColor"
      strokeWidth="1.6"
      fill="none"
      strokeLinejoin="round"
    />
  </Svg>
)

export const SpeedIcon = () => (
  <Svg>
    <path d="M4.5 17a8.5 8.5 0 1 1 15 0" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    <path d="M12 13.5l4-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <circle cx="12" cy="13.5" r="1.6" />
  </Svg>
)

export const CloseIcon = ({ size = 16 }: { size?: number }) => (
  <Svg size={size}>
    <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </Svg>
)

export const PlusIcon = ({ size = 16 }: { size?: number }) => (
  <Svg size={size}>
    <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </Svg>
)

export const FolderOpenIcon = ({ size = 22 }: { size?: number }) => (
  <Svg size={size}>
    <path
      d="M3 7.5A2.5 2.5 0 0 1 5.5 5h3.6l2 2h7.4A2.5 2.5 0 0 1 21 9.5v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5z"
      stroke="currentColor"
      strokeWidth="1.8"
      fill="none"
      strokeLinejoin="round"
    />
  </Svg>
)

export const RepeatIcon = ({ mode }: { mode: 'none' | 'all' | 'one' }) => (
  <Svg size={18}>
    <path
      d="M4 11V9a3 3 0 0 1 3-3h12m-3-3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H5m3 3l-3-3 3-3"
      stroke="currentColor"
      strokeWidth="1.8"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity={mode === 'none' ? 0.45 : 1}
    />
    {mode === 'one' && (
      <text x="12" y="14.5" fontSize="7" textAnchor="middle" fontWeight="700">
        1
      </text>
    )}
  </Svg>
)

export const SearchIcon = () => (
  <Svg size={16}>
    <circle cx="11" cy="11" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <path d="M15.6 15.6L20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </Svg>
)

/** 랜덤 재생. random(계속 랜덤)은 ∞ 표시로 unseen(안 본 것만)과 구분한다 */
export const ShuffleIcon = ({ mode }: { mode: 'off' | 'unseen' | 'random' }) => (
  <Svg size={18}>
    <path
      d="M3 7h3.5c2 0 3.2 1 4.2 2.6l2.6 4.8c1 1.6 2.2 2.6 4.2 2.6H21m-3-3l3 3-3 3M3 17h3.5c1.4 0 2.4-.5 3.2-1.3M21 7h-3.5c-1.4 0-2.4.5-3.2 1.3M18 4l3 3-3 3"
      stroke="currentColor"
      strokeWidth="1.8"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity={mode === 'off' ? 0.45 : 1}
    />
    {mode === 'random' && (
      <text x="12" y="23.5" fontSize="7.5" textAnchor="middle" fontWeight="700">
        ∞
      </text>
    )}
  </Svg>
)

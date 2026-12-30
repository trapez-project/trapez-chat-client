/**
 * The pictures on the call's buttons.
 *
 * The shapes everybody already knows from every other call they have been
 * in: a microphone, a camera, a screen, a receiver put down. A button with
 * one of these needs no words to be found, and words were what made the bar
 * too wide for a phone. The words are still there, as each button's name,
 * for screen readers and as the tooltip.
 *
 * Drawn here rather than taken from an icon set: nine shapes are not worth
 * a dependency, and nothing on this page is fetched from anywhere else.
 * Off is a red stroke through the shape, the way most call software says it,
 * so that a muted microphone is seen without reading anything.
 */

type IconProps = { className?: string }

function Svg({ className = 'h-5 w-5', children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  )
}

/** Drawn over a shape to say it is off. Its own colour, so it reads on any background. */
function Slash() {
  return <path d="M4 4l16 16" className="stroke-red-500" strokeWidth={2.5} />
}

export function MicIcon({ off = false, className }: IconProps & { off?: boolean }) {
  return (
    <Svg className={className}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      {off && <Slash />}
    </Svg>
  )
}

export function CameraIcon({ off = false, className }: IconProps & { off?: boolean }) {
  return (
    <Svg className={className}>
      <rect x="3" y="6" width="12" height="12" rx="2" />
      <path d="M15 10.5l6-3.5v10l-6-3.5" />
      {off && <Slash />}
    </Svg>
  )
}

/** A screen with an arrow going up out of it, or a cross while it is being shown. */
export function ScreenIcon({ sharing = false, className }: IconProps & { sharing?: boolean }) {
  return (
    <Svg className={className}>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
      {sharing ? <path d="M9.5 7.5l5 5M14.5 7.5l-5 5" /> : <path d="M12 13V7.5M9.5 10l2.5-2.5 2.5 2.5" />}
    </Svg>
  )
}

/** A person with the room behind them dissolved into dots. */
export function BlurIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <circle cx="12" cy="9" r="3" />
      <path d="M6.5 20a5.5 5.5 0 0 1 11 0" />
      <g fill="currentColor" stroke="none">
        <circle cx="4" cy="5" r="1.1" />
        <circle cx="4" cy="11" r="1.1" />
        <circle cx="20" cy="5" r="1.1" />
        <circle cx="20" cy="11" r="1.1" />
        <circle cx="4" cy="17" r="0.8" />
        <circle cx="20" cy="17" r="0.8" />
      </g>
    </Svg>
  )
}

/** Three sliders: the settings of the devices, not of the call. */
export function DevicesIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" />
      <circle cx="15" cy="6" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="17" cy="18" r="2" />
    </Svg>
  )
}

/** The receiver, put down. */
export function HangUpIcon({ className }: IconProps) {
  return (
    <Svg className={`${className ?? 'h-5 w-5'} rotate-[135deg]`}>
      <path d="M3 5a2 2 0 012-2h3.3a1 1 0 01.95.68l1.2 3.6a1 1 0 01-.24 1.02l-1.9 1.9a15 15 0 006.5 6.5l1.9-1.9a1 1 0 011.02-.24l3.6 1.2a1 1 0 01.68.95V19a2 2 0 01-2 2h-1C9.8 21 3 14.2 3 6V5z" />
    </Svg>
  )
}

/** Down and out of the way: the call gets smaller, it does not end. */
export function MinimizeIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M6 9l6 6 6-6" />
    </Svg>
  )
}

/** Four corners: the call fills the screen again. */
export function ExpandIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5" />
    </Svg>
  )
}

export function LockIcon({ open = false, className = 'h-3.5 w-3.5' }: IconProps & { open?: boolean }) {
  return (
    <Svg className={className}>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d={open ? 'M8 11V7a4 4 0 0 1 7.5-2' : 'M8 11V7a4 4 0 0 1 8 0v4'} />
    </Svg>
  )
}

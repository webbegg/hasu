export type MarkState = 'idle' | 'working' | 'needs' | 'quiet'

/** Hasu's presence. State is shown by motion and color, and spoken by the label. */
export function Mark({ state, size = 28 }: { state: MarkState; size?: number }) {
  const label = { idle: 'Hasu is here', working: 'Hasu is working', needs: 'Hasu needs your answer', quiet: 'Quiet hours' }[state]
  return (
    <span className="mark" data-state={state} role="img" aria-label={label} style={{ width: size, height: size }}>
      <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden>
        <circle className="mark-glow" cx="16" cy="16" r="13" />
        <circle className="mark-ring" cx="16" cy="16" r="13" />
        <circle className="mark-orbit" cx="16" cy="16" r="13" pathLength="100" />
        <path className="mark-hasu" d="M9.5 15.5 Q16 23 22.5 15.5" />
        <circle className="mark-dot" cx="16" cy="10.5" r="1.9" />
      </svg>
    </span>
  )
}

// Shown instantly while the (data-heavy) site-plan server component renders, so
// tapping "XPLORE THE SITE" gives immediate feedback instead of a frozen page.
// Self-contained server component — no client JS, paints on first frame.
export default function PlanLoading() {
  const bar = '#e7e5e4'
  const pulse = { animation: 'planSkeletonPulse 1.4s ease-in-out infinite' as const }
  return (
    <div
      style={{
        height: '100dvh',
        overflow: 'hidden',
        position: 'relative',
        background: '#f4f4f5',
      }}
    >
      <style>{`
        @keyframes planSkeletonPulse { 0%,100% { opacity: 1 } 50% { opacity: 0.5 } }
        @keyframes planSkeletonSpin { to { transform: rotate(360deg) } }
      `}</style>

      {/* top bar: back + logo */}
      <div
        style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: 60,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '0 20px',
        }}
      >
        <div style={{ width: 90, height: 22, borderRadius: 6, background: bar, ...pulse }} />
        <div style={{ width: 110, height: 26, borderRadius: 6, background: bar, ...pulse }} />
      </div>

      {/* plan image area */}
      <div
        style={{
          position: 'absolute', top: 60, left: 16, right: 16, bottom: 84,
          borderRadius: 12, background: bar, ...pulse,
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14,
        }}
      >
        <div
          style={{
            width: 38, height: 38, borderRadius: '50%',
            border: '3px solid rgba(0,0,0,0.12)', borderTopColor: 'rgba(0,0,0,0.45)',
            animation: 'planSkeletonSpin 0.8s linear infinite',
          }}
        />
        <span style={{ fontSize: 13, color: '#78716c', letterSpacing: '0.02em' }}>
          Loading site plan…
        </span>
      </div>

      {/* bottom filter bar chips */}
      <div
        style={{
          position: 'absolute', bottom: 22, left: '50%', transform: 'translateX(-50%)',
          display: 'flex', gap: 10,
        }}
      >
        {[88, 88, 88].map((w, i) => (
          <div key={i} style={{ width: w, height: 34, borderRadius: 8, background: bar, ...pulse }} />
        ))}
      </div>
    </div>
  )
}

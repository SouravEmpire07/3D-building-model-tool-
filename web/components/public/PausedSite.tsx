/**
 * Shown in place of a tenant's public site when its subscription is suspended
 * or canceled. Neutral, self-contained (no external assets, no Tailwind
 * dependency — it must render even if nothing else does), and it does NOT leak
 * why: a buyer landing here should not learn that the developer stopped paying.
 *
 * The [company] layout renders this instead of the page tree.
 */
export default function PausedSite({ companyName }: { companyName: string }) {
  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 14,
        padding: 24,
        textAlign: 'center',
        background: '#f5f7fa',
        color: '#141a22',
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      <div
        style={{
          width: 46,
          height: 46,
          borderRadius: '50%',
          border: '2px solid #0f7b8a',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#0f7b8a',
        }}
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M10 9v6M14 9v6" />
        </svg>
      </div>
      <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>{companyName}</h1>
      <p style={{ fontSize: 15, color: '#66707f', maxWidth: 420, margin: 0, lineHeight: 1.55 }}>
        This site is temporarily unavailable. Please check back soon.
      </p>
    </div>
  );
}

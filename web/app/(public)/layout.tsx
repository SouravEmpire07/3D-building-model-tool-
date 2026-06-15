import PublicLayoutClient from './layout-client'

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* Warm up connections to external services for faster asset loading */}
      <link rel="preconnect" href="https://etwzcmtqprtoczxdkxga.supabase.co" crossOrigin="anonymous" />
      <link rel="preconnect" href="https://api.maptiler.com" crossOrigin="anonymous" />
      <main>{children}</main>
      <PublicLayoutClient />
    </>
  )
}

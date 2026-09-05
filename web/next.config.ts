import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  /**
   * This app is multi-tenant by subdomain, so local development happens on
   * hosts like `nava.localhost:3000` and `acme.admin.localhost:3000` rather
   * than on `localhost`. Next 15.2+ blocks dev resources requested from a
   * different origin than the one the dev server was started on, which breaks
   * HMR *and* hydration on every tenant host — pages render but are dead.
   *
   * Dev-only; production is unaffected.
   */
  // A wildcard spans ONE label, so both depths are listed:
  //   nava.localhost           → tenant public site
  //   nava.admin.localhost     → that tenant's admin
  allowedDevOrigins: ['localhost', '127.0.0.1', '*.localhost', '*.*.localhost'],

  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '*.supabase.co', pathname: '/storage/v1/object/public/**' },
    ],
  },
};

export default nextConfig;

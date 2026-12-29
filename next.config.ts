import type { NextConfig } from 'next';

// Extra origins allowed to load dev-only resources (HMR, chunks) when the
// dev server is reached through a tunnelled preview host. Keep it empty or
// unset in normal setups.
const devOrigins = (process.env.ONEMORE_ALLOWED_DEV_ORIGINS ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

// The Docker image sets NEXT_OUTPUT_STANDALONE=1 to build a self-contained
// server bundle. Local `npm run build && npm start` stays a normal build, so
// `next start` does not warn about standalone output.
const standaloneOutput = process.env.NEXT_OUTPUT_STANDALONE === '1';

const nextConfig: NextConfig = {
  ...(standaloneOutput ? { output: 'standalone' as const } : {}),
  poweredByHeader: false,
  ...(devOrigins.length > 0 ? { allowedDevOrigins: devOrigins } : {}),
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
        ],
      },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
};

export default nextConfig;

// NOTE: Sentry withSentryConfig temporarily disabled to diagnose Vercel deployment failure.
// Uncomment once deployment succeeds to confirm Sentry isn't the cause.
// import { withSentryConfig } from "@sentry/nextjs";
import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "avatars.githubusercontent.com" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "*.supabase.co" },
    ],
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 60 * 60 * 24,
  },

  compress: true,

  experimental: {
    serverActions: {
      bodySizeLimit: "2mb",
    },
    optimizePackageImports: [
      "lucide-react",
      "recharts",
      "@radix-ui/react-icons",
      "framer-motion",
      "date-fns",
      "@supabase/supabase-js",
    ],
  },

  outputFileTracingExcludes: {
    "*": [
      "./node_modules/@swc/core-linux-x64-gnu",
      "./node_modules/@swc/core-linux-x64-musl",
      "./node_modules/@esbuild",
      "./node_modules/esbuild",
      "./node_modules/sharp",
      "./node_modules/prisma",
      "./node_modules/@prisma/engines",
    ],
  },

  reactStrictMode: true,

  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-DNS-Prefetch-Control", value: "on" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-XSS-Protection", value: "1; mode=block" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(self), geolocation=()",
          },
        ],
      },
      {
        source: "/api/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store, max-age=0" },
        ],
      },
    ]
  },

  logging: {
    fetches: {
      fullUrl: true,
    },
  },
}

export default nextConfig

// --- Sentry config (temporarily disabled for deployment diagnosis) ---
// const hasSentryAuthToken = !!process.env.SENTRY_AUTH_TOKEN
//
// export default withSentryConfig(nextConfig, {
//   org: "genius365",
//   project: "javascript-nextjs",
//   silent: !process.env.CI,
//   widenClientFileUpload: false,
//   tunnelRoute: hasSentryAuthToken ? "/monitoring" : undefined,
//   disableLogger: process.env.NODE_ENV !== "production",
//   webpack: {
//     automaticVercelMonitors: false,
//     treeshake: {
//       removeDebugLogging: true,
//     },
//   },
// });

import type { NextConfig } from "next";

// Supabase Storage hosts that next/image is allowed to optimise.
//
// Production is hardcoded so a missing/incorrect build env can never silently
// break the live site. Every other environment adds its OWN project host,
// derived from the Supabase URL the build is already configured with.
//
// Why the env-derived entry exists: images are served straight out of each
// project's Storage, so a preview built against staging serves
// egaquepinrgzzyfazppr.supabase.co. With only the production host listed,
// next/image answered every one of those with 400 and the whole staging
// catalogue rendered as broken-image icons — the files were fine, the
// optimiser just refused the hostname. Deriving it means the next environment
// (or a rotated project ref) works without anyone remembering this file.
const PROD_SUPABASE_HOST = "bzwczufnlqwlirtrccwr.supabase.co";

function supabaseHostFromEnv(): string | null {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!raw) return null;
  try {
    return new URL(raw).hostname;
  } catch {
    // A malformed URL is the deploy's problem, not the build's — fall back to
    // the production host rather than failing the build outright.
    return null;
  }
}

const allowedSupabaseHosts = [
  ...new Set([PROD_SUPABASE_HOST, supabaseHostFromEnv()].filter(Boolean) as string[]),
];

// Security headers applied to every route.
//
// Kept deliberately boring: these four are safe on any page and cost nothing.
// Frame protection is DENY rather than SAMEORIGIN because the app renders no
// iframes of its own — Cashfree's checkout embeds ITS frame inside our page,
// which frame-src governs, not this header. Clickjacking a checkout flow is the
// attack this shuts out.
//
// Permissions-Policy allows geolocation on our own origin because three
// surfaces genuinely use it (the farmer dashboard's farm pin, the consumer
// "near me" filter, and the moderator farmer form). Camera and microphone are
// unused, so they are denied outright.
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(self), payment=(self)",
  },
  // Vercel terminates TLS and already redirects to HTTPS; this stops a browser
  // that has seen the site once from ever trying plaintext again.
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
];

// Content-Security-Policy, in REPORT-ONLY mode on purpose.
//
// A CSP that is wrong doesn't degrade — it silently blocks a script, and the
// script most likely to break here is Cashfree's checkout, i.e. the one path
// where breakage costs real money. Report-Only lets the browser tell us what
// WOULD have been blocked while everything keeps working.
//
// 'unsafe-inline'/'unsafe-eval' in script-src are placeholders: Next injects
// inline bootstrap and hydration scripts, so enforcing without them needs a
// nonce threaded through the document. That is the follow-up work; shipping
// this in report-only first is what tells us whether anything ELSE is lurking.
//
// TO ENFORCE: watch the reports for a week, tighten the directives that fire,
// then rename the header to "Content-Security-Policy". Do not enforce blind.
const CSP_REPORT_ONLY = [
  "default-src 'self'",
  // Razorpay domains removed 2026-09-18 (was: checkout.razorpay.com,
  // api.razorpay.com, lumberjack.razorpay.com) — payments moved to Cashfree.
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://sdk.cashfree.com",
  // No fonts.googleapis.com / fonts.gstatic.com: the brand faces are committed
  // to the repo and served from our own origin (see src/app/layout.tsx).
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob: https://*.supabase.co https://tile.openstreetmap.org",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.cashfree.com https://photon.komoot.io",
  "frame-src https://*.cashfree.com",
  "object-src 'none'",
  "base-uri 'self'",
  // Card 3-D Secure and netbanking post out to the bank from Cashfree's frame.
  "form-action 'self' https://*.cashfree.com",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // Pin the workspace root to this project. A stray package-lock.json in the
  // home directory was making Next/Turbopack infer the wrong root.
  turbopack: {
    root: __dirname,
  },
  // The village list is read from disk by these routes (src/lib/places.ts), so
  // it must travel with them to the server.
  outputFileTracingIncludes: Object.fromEntries(
    ["/api/places/search", "/api/places/near", "/api/produce", "/api/produce/search", "/api/farm-areas", "/api/orders/place", "/farmer/[[]slug[]]", "/region/[[]slug[]]"]
      .map((route) => [route, ["./data/places.tsv"]]),
  ),
  images: {
    // Serve Supabase images as-is instead of through Vercel's optimiser.
    // On 2026-10-15 Image Transformations hit 5,457 of the Hobby plan's 5,000
    // and Vercel paused the whole site for 30 days. Uploads are already
    // shrunk in the browser (src/lib/imageCompress.ts: 1200px JPEG @ 0.7),
    // so the optimiser was saving little while costing the entire deployment.
    unoptimized: true,
    // Public storage objects only — never the signed/private paths.
    remotePatterns: allowedSupabaseHosts.map((hostname) => ({
      protocol: "https" as const,
      hostname,
      pathname: "/storage/v1/object/public/**",
    })),
  },
  // The /downloads/gogrameen.apk header block was REMOVED on 2026-09-09 with
  // the file itself: what sat there was the staging build, and prod served it.
  //
  // When a real prod APK ships, restore a block here alongside it. It needs
  // Content-Type application/vnd.android.package-archive (without it Vercel
  // serves octet-stream and some Android browsers hand the file to a file
  // manager instead of the package installer) and Cache-Control must-revalidate
  // (a new build reuses the filename, and a cached copy would keep handing out
  // the old app forever). The path is duplicated from src/lib/apkRelease.ts
  // because next.config.ts cannot use the `@/` alias — keep the two in step.
  async headers() {
    return [
      {
        // Every route.
        source: "/:path*",
        headers: [
          ...SECURITY_HEADERS,
          { key: "Content-Security-Policy-Report-Only", value: CSP_REPORT_ONLY },
        ],
      },
    ];
  },
};

export default nextConfig;

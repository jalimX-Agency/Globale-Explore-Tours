import type { NextConfig } from "next";
import { RETIRED_TRIPS } from "./src/lib/retiredTrips";

const nextConfig: NextConfig = {
  // Inlined at build time and part of every key in src/lib/siteData.ts: each deploy starts from
  // fresh data instead of what the previous build left in Vercel's build cache.
  env: {
    DATA_CACHE_VERSION: process.env.NODE_ENV === "production" ? (process.env.VERCEL_DEPLOYMENT_ID ?? String(Date.now())) : "dev",
  },
  // No `output: "standalone"` — that's for Docker/self-hosted builds and breaks Vercel's
  // own build trace step (ENOENT on next-server.js.nft.json). Vercel needs its default output.
  experimental: {
    // Adding generateStaticParams to the destinations routes (~1570 pages: 111 destinations ×
    // 337 tours across 3 locales) made the build spin up 11 parallel worker processes, each
    // opening its own Prisma connection pool against Neon's pooled endpoint at the same
    // time — reliably exceeded Neon's concurrent-connection limit and failed the build with
    // "Can't reach database server" during page-data collection. A single build worker
    // processing a handful of pages at a time keeps concurrent DB connections low enough to
    // never hit that ceiling; it costs build-time wall-clock minutes, not correctness.
    cpus: 1,
    staticGenerationMaxConcurrency: 4,
    staticGenerationMinPagesPerWorker: 50,
    staticGenerationRetryCount: 2,
    // The app has two root layouts (app/[locale], app/admin) and no app/layout.tsx — see
    // src/app/global-not-found.tsx for the 404 served to URLs outside both.
    globalNotFound: true,
  },
  // Read from disk by src/app/admin/guide/route.ts: nothing imports them, so they have to be named here.
  outputFileTracingIncludes: { "/admin/guide": ["./docs/guides/*.pdf"] },
  images: {
    // Vercel's Image Optimization (resize + WebP/AVIF conversion on request) is metered per
    // unique source image and hit its plan quota at ~118 tours' worth of images — new images
    // started 402ing while old (already-cached) ones kept working. Cloudflare R2 already
    // serves every image from a fast global CDN, just without on-the-fly resizing, so
    // disabling Vercel's layer trades "auto-shrunk per device" for "no quota, ever" rather
    // than trading away CDN speed. remotePatterns below is inert while unoptimized is true,
    // but left in place in case optimization is ever re-enabled (e.g. via Cloudflare's own
    // image resizing as a loader instead).
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.r2.dev",
        pathname: "/**",
      },
      {
        // R2's custom domain — every stored image URL now points here (see the migration
        // that moved DB rows off pub-....r2.dev); the r2.dev pattern above stays as a
        // fallback in case anything still references it.
        protocol: "https",
        hostname: "cdn.globaleexploretours.com",
        pathname: "/**",
      },
    ],
  },
  typescript: { ignoreBuildErrors: true },
  reactStrictMode: false,
  async rewrites() {
    return {
      // One cached page per trip instead of a page rendered on every visit.
      beforeFiles: [
        {
          source: "/:locale(fr|en|es)/faire-une-demande",
          has: [{ type: "query", key: "tour", value: "(?<tour>[a-z0-9-]+)" }],
          destination: "/:locale/faire-une-demande/:tour",
        },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  // /reserver was renamed to /faire-une-demande; content seeded via seed.ts still has real
  // ContentBlock.ctaHref rows pointing at the old path, and external backlinks may too.
  async redirects() {
    return [
      { source: "/:locale/reserver", destination: "/:locale/faire-une-demande", permanent: true },
      { source: "/:locale/reserver/:path*", destination: "/:locale/faire-une-demande/:path*", permanent: true },
      // The previous site's Agadir day-excursion pages (/trip/<slug>/) still rank on page 1 but
      // have no equivalent trip here, so they were ending in a 404. The Morocco page is the
      // closest match; English because those pages were written in English.
      { source: "/trip/:path*", destination: "/en/destinations/afrique/maroc", permanent: true },
      { source: "/:locale(fr|en|es)/trip/:path*", destination: "/en/destinations/afrique/maroc", permanent: true },
      // The old site also used /francais/... language folders (Search Console still reported one).
      { source: "/francais/trip/:path*", destination: "/fr/destinations/afrique/maroc", permanent: true },
      { source: "/francais/:path*", destination: "/fr", permanent: true },
      // Trips replaced by a supplier circuit keep their old URL as a redirect to the replacement.
      ...RETIRED_TRIPS.flatMap(({ region, country, from, to }) => [
        {
          source: `/:locale(fr|en|es)/destinations/${region}/${country}/${from}`,
          destination: `/:locale/destinations/${region}/${country}/${to}`,
          permanent: true,
        },
        {
          source: `/:locale(fr|en|es)/excursions/${from}`,
          destination: `/:locale/destinations/${region}/${country}/${to}`,
          permanent: true,
        },
      ]),
    ];
  },
  // Baseline security headers. External origins allowlisted below: the R2 image bucket (see
  // images.remotePatterns above), Google Analytics (GoogleAnalytics.tsx, inert until
  // NEXT_PUBLIC_GA_ID is set), Google Tag Manager (GoogleTagManager.tsx — note GTM can load
  // arbitrary third-party tags configured in its own dashboard; a new tag added there may need
  // its own host added here too, unlike a typical unrestricted-CSP GTM setup), and the free
  // Google Maps embed on the Contact page. `unsafe-eval` is dev-only (Turbopack's Fast Refresh
  // needs it); production never sends it.
  async headers() {
    const isProd = process.env.NODE_ENV === "production";
    const scriptSrc = isProd ? "'self' 'unsafe-inline'" : "'self' 'unsafe-inline' 'unsafe-eval'";
    const csp = [
      "default-src 'self'",
      // connect.facebook.net is pre-allowlisted for the Facebook Pixel tag — not wired up yet,
      // but added now so adding it as a GTM tag later doesn't need another CSP edit.
      // invitejs.trustpilot.com serves the Trustpilot review-invitation widget (TrustpilotWidget.tsx).
      `script-src ${scriptSrc} https://www.googletagmanager.com https://connect.facebook.net https://invitejs.trustpilot.com`,
      "style-src 'self' 'unsafe-inline'",
      // Any https image host, not just the R2 CDN: blog posts (admin or /api/blog-posts) may use
      // images hosted elsewhere. Images can't run script, so this doesn't widen the XSS surface;
      // the trade-off is that such images load from — and can be removed by — third parties.
      "img-src 'self' data: blob: https:",
      "media-src 'self' https://*.r2.dev https://cdn.globaleexploretours.com",
      "font-src 'self' data:",
      // *.r2.dev is the public CDN read path; *.r2.cloudflarestorage.com is the direct
      // upload endpoint the admin's video-upload PUT talks to (see src/lib/r2.ts) — a
      // different origin from the public bucket domain, both needed here. GTM/GA4 report to
      // googletagmanager.com and google-analytics.com respectively; Facebook Pixel's beacon
      // (once wired up) reports to facebook.com/connect.facebook.net; the Trustpilot widget
      // registers invitations back to invitejs.trustpilot.com.
      "connect-src 'self' https://*.r2.dev https://*.r2.cloudflarestorage.com https://www.googletagmanager.com https://www.google-analytics.com https://www.facebook.com https://connect.facebook.net https://invitejs.trustpilot.com" +
        (isProd ? "" : " ws:"),
      // The Contact page's location map is Google's free no-API-key embed iframe; GTM's
      // <noscript> fallback is a hidden iframe too.
      "frame-src 'self' https://www.google.com https://www.googletagmanager.com",
      "frame-ancestors 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
    ].join("; ");

    const securityHeaders = [
      { key: "Content-Security-Policy", value: csp },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
      ...(isProd
        ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]
        : []),
    ];

    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;

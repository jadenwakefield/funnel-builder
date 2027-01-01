import type { NextConfig } from "next";

// Online, funnels are shown through the artist's own site (NEXT_PUBLIC_SITE_URL,
// e.g. jadenwakefield.com/music-video), which passes the page through to the
// builder (NEXT_PUBLIC_APP_URL). The page's scripts, styles, fonts and photos
// then load straight from the builder, so they're allowed from other sites.
const viaSite = !!process.env.NEXT_PUBLIC_SITE_URL && !!process.env.NEXT_PUBLIC_APP_URL;
// Netlify's review copies of a change (CONTEXT "deploy-preview") use their own files:
// the live builder doesn't have them yet.
const reviewCopy = !!process.env.CONTEXT && process.env.CONTEXT !== "production";
const shared = [{ key: "Access-Control-Allow-Origin", value: "*" }];

const nextConfig: NextConfig = {
  assetPrefix: viaSite && !reviewCopy ? process.env.NEXT_PUBLIC_APP_URL : undefined,
  async headers() {
    return viaSite
      ? [
          { source: "/_next/static/:path*", headers: shared },
          { source: "/media/:path*", headers: shared },
        ]
      : [];
  },
  // Connections is part of Settings now. Stripe still sends people to /connections/stripe/….
  async redirects() {
    return [{ source: "/connections", destination: "/settings", permanent: false }];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
